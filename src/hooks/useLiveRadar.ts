import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  FlightRadarItem,
  LatLngPoint,
  RadarMode,
  RoadCameraItem,
  TrainRadarItem,
} from '../types/location';

export interface CameraRegionPreset {
  id: string;
  label: string;
  lat: number;
  lng: number;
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
  const [cameraRegions, setCameraRegions] = useState<CameraRegionPreset[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const centerLat = Number(center.lat.toFixed(2));
  const centerLng = Number(center.lng.toFixed(2));
  const abortRef = useRef<AbortController | null>(null);

  const fetchRadar = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);

    const qs = `lat=${encodeURIComponent(centerLat)}&lng=${encodeURIComponent(centerLng)}&radiusKm=${encodeURIComponent(radiusKm)}`;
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

      let nextFlights: FlightRadarItem[] = [];
      let nextTrains: TrainRadarItem[] = [];
      let nextCameras: RoadCameraItem[] = [];
      let nextRegions: CameraRegionPreset[] = [];
      let failedCount = 0;
      let requestedCount = 0;

      if (flightsRes) {
        requestedCount += 1;
        if (flightsRes.ok) {
          const payload = (await flightsRes.json()) as {
            flights?: FlightRadarItem[];
          };
          nextFlights = Array.isArray(payload.flights) ? payload.flights : [];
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
          nextTrains = Array.isArray(payload.trains) ? payload.trains : [];
        } else {
          failedCount += 1;
        }
      }

      if (camerasRes) {
        requestedCount += 1;
        if (camerasRes.ok) {
          const payload = (await camerasRes.json()) as {
            cameras?: RoadCameraItem[];
            availableRegions?: CameraRegionPreset[];
          };
          nextCameras = Array.isArray(payload.cameras) ? payload.cameras : [];
          if (Array.isArray(payload.availableRegions)) {
            nextRegions = payload.availableRegions;
          }
        } else {
          failedCount += 1;
        }
      }

      setFlights(wantFlights ? nextFlights : []);
      setTrains(wantTrains ? nextTrains : []);
      setCameras(wantCameras ? nextCameras : []);
      if (nextRegions.length > 0) {
        setCameraRegions(nextRegions);
      }
      setLastUpdatedAt(Date.now());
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
  }, [centerLat, centerLng, radiusKm, mode]);

  useEffect(() => {
    if (!enabled) {
      abortRef.current?.abort();
      setIsLoading(false);
      return;
    }

    void fetchRadar();
    const timer = window.setInterval(() => {
      void fetchRadar();
    }, 15_000);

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
    cameraRegions,
    isLoading,
    error,
    lastUpdatedAt,
    refresh,
  };
}
