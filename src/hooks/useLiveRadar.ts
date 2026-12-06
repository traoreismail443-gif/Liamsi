import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  FlightRadarItem,
  LatLngPoint,
  RadarMode,
  RoadCameraItem,
  TrainRadarItem,
} from '../types/location';
import { haversineDistanceMeters } from '../utils/geo';

export interface CameraRegionPreset {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

export function projectLatLng(
  lat: number,
  lng: number,
  headingDeg: number,
  distanceMeters: number
): LatLngPoint {
  if (!Number.isFinite(distanceMeters) || distanceMeters === 0) {
    return { lat, lng };
  }
  const R = 6371000;
  const brng = (headingDeg * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180;
  const lng1 = (lng * Math.PI) / 180;
  const dr = distanceMeters / R;

  const sinLat1 = Math.sin(lat1);
  const cosLat1 = Math.cos(lat1);
  const sinDr = Math.sin(dr);
  const cosDr = Math.cos(dr);

  const lat2 = Math.asin(sinLat1 * cosDr + cosLat1 * sinDr * Math.cos(brng));
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(brng) * sinDr * cosLat1,
      cosDr - sinLat1 * Math.sin(lat2)
    );

  return {
    lat: (lat2 * 180) / Math.PI,
    lng: (lng2 * 180) / Math.PI,
  };
}

export function buildFlightProjectedPath(
  flight: FlightRadarItem,
  minutesAhead = 6
): LatLngPoint[] {
  if (
    flight.onGround ||
    flight.heading === null ||
    !flight.speedKmh ||
    flight.speedKmh < 25
  ) {
    return [];
  }
  const speedMs = flight.speedKmh / 3.6;
  const points: LatLngPoint[] = [{ lat: flight.lat, lng: flight.lng }];
  for (let m = 1; m <= minutesAhead; m += 1) {
    points.push(
      projectLatLng(flight.lat, flight.lng, flight.heading, speedMs * m * 60)
    );
  }
  return points;
}

export function useLiveRadar(
  center: LatLngPoint,
  radiusKm: number,
  mode: RadarMode,
  enabled: boolean
) {
  const [flights, setFlights] = useState<FlightRadarItem[]>([]);
  const [trains, setTrains] = useState<TrainRadarItem[]>([]);
  const [cameras, setCameras] = useState<RoadCameraItem[]>([]);
  const [transportCameras, setTransportCameras] = useState<RoadCameraItem[]>([]);
  const [cameraRegions, setCameraRegions] = useState<CameraRegionPreset[]>([]);
  const [flightTrails, setFlightTrails] = useState<
    Record<string, LatLngPoint[]>
  >({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const centerLat = Number(center.lat.toFixed(2));
  const centerLng = Number(center.lng.toFixed(2));
  const clampedRadiusKm = Math.min(Math.max(Math.round(radiusKm), 20), 500);
  const abortRef = useRef<AbortController | null>(null);
  const trailsRef = useRef<Record<string, LatLngPoint[]>>({});

  const fetchRadar = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);

    const qs = `lat=${encodeURIComponent(centerLat)}&lng=${encodeURIComponent(centerLng)}&radiusKm=${encodeURIComponent(clampedRadiusKm)}`;
    const wantFlights = mode === 'all' || mode === 'flights';
    const wantTrains = mode === 'all' || mode === 'trains';
    const wantCameras = mode === 'all' || mode === 'cameras';

    try {
      const [flightsRes, trainsRes, camerasRes] = await Promise.all([
        wantFlights
          ? fetch(`/api/radar/flights?${qs}`, { signal: controller.signal })
          : Promise.resolve(null),
        wantTrains
          ? fetch(`/api/radar/trains?${qs}`, { signal: controller.signal })
          : Promise.resolve(null),
        wantCameras
          ? fetch(`/api/radar/cameras?${qs}`, { signal: controller.signal })
          : Promise.resolve(null),
      ]);

      if (controller.signal.aborted) return;

      const batchNow = Date.now();
      let nextFlights: FlightRadarItem[] = [];
      let nextTrains: TrainRadarItem[] = [];
      let nextCameras: RoadCameraItem[] = [];
      let nextTransportCameras: RoadCameraItem[] = [];
      let nextRegions: CameraRegionPreset[] = [];
      let failedCount = 0;
      let requestedCount = 0;

      if (flightsRes) {
        requestedCount += 1;
        if (flightsRes.ok) {
          const payload = (await flightsRes.json()) as {
            flights?: FlightRadarItem[];
          };
          nextFlights = (Array.isArray(payload.flights) ? payload.flights : []).map(
            (f) => ({ ...f, fetchedAtMs: batchNow })
          );
        } else {
          failedCount += 1;
        }
      }

      if (trainsRes) {
        requestedCount += 1;
        if (trainsRes.ok) {
          const payload = (await trainsRes.json()) as {
            trains?: TrainRadarItem[];
          };
          nextTrains = (Array.isArray(payload.trains) ? payload.trains : []).map(
            (t) => ({ ...t, fetchedAtMs: batchNow })
          );
        } else {
          failedCount += 1;
        }
      }

      if (camerasRes) {
        requestedCount += 1;
        if (camerasRes.ok) {
          const payload = (await camerasRes.json()) as {
            cameras?: RoadCameraItem[];
            transportCameras?: RoadCameraItem[];
            availableRegions?: CameraRegionPreset[];
          };
          nextCameras = Array.isArray(payload.cameras) ? payload.cameras : [];
          nextTransportCameras = Array.isArray(payload.transportCameras)
            ? payload.transportCameras
            : nextCameras.filter(
                (c) => c.cameraType === 'airport' || c.cameraType === 'train'
              );
          if (Array.isArray(payload.availableRegions)) {
            nextRegions = payload.availableRegions;
          }
        } else {
          failedCount += 1;
        }
      }

      if (wantFlights && nextFlights.length > 0) {
        const activeIds = new Set(nextFlights.map((f) => f.id));
        const nextTrails: Record<string, LatLngPoint[]> = {};
        for (const f of nextFlights) {
          const existing = trailsRef.current[f.id] ?? [];
          const pt = { lat: f.lat, lng: f.lng };
          if (existing.length === 0) {
            // Seed short back-projected tail so trajectories appear immediately
            const seeded: LatLngPoint[] = [];
            if (
              !f.onGround &&
              f.heading !== null &&
              f.speedKmh &&
              f.speedKmh > 40
            ) {
              const speedMs = f.speedKmh / 3.6;
              seeded.push(
                projectLatLng(f.lat, f.lng, (f.heading + 180) % 360, speedMs * 45)
              );
            }
            seeded.push(pt);
            nextTrails[f.id] = seeded;
          } else {
            const last = existing[existing.length - 1];
            const dist = haversineDistanceMeters(last, pt);
            if (dist >= 40) {
              nextTrails[f.id] = [...existing.slice(-59), pt];
            } else {
              nextTrails[f.id] = existing;
            }
          }
        }
        // Keep trails for active flights only
        for (const key of Object.keys(trailsRef.current)) {
          if (activeIds.has(key) && !nextTrails[key]) {
            nextTrails[key] = trailsRef.current[key];
          }
        }
        trailsRef.current = nextTrails;
        setFlightTrails(nextTrails);
      } else if (!wantFlights) {
        trailsRef.current = {};
        setFlightTrails({});
      }

      if (!flightsRes || flightsRes.ok) {
        setFlights(wantFlights ? nextFlights : []);
      }
      if (!trainsRes || trainsRes.ok) {
        setTrains(wantTrains ? nextTrains : []);
      }
      if (!camerasRes || camerasRes.ok) {
        setCameras(wantCameras ? nextCameras : []);
        if (wantCameras && nextTransportCameras.length > 0) {
          setTransportCameras(nextTransportCameras);
        }
      }
      if (nextRegions.length > 0) {
        setCameraRegions(nextRegions);
      }
      setLastUpdatedAt(batchNow);
      if (requestedCount > 0 && failedCount === requestedCount) {
        setError('Flux radar temporairement indisponible. Réessayez dans un instant.');
      }
      setIsLoading(false);
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setIsLoading(false);
      setError('Impossible de récupérer les données radar en direct.');
    }
  }, [centerLat, centerLng, clampedRadiusKm, mode]);

  useEffect(() => {
    if (!enabled) {
      abortRef.current?.abort();
      setIsLoading(false);
      return;
    }

    void fetchRadar();
    const timer = window.setInterval(() => {
      void fetchRadar();
    }, 10_000);

    return () => {
      window.clearInterval(timer);
      abortRef.current?.abort();
    };
  }, [enabled, fetchRadar, refreshNonce]);

  const refresh = useCallback(() => {
    setRefreshNonce((n) => n + 1);
  }, []);

  return {
    flights,
    trains,
    cameras,
    transportCameras,
    cameraRegions,
    flightTrails,
    isLoading,
    error,
    lastUpdatedAt,
    refresh,
  };
}

export function useAnimatedRadarVehicles(
  flights: FlightRadarItem[],
  trains: TrainRadarItem[],
  enabled: boolean
): {
  animatedFlights: FlightRadarItem[];
  animatedTrains: TrainRadarItem[];
} {
  const [tickNow, setTickNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled || (flights.length === 0 && trains.length === 0)) {
      return;
    }
    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const intervalMs = prefersReduced ? 2000 : 300;

    setTickNow(Date.now());
    const id = window.setInterval(() => {
      setTickNow(Date.now());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [enabled, flights.length, trains.length]);

  const animatedFlights = useMemo(() => {
    if (!enabled || flights.length === 0) return flights;
    return flights.map((flight) => {
      if (
        flight.onGround ||
        flight.heading === null ||
        !flight.speedKmh ||
        flight.speedKmh < 25
      ) {
        return flight;
      }
      const baseMs = flight.fetchedAtMs ?? tickNow;
      const dtSec = Math.min(Math.max((tickNow - baseMs) / 1000, 0), 22);
      if (dtSec <= 0.05) return flight;
      const distMeters = (flight.speedKmh / 3.6) * dtSec;
      const pos = projectLatLng(
        flight.lat,
        flight.lng,
        flight.heading,
        distMeters
      );
      return {
        ...flight,
        lat: pos.lat,
        lng: pos.lng,
      };
    });
  }, [enabled, flights, tickNow]);

  const animatedTrains = useMemo(() => {
    if (!enabled || trains.length === 0) return trains;
    return trains.map((train) => {
      if (
        train.segmentStartLat != null &&
        train.segmentStartLng != null &&
        train.segmentEndLat != null &&
        train.segmentEndLng != null &&
        train.segmentStartMs != null &&
        train.segmentEndMs != null &&
        train.segmentEndMs > train.segmentStartMs
      ) {
        if (tickNow < train.segmentStartMs) {
          return {
            ...train,
            lat: train.segmentStartLat,
            lng: train.segmentStartLng,
          };
        }
        const ratio = Math.min(
          1,
          Math.max(
            0,
            (tickNow - train.segmentStartMs) /
              (train.segmentEndMs - train.segmentStartMs)
          )
        );
        return {
          ...train,
          lat:
            train.segmentStartLat +
            (train.segmentEndLat - train.segmentStartLat) * ratio,
          lng:
            train.segmentStartLng +
            (train.segmentEndLng - train.segmentStartLng) * ratio,
        };
      }

      if (train.speedKmh && train.speedKmh > 5 && train.heading !== null) {
        const baseMs = train.fetchedAtMs ?? tickNow;
        const dtSec = Math.min(Math.max((tickNow - baseMs) / 1000, 0), 22);
        if (dtSec <= 0.05) return train;
        const pos = projectLatLng(
          train.lat,
          train.lng,
          train.heading,
          (train.speedKmh / 3.6) * dtSec
        );
        return {
          ...train,
          lat: pos.lat,
          lng: pos.lng,
        };
      }

      return train;
    });
  }, [enabled, trains, tickNow]);

  return { animatedFlights, animatedTrains };
}
