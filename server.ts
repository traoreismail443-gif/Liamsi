import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface FlightItem {
  id: string;
  callsign: string;
  registration: string;
  aircraftType: string;
  lat: number;
  lng: number;
  altitudeMeters: number | null;
  speedKmh: number | null;
  heading: number | null;
  verticalRateFpm: number | null;
  onGround: boolean;
  source: string;
}

interface TrainStop {
  uic: string;
  name: string;
  arrMs: number | null;
  depMs: number | null;
  aimedArrMs: number | null;
  aimedDepMs: number | null;
}

interface ParsedSncfJourney {
  id: string;
  trainNumber: string;
  lineName: string;
  categoryLabel: string;
  origin: string;
  destination: string;
  stops: TrainStop[];
}

interface TrainItem {
  id: string;
  trainNumber: string;
  lineName: string;
  categoryLabel: string;
  origin: string;
  destination: string;
  nextStop: string;
  lat: number;
  lng: number;
  speedKmh: number | null;
  heading: number | null;
  delayMinutes: number;
  isInterpolated: boolean;
  source: string;
}

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function computeBearingDeg(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dLambda = ((lng2 - lng1) * Math.PI) / 180;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

function parseCoordsQuery(req: Request): {
  lat: number;
  lng: number;
  radiusKm: number;
} | null {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const rawRadius = Number(req.query.radiusKm);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  const radiusKm = Number.isFinite(rawRadius)
    ? Math.min(Math.max(rawRadius, 10), 250)
    : 120;
  return { lat, lng, radiusKm };
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const match = block.match(new RegExp(`<${tagName}>([^<]*)</${tagName}>`));
  return match ? decodeXmlEntities(match[1]) : '';
}

function mapProductCategory(catRef: string): string {
  const lower = catRef.toLowerCase();
  if (lower.includes('highspeedrail')) return 'TGV / Grande vitesse';
  if (lower.includes('interregional')) return 'Intercités';
  if (lower.includes('regionalrail')) return 'TER';
  if (lower.includes('suburban')) return 'Transilien / RER';
  return 'Train';
}

// --- Flight radar cache ---
const flightCache = new Map<
  string,
  { fetchedAt: number; flights: FlightItem[] }
>();

async function fetchFlightsNear(
  lat: number,
  lng: number,
  radiusKm: number
): Promise<{ flights: FlightItem[]; provider: string }> {
  const radiusNm = Math.min(Math.max(Math.round(radiusKm / 1.852), 10), 150);
  const cacheKey = `${lat.toFixed(1)},${lng.toFixed(1)},${radiusNm}`;
  const cached = flightCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 10_000) {
    return { flights: cached.flights, provider: 'adsb' };
  }

  const endpoints = [
    {
      name: 'adsb.lol',
      url: `https://api.adsb.lol/v2/lat/${lat.toFixed(4)}/lon/${lng.toFixed(4)}/dist/${radiusNm}`,
    },
    {
      name: 'adsb.fi',
      url: `https://opendata.adsb.fi/api/v2/lat/${lat.toFixed(4)}/lon/${lng.toFixed(4)}/dist/${radiusNm}`,
    },
  ];

  let lastError: unknown = null;
  for (const ep of endpoints) {
    try {
      const res = await fetch(ep.url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) {
        lastError = new Error(`${ep.name} status ${res.status}`);
        continue;
      }
      const data = (await res.json()) as {
        ac?: Array<Record<string, unknown>>;
      };
      const rawList = Array.isArray(data.ac) ? data.ac : [];
      const mapped: FlightItem[] = [];

      for (const ac of rawList) {
        const acLat = Number(ac.lat);
        const acLng = Number(ac.lon);
        if (!Number.isFinite(acLat) || !Number.isFinite(acLng)) continue;

        const hex = String(ac.hex ?? '').trim();
        if (!hex) continue;

        const rawAlt = ac.alt_baro;
        const onGround = rawAlt === 'ground';
        const altFeet = typeof rawAlt === 'number' ? rawAlt : null;
        const altitudeMeters =
          altFeet !== null ? Math.round(altFeet * 0.3048) : onGround ? 0 : null;

        const gsKnots = typeof ac.gs === 'number' ? ac.gs : null;
        const speedKmh =
          gsKnots !== null ? Math.round(gsKnots * 1.852) : null;

        const headingRaw =
          typeof ac.track === 'number'
            ? ac.track
            : typeof ac.true_heading === 'number'
              ? ac.true_heading
              : null;

        const callsign = String(ac.flight ?? '').trim() || hex.toUpperCase();

        mapped.push({
          id: hex,
          callsign,
          registration: String(ac.r ?? '').trim(),
          aircraftType: String(ac.t ?? '').trim(),
          lat: acLat,
          lng: acLng,
          altitudeMeters,
          speedKmh,
          heading:
            headingRaw !== null ? Math.round(((headingRaw % 360) + 360) % 360) : null,
          verticalRateFpm:
            typeof ac.baro_rate === 'number' ? Math.round(ac.baro_rate) : null,
          onGround,
          source: ep.name,
        });
      }

      mapped.sort(
        (a, b) =>
          haversineMeters(lat, lng, a.lat, a.lng) -
          haversineMeters(lat, lng, b.lat, b.lng)
      );
      const sliced = mapped.slice(0, 120);

      if (flightCache.size > 40) {
        flightCache.clear();
      }
      flightCache.set(cacheKey, { fetchedAt: Date.now(), flights: sliced });
      return { flights: sliced, provider: ep.name };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Flight radar feed unavailable');
}

// --- Train radar caches (SNCF France SIRI-Lite + Finland Digitraffic) ---
let stationCoordsMap: Map<string, { lat: number; lng: number; name: string }> | null =
  null;
let stationCoordsFetchedAt = 0;
let stationLoadingPromise: Promise<
  Map<string, { lat: number; lng: number; name: string }>
> | null = null;

async function getSncfStations(): Promise<
  Map<string, { lat: number; lng: number; name: string }>
> {
  if (
    stationCoordsMap &&
    Date.now() - stationCoordsFetchedAt < 24 * 60 * 60 * 1000
  ) {
    return stationCoordsMap;
  }
  if (stationLoadingPromise) {
    return stationLoadingPromise;
  }

  stationLoadingPromise = (async () => {
    try {
      const res = await fetch(
        'https://ressources.data.sncf.com/api/explore/v2.1/catalog/datasets/liste-des-gares/exports/json',
        {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(15000),
        }
      );
      if (!res.ok) {
        throw new Error(`SNCF stations status ${res.status}`);
      }
      const rows = (await res.json()) as Array<{
        code_uic?: string;
        libelle?: string;
        c_geo?: { lat?: number; lon?: number } | null;
      }>;
      const map = new Map<string, { lat: number; lng: number; name: string }>();
      for (const row of rows) {
        if (
          row.code_uic &&
          row.c_geo &&
          typeof row.c_geo.lat === 'number' &&
          typeof row.c_geo.lon === 'number'
        ) {
          map.set(row.code_uic, {
            lat: row.c_geo.lat,
            lng: row.c_geo.lon,
            name: row.libelle ?? '',
          });
        }
      }
      stationCoordsMap = map;
      stationCoordsFetchedAt = Date.now();
      return map;
    } finally {
      stationLoadingPromise = null;
    }
  })();

  return stationLoadingPromise;
}

let parsedSncfJourneys: ParsedSncfJourney[] = [];
let sncfJourneysFetchedAt = 0;
let sncfLoadingPromise: Promise<ParsedSncfJourney[]> | null = null;

async function getSncfJourneys(): Promise<ParsedSncfJourney[]> {
  if (
    parsedSncfJourneys.length > 0 &&
    Date.now() - sncfJourneysFetchedAt < 60_000
  ) {
    return parsedSncfJourneys;
  }
  if (sncfLoadingPromise) {
    return sncfLoadingPromise;
  }

  sncfLoadingPromise = (async () => {
    try {
      const res = await fetch(
        'https://proxy.transport.data.gouv.fr/resource/sncf-siri-lite-estimated-timetable',
        {
          signal: AbortSignal.timeout(15000),
        }
      );
      if (!res.ok) {
        throw new Error(`SNCF SIRI status ${res.status}`);
      }
      const xml = await res.text();
      const blocks = xml.split('<EstimatedVehicleJourney>');
      const journeys: ParsedSncfJourney[] = [];

      for (let i = 1; i < blocks.length; i += 1) {
        const block = blocks[i];
        const vehicleMode = extractTag(block, 'VehicleMode');
        if (vehicleMode && vehicleMode !== 'rail') continue;

        const catRef = extractTag(block, 'ProductCategoryRef');
        if (catRef.toLowerCase().includes('bus')) continue;

        const lineName = extractTag(block, 'PublishedLineName') || 'SNCF';
        const trainNumber =
          extractTag(block, 'TrainNumberRef') ||
          extractTag(block, 'DatedVehicleJourneyRef').slice(-12) ||
          String(i);
        const journeyId =
          extractTag(block, 'DatedVehicleJourneyRef') || `${lineName}-${trainNumber}-${i}`;
        const origin = extractTag(block, 'OriginName');
        const destination = extractTag(block, 'DestinationName');

        const stops: TrainStop[] = [];
        const callRegex =
          /<(?:RecordedCall|EstimatedCall)>([\s\S]*?)<\/(?:RecordedCall|EstimatedCall)>/g;
        let callMatch: RegExpExecArray | null;
        while ((callMatch = callRegex.exec(block)) !== null) {
          const callBody = callMatch[1];
          const stopRef = extractTag(callBody, 'StopPointRef');
          const uicMatch = stopRef.match(/(\d{8})$/);
          if (!uicMatch) continue;

          const expArrStr = extractTag(callBody, 'ExpectedArrivalTime');
          const expDepStr = extractTag(callBody, 'ExpectedDepartureTime');
          const aimArrStr = extractTag(callBody, 'AimedArrivalTime');
          const aimDepStr = extractTag(callBody, 'AimedDepartureTime');

          const arrMs = expArrStr
            ? Date.parse(expArrStr)
            : aimArrStr
              ? Date.parse(aimArrStr)
              : null;
          const depMs = expDepStr
            ? Date.parse(expDepStr)
            : aimDepStr
              ? Date.parse(aimDepStr)
              : null;

          stops.push({
            uic: uicMatch[1],
            name: extractTag(callBody, 'StopPointName'),
            arrMs: arrMs !== null && Number.isFinite(arrMs) ? arrMs : null,
            depMs: depMs !== null && Number.isFinite(depMs) ? depMs : null,
            aimedArrMs:
              aimArrStr && Number.isFinite(Date.parse(aimArrStr))
                ? Date.parse(aimArrStr)
                : null,
            aimedDepMs:
              aimDepStr && Number.isFinite(Date.parse(aimDepStr))
                ? Date.parse(aimDepStr)
                : null,
          });
        }

        if (stops.length >= 2) {
          journeys.push({
            id: journeyId,
            trainNumber,
            lineName,
            categoryLabel: mapProductCategory(catRef),
            origin,
            destination,
            stops,
          });
        }
      }

      parsedSncfJourneys = journeys;
      sncfJourneysFetchedAt = Date.now();
      return journeys;
    } finally {
      sncfLoadingPromise = null;
    }
  })();

  return sncfLoadingPromise;
}

let finlandTrainsCache: { fetchedAt: number; trains: TrainItem[] } | null = null;

async function getFinlandTrains(): Promise<TrainItem[]> {
  if (
    finlandTrainsCache &&
    Date.now() - finlandTrainsCache.fetchedAt < 20_000
  ) {
    return finlandTrainsCache.trains;
  }

  const res = await fetch(
    'https://rata.digitraffic.fi/api/v1/train-locations/latest/',
    {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    }
  );
  if (!res.ok) {
    throw new Error(`Digitraffic status ${res.status}`);
  }
  const rows = (await res.json()) as Array<{
    trainNumber?: number;
    speed?: number;
    location?: { coordinates?: [number, number] };
  }>;

  const trains: TrainItem[] = [];
  for (const row of rows) {
    const coords = row.location?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const num = String(row.trainNumber ?? '');
    trains.push({
      id: `fi-${num}`,
      trainNumber: num,
      lineName: `VR ${num}`,
      categoryLabel: 'Train GPS (FI)',
      origin: '',
      destination: '',
      nextStop: '',
      lat,
      lng,
      speedKmh: typeof row.speed === 'number' ? Math.round(row.speed) : null,
      heading: null,
      delayMinutes: 0,
      isInterpolated: false,
      source: 'digitraffic.fi',
    });
  }

  finlandTrainsCache = { fetchedAt: Date.now(), trains };
  return trains;
}

async function fetchTrainsNear(
  lat: number,
  lng: number,
  radiusKm: number
): Promise<{ trains: TrainItem[]; coverage: 'france' | 'finland' | 'mixed' }> {
  const now = Date.now();
  const radiusMeters = radiusKm * 1000;
  const results: TrainItem[] = [];

  // France + cross-border region check
  const nearFrance = lat >= 41 && lat <= 52 && lng >= -6 && lng <= 10.5;
  const nearFinland = lat >= 58.5 && lat <= 71 && lng >= 18 && lng <= 33;

  if (nearFrance) {
    const [stations, journeys] = await Promise.all([
      getSncfStations(),
      getSncfJourneys(),
    ]);

    for (const j of journeys) {
      let located: TrainItem | null = null;

      for (let idx = 0; idx < j.stops.length - 1; idx += 1) {
        const prev = j.stops[idx];
        const next = j.stops[idx + 1];
        const prevTime = prev.depMs ?? prev.arrMs;
        const nextTime = next.arrMs ?? next.depMs;
        if (prevTime === null || nextTime === null || nextTime <= prevTime) {
          continue;
        }

        // Currently at stop (within 90s dwell)
        if (
          prev.arrMs !== null &&
          prev.depMs !== null &&
          now >= prev.arrMs &&
          now <= prev.depMs
        ) {
          const st = stations.get(prev.uic);
          const nextSt = stations.get(next.uic);
          if (st) {
            const delayMs =
              prev.aimedDepMs !== null ? prev.depMs - prev.aimedDepMs : 0;
            located = {
              id: j.id,
              trainNumber: j.trainNumber,
              lineName: j.lineName,
              categoryLabel: j.categoryLabel,
              origin: j.origin || j.stops[0].name,
              destination: j.destination || j.stops[j.stops.length - 1].name,
              nextStop: next.name,
              lat: st.lat,
              lng: st.lng,
              speedKmh: 0,
              heading: nextSt
                ? Math.round(
                    computeBearingDeg(st.lat, st.lng, nextSt.lat, nextSt.lng)
                  )
                : null,
              delayMinutes: Math.max(0, Math.round(delayMs / 60000)),
              isInterpolated: true,
              source: 'SNCF Temps réel',
            };
          }
          break;
        }

        // In transit between prev and next
        if (now >= prevTime && now <= nextTime) {
          const stA = stations.get(prev.uic);
          const stB = stations.get(next.uic);
          if (!stA || !stB) break;

          const ratio = Math.min(
            1,
            Math.max(0, (now - prevTime) / (nextTime - prevTime))
          );
          const curLat = stA.lat + (stB.lat - stA.lat) * ratio;
          const curLng = stA.lng + (stB.lng - stA.lng) * ratio;

          const distSegMeters = haversineMeters(
            stA.lat,
            stA.lng,
            stB.lat,
            stB.lng
          );
          const hours = (nextTime - prevTime) / 3_600_000;
          const estSpeed =
            hours > 0
              ? Math.min(320, Math.round(distSegMeters / 1000 / hours))
              : null;

          const delayMs =
            next.aimedArrMs !== null && next.arrMs !== null
              ? next.arrMs - next.aimedArrMs
              : prev.aimedDepMs !== null && prev.depMs !== null
                ? prev.depMs - prev.aimedDepMs
                : 0;

          located = {
            id: j.id,
            trainNumber: j.trainNumber,
            lineName: j.lineName,
            categoryLabel: j.categoryLabel,
            origin: j.origin || j.stops[0].name,
            destination: j.destination || j.stops[j.stops.length - 1].name,
            nextStop: next.name,
            lat: curLat,
            lng: curLng,
            speedKmh: estSpeed,
            heading: Math.round(
              computeBearingDeg(stA.lat, stA.lng, stB.lat, stB.lng)
            ),
            delayMinutes: Math.max(0, Math.round(delayMs / 60000)),
            isInterpolated: true,
            source: 'SNCF Temps réel',
          };
          break;
        }
      }

      if (located && haversineMeters(lat, lng, located.lat, located.lng) <= radiusMeters) {
        results.push(located);
      }
    }
  }

  if (nearFinland) {
    const fiTrains = await getFinlandTrains();
    for (const t of fiTrains) {
      if (haversineMeters(lat, lng, t.lat, t.lng) <= radiusMeters) {
        results.push(t);
      }
    }
  }

  results.sort(
    (a, b) =>
      haversineMeters(lat, lng, a.lat, a.lng) -
      haversineMeters(lat, lng, b.lat, b.lng)
  );

  return {
    trains: results.slice(0, 120),
    coverage: nearFinland && !nearFrance ? 'finland' : 'france',
  };
}

// --- Live Public Road Cameras (Lyon CRITER, TfL London, Finland, Caltrans) ---
interface RoadCameraItem {
  id: string;
  name: string;
  roadInfo: string;
  direction: string;
  lat: number;
  lng: number;
  imageUrl: string;
  videoUrl: string | null;
  updatedAt: string | null;
  region: string;
  source: string;
}

const CAMERA_REGIONS = [
  { id: 'lyon', label: 'Lyon · CRITER (FR)', lat: 45.7578, lng: 4.832 },
  { id: 'london', label: 'Londres · TfL (UK)', lat: 51.5072, lng: -0.1276 },
  { id: 'finland', label: 'Finlande · Fintraffic', lat: 60.1699, lng: 24.9384 },
  { id: 'california', label: 'Californie · Caltrans', lat: 37.7749, lng: -122.4194 },
];

function sanitizeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://')) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

let lyonCamCache: { fetchedAt: number; items: RoadCameraItem[] } | null = null;
async function getLyonCameras(): Promise<RoadCameraItem[]> {
  if (lyonCamCache && Date.now() - lyonCamCache.fetchedAt < 60_000) {
    return lyonCamCache.items;
  }
  const res = await fetch(
    'https://data.grandlyon.com/geoserver/metropole-de-lyon/ows?SERVICE=WFS&REQUEST=GetFeature&typeName=pvo_patrimoine_voirie.pvocameracriter&outputFormat=application/json',
    { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(9000) }
  );
  if (!res.ok) throw new Error(`Lyon WFS status ${res.status}`);
  const data = (await res.json()) as {
    features?: Array<{
      id?: string;
      geometry?: { coordinates?: [number, number] };
      properties?: Record<string, unknown>;
    }>;
  };
  const items: RoadCameraItem[] = [];
  for (const f of data.features ?? []) {
    const coords = f.geometry?.coordinates;
    const props = f.properties ?? {};
    const imageUrl = sanitizeHttpsUrl(props.url);
    if (!Array.isArray(coords) || coords.length < 2 || !imageUrl) continue;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    items.push({
      id: `lyon-${String(f.id ?? props.gid ?? props.identifiant ?? items.length)}`,
      name: String(props.nom ?? 'Caméra CRITER'),
      roadInfo: String(props.libellelong ?? ''),
      direction: String(props.observation ?? ''),
      lat,
      lng,
      imageUrl,
      videoUrl: null,
      updatedAt:
        typeof props.last_update === 'string' ? props.last_update : null,
      region: 'Lyon (France)',
      source: 'Métropole de Lyon · CRITER',
    });
  }
  lyonCamCache = { fetchedAt: Date.now(), items };
  return items;
}

let londonCamCache: { fetchedAt: number; items: RoadCameraItem[] } | null = null;
async function getLondonCameras(): Promise<RoadCameraItem[]> {
  if (londonCamCache && Date.now() - londonCamCache.fetchedAt < 120_000) {
    return londonCamCache.items;
  }
  const res = await fetch('https://api.tfl.gov.uk/Place/Type/JamCam', {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`TfL status ${res.status}`);
  const rows = (await res.json()) as Array<{
    id?: string;
    commonName?: string;
    lat?: number;
    lon?: number;
    additionalProperties?: Array<{
      key?: string;
      value?: string;
      modified?: string;
    }>;
  }>;
  const items: RoadCameraItem[] = [];
  for (const row of rows) {
    const lat = Number(row.lat);
    const lng = Number(row.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const props = row.additionalProperties ?? [];
    const availableProp = props.find((p) => p.key === 'available');
    if (availableProp && availableProp.value === 'false') continue;
    const imageUrl = sanitizeHttpsUrl(
      props.find((p) => p.key === 'imageUrl')?.value
    );
    if (!imageUrl) continue;
    const videoUrl = sanitizeHttpsUrl(
      props.find((p) => p.key === 'videoUrl')?.value
    );
    const modified = props.find((p) => p.key === 'imageUrl')?.modified ?? null;
    items.push({
      id: `tfl-${String(row.id ?? items.length)}`,
      name: String(row.commonName ?? 'TfL JamCam'),
      roadInfo: 'Londres · Transport for London',
      direction: '',
      lat,
      lng,
      imageUrl,
      videoUrl,
      updatedAt: modified,
      region: 'Londres (UK)',
      source: 'TfL JamCams',
    });
  }
  londonCamCache = { fetchedAt: Date.now(), items };
  return items;
}

let finlandCamCache: { fetchedAt: number; items: RoadCameraItem[] } | null =
  null;
async function getFinlandCameras(): Promise<RoadCameraItem[]> {
  if (finlandCamCache && Date.now() - finlandCamCache.fetchedAt < 120_000) {
    return finlandCamCache.items;
  }
  const res = await fetch(
    'https://tie.digitraffic.fi/api/weathercam/v1/stations',
    {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    }
  );
  if (!res.ok) throw new Error(`Digitraffic cam status ${res.status}`);
  const data = (await res.json()) as {
    features?: Array<{
      id?: string;
      geometry?: { coordinates?: [number, number] };
      properties?: {
        id?: string;
        name?: string;
        collectionStatus?: string;
        dataUpdatedTime?: string;
        presets?: Array<{ id?: string; inCollection?: boolean }>;
      };
    }>;
  };
  const items: RoadCameraItem[] = [];
  for (const f of data.features ?? []) {
    const coords = f.geometry?.coordinates;
    const props = f.properties;
    if (
      !Array.isArray(coords) ||
      coords.length < 2 ||
      !props ||
      props.collectionStatus !== 'GATHERING'
    ) {
      continue;
    }
    const preset = props.presets?.find((p) => p.inCollection && p.id);
    if (!preset?.id) continue;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    items.push({
      id: `fi-cam-${props.id ?? f.id ?? items.length}`,
      name: String(props.name ?? 'Caméra routière').replace(/_/g, ' '),
      roadInfo: 'Réseau routier national',
      direction: '',
      lat,
      lng,
      imageUrl: `https://weathercam.digitraffic.fi/${encodeURIComponent(preset.id)}.jpg`,
      videoUrl: null,
      updatedAt: props.dataUpdatedTime ?? null,
      region: 'Finlande',
      source: 'Fintraffic Digitraffic',
    });
  }
  finlandCamCache = { fetchedAt: Date.now(), items };
  return items;
}

let californiaCamCache: { fetchedAt: number; items: RoadCameraItem[] } | null =
  null;
async function getCaltransCameras(): Promise<RoadCameraItem[]> {
  if (
    californiaCamCache &&
    Date.now() - californiaCamCache.fetchedAt < 120_000
  ) {
    return californiaCamCache.items;
  }
  const urls = [
    'https://cwwp2.dot.ca.gov/data/d4/cctv/cctvStatusD04.json',
    'https://cwwp2.dot.ca.gov/data/d7/cctv/cctvStatusD07.json',
  ];
  const responses = await Promise.allSettled(
    urls.map(async (u) => {
      const r = await fetch(u, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(9000),
      });
      if (!r.ok) throw new Error(`Caltrans ${r.status}`);
      return (await r.json()) as {
        data?: Array<{
          cctv?: {
            index?: string;
            inService?: string;
            location?: {
              locationName?: string;
              nearbyPlace?: string;
              latitude?: string;
              longitude?: string;
              direction?: string;
            };
            imageData?: {
              static?: { currentImageURL?: string };
            };
          };
        }>;
      };
    })
  );

  const items: RoadCameraItem[] = [];
  for (const settled of responses) {
    if (settled.status !== 'fulfilled') continue;
    for (const entry of settled.value.data ?? []) {
      const c = entry.cctv;
      if (!c || c.inService !== 'true') continue;
      const lat = Number(c.location?.latitude);
      const lng = Number(c.location?.longitude);
      const imageUrl = sanitizeHttpsUrl(c.imageData?.static?.currentImageURL);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !imageUrl) continue;
      items.push({
        id: `ca-${c.index ?? items.length}-${lat.toFixed(3)}`,
        name: String(c.location?.locationName ?? 'Caméra Caltrans'),
        roadInfo: String(c.location?.nearbyPlace ?? 'Californie'),
        direction: String(c.location?.direction ?? ''),
        lat,
        lng,
        imageUrl,
        videoUrl: null,
        updatedAt: null,
        region: 'Californie (US)',
        source: 'Caltrans CCTV',
      });
    }
  }
  californiaCamCache = { fetchedAt: Date.now(), items };
  return items;
}

async function fetchRoadCamerasNear(
  lat: number,
  lng: number,
  radiusKm: number
): Promise<{
  cameras: RoadCameraItem[];
  availableRegions: typeof CAMERA_REGIONS;
}> {
  const radiusMeters = radiusKm * 1000;
  const tasks: Array<Promise<RoadCameraItem[]>> = [];

  if (haversineMeters(lat, lng, 45.7578, 4.832) <= radiusMeters + 120_000) {
    tasks.push(getLyonCameras());
  }
  if (haversineMeters(lat, lng, 51.5072, -0.1276) <= radiusMeters + 120_000) {
    tasks.push(getLondonCameras());
  }
  if (lat >= 58 && lat <= 71 && lng >= 18 && lng <= 33) {
    tasks.push(getFinlandCameras());
  }
  if (lat >= 31 && lat <= 42.5 && lng >= -125 && lng <= -114) {
    tasks.push(getCaltransCameras());
  }

  const settled = await Promise.allSettled(tasks);
  const allNearby: RoadCameraItem[] = [];
  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    for (const cam of res.value) {
      if (haversineMeters(lat, lng, cam.lat, cam.lng) <= radiusMeters) {
        allNearby.push(cam);
      }
    }
  }

  allNearby.sort(
    (a, b) =>
      haversineMeters(lat, lng, a.lat, a.lng) -
      haversineMeters(lat, lng, b.lat, b.lng)
  );

  return {
    cameras: allNearby.slice(0, 100),
    availableRegions: CAMERA_REGIONS,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/radar/flights', async (req: Request, res: Response) => {
    const params = parseCoordsQuery(req);
    if (!params) {
      res.status(400).json({ error: 'Coordonnées invalides.' });
      return;
    }

    try {
      const data = await fetchFlightsNear(
        params.lat,
        params.lng,
        params.radiusKm
      );
      res.json({
        flights: data.flights,
        provider: data.provider,
        updatedAt: Date.now(),
      });
    } catch {
      res.status(502).json({
        error: 'Flux radar aérien temporairement indisponible.',
      });
    }
  });

  app.get('/api/radar/trains', async (req: Request, res: Response) => {
    const params = parseCoordsQuery(req);
    if (!params) {
      res.status(400).json({ error: 'Coordonnées invalides.' });
      return;
    }

    try {
      const data = await fetchTrainsNear(
        params.lat,
        params.lng,
        params.radiusKm
      );
      res.json({
        trains: data.trains,
        coverage: data.coverage,
        updatedAt: Date.now(),
      });
    } catch {
      res.status(502).json({
        error: 'Flux ferroviaire temps réel temporairement indisponible.',
      });
    }
  });

  app.get('/api/radar/cameras', async (req: Request, res: Response) => {
    const params = parseCoordsQuery(req);
    if (!params) {
      res.status(400).json({ error: 'Coordonnées invalides.' });
      return;
    }

    try {
      const data = await fetchRoadCamerasNear(
        params.lat,
        params.lng,
        params.radiusKm
      );
      res.json({
        cameras: data.cameras,
        availableRegions: data.availableRegions,
        updatedAt: Date.now(),
      });
    } catch {
      res.status(502).json({
        error: 'Flux des caméras routières temporairement indisponible.',
      });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.resolve(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
