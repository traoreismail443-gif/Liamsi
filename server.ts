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

interface TrainRoutePoint {
  name: string;
  lat: number;
  lng: number;
  arrMs: number | null;
  depMs: number | null;
}

interface TrainItem {
  id: string;
  trainNumber: string;
  lineName: string;
  categoryLabel: string;
  origin: string;
  destination: string;
  prevStop: string;
  nextStop: string;
  lat: number;
  lng: number;
  speedKmh: number | null;
  heading: number | null;
  delayMinutes: number;
  isInterpolated: boolean;
  source: string;
  segmentStartLat: number | null;
  segmentStartLng: number | null;
  segmentEndLat: number | null;
  segmentEndLng: number | null;
  segmentStartMs: number | null;
  segmentEndMs: number | null;
  routePoints: TrainRoutePoint[];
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
    ? Math.min(Math.max(rawRadius, 10), 500)
    : 150;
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
  const radiusNm = Math.min(Math.max(Math.round(radiusKm / 1.852), 10), 250);
  const cacheKey = `${lat.toFixed(1)},${lng.toFixed(1)},${radiusNm}`;
  const cached = flightCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 8_000) {
    return { flights: cached.flights, provider: 'adsb' };
  }

  const endpoints = [
    {
      name: 'adsb.fi',
      url: `https://opendata.adsb.fi/api/v2/lat/${lat.toFixed(4)}/lon/${lng.toFixed(4)}/dist/${radiusNm}`,
    },
    {
      name: 'adsb.lol',
      url: `https://api.adsb.lol/v2/lat/${lat.toFixed(4)}/lon/${lng.toFixed(4)}/dist/${radiusNm}`,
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
        aircraft?: Array<Record<string, unknown>>;
      };
      const rawList = Array.isArray(data.aircraft)
        ? data.aircraft
        : Array.isArray(data.ac)
          ? data.ac
          : [];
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
      const sliced = mapped.slice(0, 220);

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

// --- Flight route & aircraft details cache (adsbdb.com + hexdb.io fallback) ---
interface FlightAirportInfo {
  iataCode: string;
  icaoCode: string;
  name: string;
  municipality: string;
  countryName: string;
  lat: number;
  lng: number;
  elevationFeet: number | null;
}

interface CachedFlightMeta {
  fetchedAt: number;
  callsignIata: string | null;
  airlineName: string | null;
  airlineIata: string | null;
  manufacturer: string | null;
  aircraftModel: string | null;
  aircraftTypeCode: string | null;
  registration: string | null;
  registeredOwner: string | null;
  countryName: string | null;
  photoUrl: string | null;
  origin: FlightAirportInfo | null;
  destination: FlightAirportInfo | null;
  source: string;
}

const flightMetaCache = new Map<string, CachedFlightMeta>();

function mapAdsbdbAirport(raw: Record<string, unknown> | undefined): FlightAirportInfo | null {
  if (!raw) return null;
  const lat = Number(raw.latitude);
  const lng = Number(raw.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const icaoCode = String(raw.icao_code ?? '').trim();
  const iataCode = String(raw.iata_code ?? '').trim() || icaoCode;
  const name = String(raw.name ?? '').trim();
  if (!icaoCode && !name) return null;
  const elev = Number(raw.elevation);
  return {
    iataCode,
    icaoCode,
    name: name || iataCode,
    municipality: String(raw.municipality ?? '').trim(),
    countryName: String(raw.country_name ?? '').trim(),
    lat,
    lng,
    elevationFeet: Number.isFinite(elev) ? Math.round(elev) : null,
  };
}

async function fetchHexdbAirport(icao: string): Promise<FlightAirportInfo | null> {
  if (!icao) return null;
  try {
    const res = await fetch(
      `https://hexdb.io/api/v1/airport/icao/${encodeURIComponent(icao)}`,
      { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4500) }
    );
    if (!res.ok) return null;
    const raw = (await res.json()) as Record<string, unknown>;
    const lat = Number(raw.latitude);
    const lng = Number(raw.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const icaoCode = String(raw.icao ?? icao).trim();
    const iataCode = String(raw.iata ?? '').trim() || icaoCode;
    return {
      iataCode,
      icaoCode,
      name: String(raw.airport ?? iataCode).trim(),
      municipality: String(raw.region_name ?? '').trim(),
      countryName: String(raw.country_code ?? '').trim(),
      lat,
      lng,
      elevationFeet: null,
    };
  } catch {
    return null;
  }
}

async function lookupFlightMetadata(
  callsign: string,
  hex: string
): Promise<CachedFlightMeta> {
  const cleanCallsign = callsign.trim().toUpperCase();
  const cleanHex = hex.trim().toLowerCase();
  const cacheKey = `${cleanHex}:${cleanCallsign}`;

  const cached = flightMetaCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 5 * 60_000) {
    return cached;
  }

  const isCallsignSameAsHex =
    !cleanCallsign || cleanCallsign.toLowerCase() === cleanHex;

  const [routeRes, aircraftRes] = await Promise.allSettled([
    !isCallsignSameAsHex
      ? fetch(
          `https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cleanCallsign)}`,
          { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000) }
        ).then((r) => (r.ok ? r.json() : null))
      : Promise.resolve(null),
    cleanHex
      ? fetch(
          `https://api.adsbdb.com/v0/aircraft/${encodeURIComponent(cleanHex)}`,
          { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000) }
        ).then((r) => (r.ok ? r.json() : null))
      : Promise.resolve(null),
  ]);

  const routeJson =
    routeRes.status === 'fulfilled'
      ? (routeRes.value as {
          response?: {
            flightroute?: {
              callsign_iata?: string;
              airline?: Record<string, unknown>;
              origin?: Record<string, unknown>;
              destination?: Record<string, unknown>;
            };
          };
        } | null)
      : null;

  const aircraftJson =
    aircraftRes.status === 'fulfilled'
      ? (aircraftRes.value as {
          response?: {
            aircraft?: Record<string, unknown>;
          };
        } | null)
      : null;

  const fr = routeJson?.response?.flightroute;
  const ac = aircraftJson?.response?.aircraft;

  let origin = mapAdsbdbAirport(fr?.origin);
  let destination = mapAdsbdbAirport(fr?.destination);
  let source = origin && destination ? 'ADSBDB + ADS-B' : 'ADS-B';

  // Fallback to hexdb.io route if adsbdb had no route
  if ((!origin || !destination) && !isCallsignSameAsHex) {
    try {
      const hexRouteRes = await fetch(
        `https://hexdb.io/api/v1/route/icao/${encodeURIComponent(cleanCallsign)}`,
        { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4500) }
      );
      if (hexRouteRes.ok) {
        const hexRoute = (await hexRouteRes.json()) as { route?: string };
        const parts = String(hexRoute.route ?? '').split('-');
        if (parts.length === 2 && parts[0].length >= 3 && parts[1].length >= 3) {
          const [origAp, destAp] = await Promise.all([
            fetchHexdbAirport(parts[0].trim()),
            fetchHexdbAirport(parts[1].trim()),
          ]);
          if (origAp && destAp) {
            origin = origAp;
            destination = destAp;
            source = 'HexDB + ADS-B';
          }
        }
      }
    } catch {
      // Ignore fallback failure
    }
  }

  const rawThumb =
    sanitizeHttpsUrl(ac?.url_photo_thumbnail) ?? sanitizeHttpsUrl(ac?.url_photo);

  const meta: CachedFlightMeta = {
    fetchedAt: Date.now(),
    callsignIata:
      typeof fr?.callsign_iata === 'string' && fr.callsign_iata.trim()
        ? fr.callsign_iata.trim()
        : null,
    airlineName:
      typeof fr?.airline?.name === 'string' && fr.airline.name.trim()
        ? fr.airline.name.trim()
        : null,
    airlineIata:
      typeof fr?.airline?.iata === 'string' && fr.airline.iata.trim()
        ? fr.airline.iata.trim()
        : null,
    manufacturer:
      typeof ac?.manufacturer === 'string' && ac.manufacturer.trim()
        ? ac.manufacturer.trim()
        : null,
    aircraftModel:
      typeof ac?.type === 'string' && ac.type.trim() ? ac.type.trim() : null,
    aircraftTypeCode:
      typeof ac?.icao_type === 'string' && ac.icao_type.trim()
        ? ac.icao_type.trim()
        : null,
    registration:
      typeof ac?.registration === 'string' && ac.registration.trim()
        ? ac.registration.trim()
        : null,
    registeredOwner:
      typeof ac?.registered_owner === 'string' && ac.registered_owner.trim()
        ? ac.registered_owner.trim()
        : null,
    countryName:
      typeof ac?.registered_owner_country_name === 'string' &&
      ac.registered_owner_country_name.trim()
        ? ac.registered_owner_country_name.trim()
        : null,
    photoUrl: rawThumb,
    origin,
    destination,
    source,
  };

  if (flightMetaCache.size > 200) {
    flightMetaCache.clear();
  }
  flightMetaCache.set(cacheKey, meta);
  return meta;
}

function estimateNominalCruiseSpeedKmh(typeCode: string): number {
  const code = typeCode.toUpperCase();
  if (/^(C15|C17|C18|DR40|PA28|DA40|SR2|BREZ)/.test(code)) return 210;
  if (/^(AT4|AT7|DH8|SF34|E120|BE20|PC12)/.test(code)) return 480;
  if (/^(EC3|EC4|AS5|H13|H14|R44|S76|B40)/.test(code)) return 230;
  return 830;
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
      prevStop: '',
      nextStop: '',
      lat,
      lng,
      speedKmh: typeof row.speed === 'number' ? Math.round(row.speed) : null,
      heading: null,
      delayMinutes: 0,
      isInterpolated: false,
      source: 'digitraffic.fi',
      segmentStartLat: null,
      segmentStartLng: null,
      segmentEndLat: null,
      segmentEndLng: null,
      segmentStartMs: null,
      segmentEndMs: null,
      routePoints: [],
    });
  }

  finlandTrainsCache = { fetchedAt: Date.now(), trains };
  return trains;
}

function buildSncfRoutePoints(
  stops: TrainStop[],
  stations: Map<string, { lat: number; lng: number; name: string }>
): TrainRoutePoint[] {
  const pts: TrainRoutePoint[] = [];
  for (const s of stops) {
    const st = stations.get(s.uic);
    if (!st) continue;
    pts.push({
      name: s.name || st.name,
      lat: st.lat,
      lng: st.lng,
      arrMs: s.arrMs,
      depMs: s.depMs,
    });
  }
  return pts;
}

async function fetchTrainsNear(
  lat: number,
  lng: number,
  radiusKm: number
): Promise<{ trains: TrainItem[]; coverage: 'france' | 'finland' | 'mixed' }> {
  const now = Date.now();
  const radiusMeters = radiusKm * 1000;
  const results: TrainItem[] = [];

  // France + cross-border region check (include wider area when zoomed out)
  const nearFrance = lat >= 39 && lat <= 54 && lng >= -8 && lng <= 13;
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

        // Currently at stop (within dwell window)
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
              prevStop: prev.name || st.name,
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
              segmentStartLat: st.lat,
              segmentStartLng: st.lng,
              segmentEndLat: nextSt?.lat ?? st.lat,
              segmentEndLng: nextSt?.lng ?? st.lng,
              segmentStartMs: prev.depMs,
              segmentEndMs: nextTime,
              routePoints: buildSncfRoutePoints(j.stops, stations),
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
            prevStop: prev.name || stA.name,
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
            segmentStartLat: stA.lat,
            segmentStartLng: stA.lng,
            segmentEndLat: stB.lat,
            segmentEndLng: stB.lng,
            segmentStartMs: prevTime,
            segmentEndMs: nextTime,
            routePoints: buildSncfRoutePoints(j.stops, stations),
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
    trains: results.slice(0, 220),
    coverage: nearFinland && !nearFrance ? 'finland' : 'france',
  };
}

// --- Live Public Cameras (Roads + Live Airport/Plane & Train/Railway Streams) ---
type CameraCategoryType = 'road' | 'airport' | 'train';

interface RoadCameraItem {
  id: string;
  name: string;
  roadInfo: string;
  direction: string;
  lat: number;
  lng: number;
  imageUrl: string;
  videoUrl: string | null;
  embedUrl?: string | null;
  watchUrl?: string | null;
  streamKind?: 'live_video' | 'live_snapshot';
  cameraType: CameraCategoryType;
  airportCode?: string | null;
  updatedAt: string | null;
  region: string;
  source: string;
}

const CAMERA_REGIONS = [
  { id: 'lhr', label: '✈ Heathrow (LHR)', lat: 51.47, lng: -0.4543 },
  { id: 'gva', label: '✈ Genève / Alpes', lat: 46.2381, lng: 6.109 },
  { id: 'inn', label: '✈ Innsbruck (INN)', lat: 47.2602, lng: 11.344 },
  { id: 'lax', label: '✈ Los Angeles (LAX)', lat: 33.9416, lng: -118.4085 },
  { id: 'hannover', label: '🚆 Hanovre ICE (DE)', lat: 52.3767, lng: 9.7417 },
  { id: 'york', label: '🚆 York Railcam (UK)', lat: 53.9579, lng: -1.0932 },
  { id: 'tokyo', label: '🚆 Shinkansen & Tokyo', lat: 35.6938, lng: 139.6996 },
  { id: 'lyon', label: 'Lyon · CRITER (FR)', lat: 45.7578, lng: 4.832 },
  { id: 'london', label: 'Londres · TfL (UK)', lat: 51.5072, lng: -0.1276 },
  { id: 'finland', label: 'Finlande · Routes', lat: 60.1699, lng: 24.9384 },
  { id: 'california', label: 'Californie · Routes', lat: 37.7749, lng: -122.4194 },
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

function sanitizeYoutubeVideoId(
  videoId: unknown
): { embedUrl: string; imageUrl: string; watchUrl: string } | null {
  if (typeof videoId !== 'string') return null;
  const cleanId = videoId.trim();
  if (!/^[a-zA-Z0-9_-]{11}$/.test(cleanId)) return null;
  return {
    embedUrl: `https://www.youtube.com/embed/${cleanId}?autoplay=1&mute=1&rel=0`,
    imageUrl: `https://i.ytimg.com/vi/${cleanId}/hqdefault.jpg`,
    watchUrl: `https://www.youtube.com/watch?v=${cleanId}`,
  };
}

const STATIC_AIRPORT_SNAPSHOT_CAMS: RoadCameraItem[] = [
  {
    id: 'air-gva-roundshot',
    name: 'Aéroport de Genève · Piste & Tarmac',
    roadInfo: 'GVA · Panorama haute définition en direct',
    direction: 'Piste 04/22',
    lat: 46.2381,
    lng: 6.109,
    imageUrl: 'https://backend.roundshot.com/cams/1477/medium',
    videoUrl: null,
    embedUrl: null,
    watchUrl: null,
    streamKind: 'live_snapshot',
    cameraType: 'airport',
    airportCode: 'GVA',
    updatedAt: null,
    region: 'Genève (Suisse)',
    source: 'Roundshot · GVA',
  },
  {
    id: 'air-brn-roundshot',
    name: 'Aéroport de Berne-Belp · Pistes',
    roadInfo: 'BRN · Vue panoramique en direct',
    direction: 'Piste 14/32',
    lat: 46.9122,
    lng: 7.4992,
    imageUrl: 'https://backend.roundshot.com/cams/1637/medium',
    videoUrl: null,
    embedUrl: null,
    watchUrl: null,
    streamKind: 'live_snapshot',
    cameraType: 'airport',
    airportCode: 'BRN',
    updatedAt: null,
    region: 'Berne (Suisse)',
    source: 'Roundshot · BRN',
  },
  {
    id: 'air-sir-roundshot',
    name: 'Aéroport de Sion · Tarmac & Alpes',
    roadInfo: 'SIR · Vue directe piste alpine',
    direction: 'Piste 07/25',
    lat: 46.2196,
    lng: 7.3268,
    imageUrl: 'https://backend.roundshot.com/cams/518/medium',
    videoUrl: null,
    embedUrl: null,
    watchUrl: null,
    streamKind: 'live_snapshot',
    cameraType: 'airport',
    airportCode: 'SIR',
    updatedAt: null,
    region: 'Sion (Suisse)',
    source: 'Roundshot · SIR',
  },
  {
    id: 'air-inn-panomax',
    name: 'Aéroport d’Innsbruck · Approche & Piste',
    roadInfo: 'INN · Tyrol · Caméra piste en direct',
    direction: 'Piste 08/26',
    lat: 47.2602,
    lng: 11.344,
    imageUrl: 'https://panodata.panomax.com/cams/1221/recent_reduced.jpg',
    videoUrl: null,
    embedUrl: null,
    watchUrl: null,
    streamKind: 'live_snapshot',
    cameraType: 'airport',
    airportCode: 'INN',
    updatedAt: null,
    region: 'Innsbruck (Autriche)',
    source: 'Panomax · INN',
  },
  {
    id: 'air-szg-panomax',
    name: 'Aéroport de Salzbourg · Piste & Terminal',
    roadInfo: 'SZG · Vue panoramique en direct',
    direction: 'Piste 15/33',
    lat: 47.7933,
    lng: 13.0043,
    imageUrl: 'https://panodata.panomax.com/cams/966/recent_reduced.jpg',
    videoUrl: null,
    embedUrl: null,
    watchUrl: null,
    streamKind: 'live_snapshot',
    cameraType: 'airport',
    airportCode: 'SZG',
    updatedAt: null,
    region: 'Salzbourg (Autriche)',
    source: 'Panomax · SZG',
  },
];

const YT_SCRAPE_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

function extractYtInitialData(html: string): unknown | null {
  const marker = 'var ytInitialData = ';
  const start = html.indexOf(marker);
  if (start === -1) return null;
  const jsonStart = start + marker.length;
  const end = html.indexOf(';</script>', jsonStart);
  if (end === -1) return null;
  try {
    return JSON.parse(html.slice(jsonStart, end));
  } catch {
    return null;
  }
}

interface ParsedYtLiveItem {
  videoId: string;
  title: string;
  owner: string;
}

function collectLiveYtItems(root: unknown): ParsedYtLiveItem[] {
  const results: ParsedYtLiveItem[] = [];
  const seenIds = new Set<string>();
  const stack: unknown[] = [root];
  let visited = 0;

  while (stack.length > 0 && visited < 18000) {
    visited += 1;
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i -= 1) {
        stack.push(node[i]);
      }
      continue;
    }

    const obj = node as Record<string, unknown>;

    const lockup = obj.lockupViewModel as Record<string, unknown> | undefined;
    if (lockup && typeof lockup.contentId === 'string') {
      const lockupStr = JSON.stringify(lockup);
      if (lockupStr.includes('THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE')) {
        const meta = lockup.metadata as Record<string, unknown> | undefined;
        const lmeta = meta?.lockupMetadataViewModel as
          | Record<string, unknown>
          | undefined;
        const titleObj = lmeta?.title as Record<string, unknown> | undefined;
        const title = String(titleObj?.content ?? '').trim();
        if (
          title &&
          !/re-?live|replay|highlights|best of/i.test(title) &&
          !seenIds.has(lockup.contentId)
        ) {
          seenIds.add(lockup.contentId);
          results.push({
            videoId: lockup.contentId,
            title,
            owner: '',
          });
        }
      }
    }

    const vr = obj.videoRenderer as Record<string, unknown> | undefined;
    if (vr && typeof vr.videoId === 'string') {
      const vrStr = JSON.stringify({
        overlays: vr.thumbnailOverlays,
        badges: vr.badges,
      });
      if (vrStr.includes('"LIVE"')) {
        const titleObj = vr.title as
          | { runs?: Array<{ text?: string }>; simpleText?: string }
          | undefined;
        const title = String(
          titleObj?.runs?.[0]?.text ?? titleObj?.simpleText ?? ''
        ).trim();
        const ownerObj = vr.ownerText as
          | { runs?: Array<{ text?: string }> }
          | undefined;
        const owner = String(ownerObj?.runs?.[0]?.text ?? '').trim();
        if (
          title &&
          !/re-?live|replay|highlights|best of/i.test(title) &&
          !seenIds.has(vr.videoId)
        ) {
          seenIds.add(vr.videoId);
          results.push({
            videoId: vr.videoId,
            title,
            owner,
          });
        }
      }
    }

    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') {
        stack.push(val);
      }
    }
  }

  return results;
}

async function fetchYoutubeHandleStreams(
  handle: string
): Promise<ParsedYtLiveItem[]> {
  try {
    const cleanHandle = handle.replace(/[^a-zA-Z0-9_.-]/g, '');
    const res = await fetch(`https://www.youtube.com/@${cleanHandle}/streams`, {
      headers: YT_SCRAPE_HEADERS,
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const data = extractYtInitialData(html);
    if (!data) return [];
    return collectLiveYtItems(data);
  } catch {
    return [];
  }
}

async function fetchYoutubeLiveSearch(
  query: string
): Promise<ParsedYtLiveItem[]> {
  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgJAAQ%253D%253D`,
      {
        headers: YT_SCRAPE_HEADERS,
        signal: AbortSignal.timeout(7000),
      }
    );
    if (!res.ok) return [];
    const html = await res.text();
    const data = extractYtInitialData(html);
    if (!data) return [];
    return collectLiveYtItems(data);
  } catch {
    return [];
  }
}

const VIRTUAL_RAILFAN_HUBS: Array<{
  keyword: RegExp;
  label: string;
  region: string;
  lat: number;
  lng: number;
}> = [
  {
    keyword: /ashland/i,
    label: 'Gare d’Ashland (VA) · Trafic CSX & Amtrak',
    region: 'Virginie (US)',
    lat: 37.759,
    lng: -77.4811,
  },
  {
    keyword: /cresson/i,
    label: 'Cresson (PA) · Norfolk Southern',
    region: 'Pennsylvanie (US)',
    lat: 40.4612,
    lng: -78.5878,
  },
  {
    keyword: /folkston/i,
    label: 'Folkston Funnel (GA) · Couloir ferroviaire',
    region: 'Géorgie (US)',
    lat: 30.8305,
    lng: -82.0094,
  },
  {
    keyword: /st\.?\s*louis|saint louis/i,
    label: 'Saint-Louis (MO) · Nœud ferroviaire',
    region: 'Missouri (US)',
    lat: 38.6177,
    lng: -90.2007,
  },
  {
    keyword: /cheyenne/i,
    label: 'Cheyenne (WY) · Union Pacific',
    region: 'Wyoming (US)',
    lat: 41.1322,
    lng: -104.8194,
  },
  {
    keyword: /salt lake/i,
    label: 'Salt Lake City (UT) · Voies principales',
    region: 'Utah (US)',
    lat: 40.7689,
    lng: -111.9083,
  },
  {
    keyword: /spokane/i,
    label: 'Spokane (WA) · BNSF & Union Pacific',
    region: 'Washington (US)',
    lat: 47.6572,
    lng: -117.4167,
  },
  {
    keyword: /plant city/i,
    label: 'Plant City (FL) · Trains CSX',
    region: 'Floride (US)',
    lat: 28.0186,
    lng: -82.1129,
  },
  {
    keyword: /greeley/i,
    label: 'Greeley (CO) · Ligne Union Pacific',
    region: 'Colorado (US)',
    lat: 40.4233,
    lng: -104.6914,
  },
  {
    keyword: /la plata/i,
    label: 'La Plata (MO) · Amtrak & BNSF',
    region: 'Missouri (US)',
    lat: 40.0239,
    lng: -92.4906,
  },
];

let dynamicTransportCache: {
  fetchedAt: number;
  items: RoadCameraItem[];
} | null = null;
let dynamicTransportPromise: Promise<RoadCameraItem[]> | null = null;

async function getDynamicTransportCameras(): Promise<RoadCameraItem[]> {
  if (
    dynamicTransportCache &&
    Date.now() - dynamicTransportCache.fetchedAt < 5 * 60_000
  ) {
    return dynamicTransportCache.items;
  }
  if (dynamicTransportPromise) {
    return dynamicTransportPromise;
  }

  dynamicTransportPromise = (async () => {
    try {
      const [
        bigJet,
        flightFocus,
        manchester,
        lax,
        hannover,
        virtualRailfan,
        ukRailSearch,
        jpRailSearch,
        euAirSearch,
      ] = await Promise.all([
        fetchYoutubeHandleStreams('BigJetTV'),
        fetchYoutubeHandleStreams('flightfocus365'),
        fetchYoutubeHandleStreams('BLUE-SKY-LIVE'),
        fetchYoutubeHandleStreams('AirlineVideosLivePlus'),
        fetchYoutubeHandleStreams('RailcamHannover'),
        fetchYoutubeHandleStreams('VirtualRailfan'),
        fetchYoutubeLiveSearch('railcam uk york live'),
        fetchYoutubeLiveSearch('shinkansen live camera 24/7'),
        fetchYoutubeLiveSearch('schiphol airport live stream'),
      ]);

      const items: RoadCameraItem[] = [...STATIC_AIRPORT_SNAPSHOT_CAMS];
      const usedVideoIds = new Set<string>();

      const pushYtCam = (
        videoId: string,
        meta: {
          id: string;
          name: string;
          roadInfo: string;
          direction: string;
          lat: number;
          lng: number;
          cameraType: 'airport' | 'train';
          airportCode?: string | null;
          region: string;
          source: string;
        }
      ) => {
        if (usedVideoIds.has(videoId)) return;
        const yt = sanitizeYoutubeVideoId(videoId);
        if (!yt) return;
        usedVideoIds.add(videoId);
        items.push({
          id: meta.id,
          name: meta.name,
          roadInfo: meta.roadInfo,
          direction: meta.direction,
          lat: meta.lat,
          lng: meta.lng,
          imageUrl: yt.imageUrl,
          videoUrl: null,
          embedUrl: yt.embedUrl,
          watchUrl: yt.watchUrl,
          streamKind: 'live_video',
          cameraType: meta.cameraType,
          airportCode: meta.airportCode ?? null,
          updatedAt: new Date().toISOString(),
          region: meta.region,
          source: meta.source,
        });
      };

      // Heathrow Airport LHR live runways
      if (bigJet[0]) {
        pushYtCam(bigJet[0].videoId, {
          id: `air-lhr-bigjet-${bigJet[0].videoId}`,
          name: 'Aéroport Londres-Heathrow · Piste Sud en direct',
          roadInfo: 'LHR · Décollages & atterrissages 24/7',
          direction: 'Piste 27L/09R',
          lat: 51.4648,
          lng: -0.453,
          cameraType: 'airport',
          airportCode: 'LHR',
          region: 'Londres · Heathrow (UK)',
          source: 'BigJetTV · Live 24/7',
        });
      }
      if (flightFocus[0]) {
        pushYtCam(flightFocus[0].videoId, {
          id: `air-lhr-ff-${flightFocus[0].videoId}`,
          name: 'Aéroport Londres-Heathrow · Piste Nord en direct',
          roadInfo: 'LHR · Approches & pistes en temps réel',
          direction: 'Piste 27R/09L',
          lat: 51.4775,
          lng: -0.4614,
          cameraType: 'airport',
          airportCode: 'LHR',
          region: 'Londres · Heathrow (UK)',
          source: 'FlightFocus 365 · Live',
        });
      }

      // Manchester Airport MAN live
      if (manchester[0]) {
        pushYtCam(manchester[0].videoId, {
          id: `air-man-${manchester[0].videoId}`,
          name: 'Aéroport de Manchester · Pistes en direct',
          roadInfo: 'MAN · Avions en approche & décollage',
          direction: 'Piste 23R/05L',
          lat: 53.3537,
          lng: -2.275,
          cameraType: 'airport',
          airportCode: 'MAN',
          region: 'Manchester (UK)',
          source: 'Blue Sky Live · MAN',
        });
      }

      // Los Angeles LAX live runways (up to 2 streams)
      lax.slice(0, 2).forEach((entry, idx) => {
        const isNorth = /24L|24R|north/i.test(entry.title);
        pushYtCam(entry.videoId, {
          id: `air-lax-${idx}-${entry.videoId}`,
          name: isNorth
            ? 'Aéroport de Los Angeles (LAX) · Pistes Nord 24L/24R'
            : 'Aéroport de Los Angeles (LAX) · Pistes Sud 25L/25R',
          roadInfo: 'LAX · Flux vidéo direct des pistes',
          direction: isNorth ? 'Pistes 24L/24R' : 'Pistes 25L/25R',
          lat: isNorth ? 33.9495 : 33.9375,
          lng: isNorth ? -118.402 : -118.4085,
          cameraType: 'airport',
          airportCode: 'LAX',
          region: 'Los Angeles (US)',
          source: 'Airline Videos Live · LAX',
        });
      });

      // Schiphol AMS & Sint Maarten SXM from live search
      const amsMatch = euAirSearch.find((x) => /schiphol|ams/i.test(x.title));
      if (amsMatch) {
        pushYtCam(amsMatch.videoId, {
          id: `air-ams-${amsMatch.videoId}`,
          name: 'Aéroport Amsterdam-Schiphol · Pistes en direct',
          roadInfo: 'AMS · Mouvements avions temps réel',
          direction: 'Pistes Schiphol',
          lat: 52.3105,
          lng: 4.7683,
          cameraType: 'airport',
          airportCode: 'AMS',
          region: 'Amsterdam (Pays-Bas)',
          source: 'Schiphol Live Cam',
        });
      }
      const sxmMatch = euAirSearch.find((x) =>
        /maho|maarten|sxm/i.test(x.title)
      );
      if (sxmMatch) {
        pushYtCam(sxmMatch.videoId, {
          id: `air-sxm-${sxmMatch.videoId}`,
          name: 'Aéroport Princess Juliana (Saint-Martin) · Approche',
          roadInfo: 'SXM · Atterrissages rasants Maho Beach',
          direction: 'Piste 10',
          lat: 18.041,
          lng: -63.1089,
          cameraType: 'airport',
          airportCode: 'SXM',
          region: 'Saint-Martin (Caraïbes)',
          source: 'SXM Maho Live',
        });
      }

      // Live Trains: Hannover ICE / RE / Freight
      if (hannover[0]) {
        pushYtCam(hannover[0].videoId, {
          id: `train-hannover-${hannover[0].videoId}`,
          name: 'Trains ICE & Fret · Hanovre (Allemagne)',
          roadInfo: 'Grandes lignes ICE, régionaux RE & fret 24/7',
          direction: 'Corridor Hanovre',
          lat: 52.3767,
          lng: 9.7417,
          cameraType: 'train',
          region: 'Hanovre (Allemagne)',
          source: 'Railcam Hannover · Live',
        });
      }

      // Live Trains: UK Railcam York
      const yorkMatch = ukRailSearch.find((x) =>
        /york|railcam/i.test(`${x.title} ${x.owner}`)
      );
      if (yorkMatch) {
        pushYtCam(yorkMatch.videoId, {
          id: `train-uk-york-${yorkMatch.videoId}`,
          name: 'Gare de York · East Coast Main Line (UK)',
          roadInfo: 'Trains grande vitesse LNER & intercités en direct',
          direction: 'York ROC',
          lat: 53.9579,
          lng: -1.0932,
          cameraType: 'train',
          region: 'York (Royaume-Uni)',
          source: 'Railcam UK · Live',
        });
      }

      // Live Trains: Japan Shinkansen & Tokyo
      const shinkansenMatch = jpRailSearch.find((x) =>
        /shinkansen|koriyama/i.test(x.title)
      );
      if (shinkansenMatch) {
        pushYtCam(shinkansenMatch.videoId, {
          id: `train-jp-shinkansen-${shinkansenMatch.videoId}`,
          name: 'Shinkansen Tohoku · Ligne Grande Vitesse 320 km/h',
          roadInfo: 'Koriyama · Passage trains à grande vitesse en direct',
          direction: 'Tohoku Shinkansen',
          lat: 37.3982,
          lng: 140.3887,
          cameraType: 'train',
          region: 'Koriyama (Japon)',
          source: 'Shinkansen Live 24/7',
        });
      }
      const shinjukuMatch = jpRailSearch.find((x) => /shinjuku/i.test(x.title));
      if (shinjukuMatch) {
        pushYtCam(shinjukuMatch.videoId, {
          id: `train-jp-shinjuku-${shinjukuMatch.videoId}`,
          name: 'Gare de Tokyo-Shinjuku · Voies JR en direct',
          roadInfo: 'Trains express & métros de banlieue Tokyo 24/7',
          direction: 'Shinjuku JR',
          lat: 35.6938,
          lng: 139.6996,
          cameraType: 'train',
          region: 'Tokyo (Japon)',
          source: 'Tokyo JR Live Cam',
        });
      }
      const hamamatsuMatch = jpRailSearch.find((x) =>
        /hamamatsu/i.test(x.title)
      );
      if (hamamatsuMatch) {
        pushYtCam(hamamatsuMatch.videoId, {
          id: `train-jp-hamamatsu-${hamamatsuMatch.videoId}`,
          name: 'Tokyo Hamamatsucho · Shinkansen & Yamanote',
          roadInfo: 'Corridor ferroviaire Tokyo en direct',
          direction: 'Tokaido & JR',
          lat: 35.6556,
          lng: 139.7567,
          cameraType: 'train',
          region: 'Tokyo (Japon)',
          source: 'Tokyo Rail Live',
        });
      }

      // Live Trains: US Virtual Railfan selected major hubs
      const matchedHubs = new Set<string>();
      for (const vrItem of virtualRailfan) {
        if (matchedHubs.size >= 8) break;
        const hub = VIRTUAL_RAILFAN_HUBS.find(
          (h) => !matchedHubs.has(h.label) && h.keyword.test(vrItem.title)
        );
        if (!hub) continue;
        matchedHubs.add(hub.label);
        pushYtCam(vrItem.videoId, {
          id: `train-us-${vrItem.videoId}`,
          name: hub.label,
          roadInfo: 'Caméra ferroviaire 24/7 · Passages en direct',
          direction: 'Voies principales',
          lat: hub.lat,
          lng: hub.lng,
          cameraType: 'train',
          region: hub.region,
          source: 'Virtual Railfan · Live',
        });
      }

      dynamicTransportCache = { fetchedAt: Date.now(), items };
      return items;
    } finally {
      dynamicTransportPromise = null;
    }
  })();

  return dynamicTransportPromise;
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
      cameraType: 'road',
      streamKind: 'live_snapshot',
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
      cameraType: 'road',
      streamKind: videoUrl ? 'live_video' : 'live_snapshot',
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
      cameraType: 'road',
      streamKind: 'live_snapshot',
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
        cameraType: 'road',
        streamKind: 'live_snapshot',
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
  transportCameras: RoadCameraItem[];
  availableRegions: typeof CAMERA_REGIONS;
}> {
  const radiusMeters = radiusKm * 1000;
  const roadTasks: Array<Promise<RoadCameraItem[]>> = [];

  if (haversineMeters(lat, lng, 45.7578, 4.832) <= radiusMeters + 120_000) {
    roadTasks.push(getLyonCameras());
  }
  if (haversineMeters(lat, lng, 51.5072, -0.1276) <= radiusMeters + 120_000) {
    roadTasks.push(getLondonCameras());
  }
  if (lat >= 58 && lat <= 71 && lng >= 18 && lng <= 33) {
    roadTasks.push(getFinlandCameras());
  }
  if (lat >= 31 && lat <= 42.5 && lng >= -125 && lng <= -114) {
    roadTasks.push(getCaltransCameras());
  }

  const [settledRoads, transportRes] = await Promise.all([
    Promise.allSettled(roadTasks),
    getDynamicTransportCameras().catch(() => STATIC_AIRPORT_SNAPSHOT_CAMS),
  ]);

  const nearbyRoads: RoadCameraItem[] = [];
  for (const res of settledRoads) {
    if (res.status !== 'fulfilled') continue;
    for (const cam of res.value) {
      if (haversineMeters(lat, lng, cam.lat, cam.lng) <= radiusMeters) {
        nearbyRoads.push(cam);
      }
    }
  }

  nearbyRoads.sort(
    (a, b) =>
      haversineMeters(lat, lng, a.lat, a.lng) -
      haversineMeters(lat, lng, b.lat, b.lng)
  );

  const sortedTransport = [...transportRes].sort(
    (a, b) =>
      haversineMeters(lat, lng, a.lat, a.lng) -
      haversineMeters(lat, lng, b.lat, b.lng)
  );

  // Always expose all live airport & train streams + nearby road cameras
  const combined: RoadCameraItem[] = [];
  const seenCamIds = new Set<string>();
  for (const tCam of sortedTransport) {
    if (!seenCamIds.has(tCam.id)) {
      seenCamIds.add(tCam.id);
      combined.push(tCam);
    }
  }
  for (const rCam of nearbyRoads) {
    if (combined.length >= 110) break;
    if (!seenCamIds.has(rCam.id)) {
      seenCamIds.add(rCam.id);
      combined.push(rCam);
    }
  }

  combined.sort((a, b) => {
    const da = haversineMeters(lat, lng, a.lat, a.lng);
    const db = haversineMeters(lat, lng, b.lat, b.lng);
    const aNear = da <= radiusMeters;
    const bNear = db <= radiusMeters;
    if (aNear !== bNear) return aNear ? -1 : 1;
    return da - db;
  });

  return {
    cameras: combined,
    transportCameras: sortedTransport,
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

  app.get('/api/radar/flight-details', async (req: Request, res: Response) => {
    const hex = String(req.query.hex ?? '').trim();
    const callsign = String(req.query.callsign ?? '').trim();
    if (!hex && !callsign) {
      res.status(400).json({ error: 'Identifiant de vol requis.' });
      return;
    }

    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const hasCoords =
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180;

    const speedKmh = Number(req.query.speedKmh);
    const altitudeMeters = Number(req.query.altitudeMeters);
    const verticalRateFpm = Number(req.query.verticalRateFpm);
    const onGround = req.query.onGround === 'true';
    const aircraftTypeParam = String(req.query.aircraftType ?? '').trim();

    try {
      const meta = await lookupFlightMetadata(callsign, hex);
      const effectiveType = meta.aircraftTypeCode || aircraftTypeParam;

      let flightPhaseLabel = 'En vol';
      if (onGround) {
        flightPhaseLabel = 'Au sol';
      } else if (
        Number.isFinite(verticalRateFpm) &&
        verticalRateFpm > 350 &&
        (!Number.isFinite(altitudeMeters) || altitudeMeters < 6500)
      ) {
        flightPhaseLabel = 'Montée initiale';
      } else if (
        Number.isFinite(verticalRateFpm) &&
        verticalRateFpm < -350 &&
        (!Number.isFinite(altitudeMeters) || altitudeMeters < 6500)
      ) {
        flightPhaseLabel = 'Approche / Descente';
      } else if (Number.isFinite(altitudeMeters) && altitudeMeters >= 7500) {
        flightPhaseLabel = 'En croisière';
      }

      let routeMatchesTrack = false;
      let estimatedDepartureMs: number | null = null;
      let estimatedArrivalMs: number | null = null;
      let totalDurationMinutes: number | null = null;
      let distanceTotalKm: number | null = null;
      let distanceFlownKm: number | null = null;
      let distanceRemainingKm: number | null = null;
      let progressPercent: number | null = null;

      if (meta.origin && meta.destination && hasCoords) {
        const totalKm =
          haversineMeters(
            meta.origin.lat,
            meta.origin.lng,
            meta.destination.lat,
            meta.destination.lng
          ) / 1000;
        const dOriginKm =
          haversineMeters(meta.origin.lat, meta.origin.lng, lat, lng) / 1000;
        const dDestKm =
          haversineMeters(lat, lng, meta.destination.lat, meta.destination.lng) /
          1000;

        routeMatchesTrack =
          totalKm <= 10 || dOriginKm + dDestKm <= totalKm * 1.45 + 250;

        if (routeMatchesTrack) {
          distanceTotalKm = Math.round(totalKm);
          distanceFlownKm = Math.round(dOriginKm);
          distanceRemainingKm = Math.round(dDestKm);

          const nominalCruise = estimateNominalCruiseSpeedKmh(effectiveType);
          const liveSpeed =
            Number.isFinite(speedKmh) && speedKmh > 110 ? speedKmh : nominalCruise;
          const flownSpeed =
            dOriginKm < 90
              ? Math.max(liveSpeed * 0.86, nominalCruise * 0.65)
              : Math.max(liveSpeed * 0.95, nominalCruise * 0.85);
          const remSpeed =
            dDestKm < 90
              ? Math.max(liveSpeed * 0.86, nominalCruise * 0.65)
              : Math.max(liveSpeed, nominalCruise * 0.9);

          const now = Date.now();
          if (onGround && dOriginKm < 15) {
            flightPhaseLabel = 'Au départ · au sol';
            estimatedDepartureMs = now;
            const totalHours = totalKm / Math.max(nominalCruise * 0.92, 420) + 0.18;
            estimatedArrivalMs = Math.round(now + totalHours * 3_600_000);
            totalDurationMinutes = Math.max(
              20,
              Math.round((estimatedArrivalMs - estimatedDepartureMs) / 60_000)
            );
            progressPercent = 0;
          } else if (onGround && dDestKm < 15) {
            flightPhaseLabel = 'Arrivé · au sol';
            const totalHours = totalKm / Math.max(nominalCruise * 0.92, 420) + 0.18;
            estimatedArrivalMs = now;
            estimatedDepartureMs = Math.round(now - totalHours * 3_600_000);
            totalDurationMinutes = Math.max(
              20,
              Math.round((estimatedArrivalMs - estimatedDepartureMs) / 60_000)
            );
            progressPercent = 100;
          } else {
            const elapsedHours = dOriginKm / flownSpeed + (dOriginKm > 25 ? 0.08 : 0);
            const remainingHours = dDestKm / remSpeed + (dDestKm > 25 ? 0.1 : 0);
            estimatedDepartureMs = Math.round(now - elapsedHours * 3_600_000);
            estimatedArrivalMs = Math.round(now + remainingHours * 3_600_000);
            totalDurationMinutes = Math.max(
              15,
              Math.round((estimatedArrivalMs - estimatedDepartureMs) / 60_000)
            );
            progressPercent = Math.min(
              99,
              Math.max(
                1,
                Math.round((dOriginKm / Math.max(1, dOriginKm + dDestKm)) * 100)
              )
            );
          }
        }
      }

      res.json({
        id: hex,
        callsign: callsign || hex.toUpperCase(),
        callsignIata: meta.callsignIata,
        airlineName: meta.airlineName,
        airlineIata: meta.airlineIata,
        manufacturer: meta.manufacturer,
        aircraftModel: meta.aircraftModel,
        aircraftTypeCode: effectiveType || null,
        registration: meta.registration,
        registeredOwner: meta.registeredOwner,
        countryName: meta.countryName,
        photoUrl: meta.photoUrl,
        origin: routeMatchesTrack ? meta.origin : null,
        destination: routeMatchesTrack ? meta.destination : null,
        routeMatchesTrack,
        estimatedDepartureMs,
        estimatedArrivalMs,
        totalDurationMinutes,
        distanceTotalKm,
        distanceFlownKm,
        distanceRemainingKm,
        progressPercent,
        flightPhaseLabel,
        source: meta.source,
      });
    } catch {
      res.status(502).json({
        error: 'Informations de vol temporairement indisponibles.',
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
        transportCameras: data.transportCameras,
        availableRegions: data.availableRegions,
        updatedAt: Date.now(),
      });
    } catch {
      res.status(502).json({
        error: 'Flux des caméras en direct temporairement indisponible.',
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
