import { useCallback, useEffect, useRef, useState } from 'react';
import { useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import type {
  LatLngPoint,
  RouteAlternativeSummary,
  RouteOptions,
  RouteResultSummary,
  RouteStepSummary,
} from '../types/location';
import { notifyGmpQuotaIfNeeded } from '../utils/geo';

function serializePoint(point: LatLngPoint | string | null): string {
  if (!point) return '';
  if (typeof point === 'string') return point.trim();
  return `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
}

type ComputeRoutesPromise = ReturnType<
  typeof google.maps.routes.Route.computeRoutes
>;

function extractPathPoints(route: google.maps.routes.Route): LatLngPoint[] {
  const raw = route.path ?? [];
  if (raw.length === 0) return [];
  const step = raw.length > 220 ? Math.ceil(raw.length / 220) : 1;
  const pts: LatLngPoint[] = [];
  for (let i = 0; i < raw.length; i += step) {
    const p = raw[i];
    const lat = typeof p.lat === 'number' ? p.lat : Number(p.lat);
    const lng = typeof p.lng === 'number' ? p.lng : Number(p.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      pts.push({ lat, lng });
    }
  }
  const last = raw[raw.length - 1];
  const lastLat = typeof last.lat === 'number' ? last.lat : Number(last.lat);
  const lastLng = typeof last.lng === 'number' ? last.lng : Number(last.lng);
  if (
    Number.isFinite(lastLat) &&
    Number.isFinite(lastLng) &&
    (pts.length === 0 ||
      pts[pts.length - 1].lat !== lastLat ||
      pts[pts.length - 1].lng !== lastLng)
  ) {
    pts.push({ lat: lastLat, lng: lastLng });
  }
  return pts;
}

function buildRouteSummary(
  routes: google.maps.routes.Route[],
  selectedIndex: number
): RouteResultSummary {
  const safeIdx =
    selectedIndex >= 0 && selectedIndex < routes.length ? selectedIndex : 0;
  const primaryRoute = routes[safeIdx];

  const alternatives: RouteAlternativeSummary[] = routes.map((r, idx) => ({
    index: idx,
    distanceMeters: r.distanceMeters ?? 0,
    durationMillis: r.durationMillis ?? 0,
    description: r.description?.trim() || `Itinéraire ${idx + 1}`,
  }));

  const steps: RouteStepSummary[] = [];
  const legs = primaryRoute.legs ?? [];
  for (const leg of legs) {
    const legSteps = leg.steps ?? [];
    for (const s of legSteps) {
      const instruction = s.instructions?.trim();
      if (instruction) {
        const startLoc =
          s.startLocation &&
          Number.isFinite(s.startLocation.lat) &&
          Number.isFinite(s.startLocation.lng)
            ? { lat: s.startLocation.lat, lng: s.startLocation.lng }
            : null;
        steps.push({
          instruction,
          distanceMeters: s.distanceMeters ?? 0,
          durationSeconds: s.staticDurationMillis
            ? Math.round(s.staticDurationMillis / 1000)
            : 0,
          startLocation: startLoc,
        });
      }
    }
  }

  return {
    distanceMeters: primaryRoute.distanceMeters ?? 0,
    durationMillis: primaryRoute.durationMillis ?? 0,
    selectedIndex: safeIdx,
    alternatives,
    pathPoints: extractPathPoints(primaryRoute),
    steps,
  };
}

export function useRouteCalculator(
  origin: LatLngPoint | string | null,
  destination: LatLngPoint | string | null,
  travelMode: google.maps.TravelModeString,
  options: RouteOptions,
  selectedIndex: number,
  onSelectRouteIndex: (index: number) => void,
  enabled: boolean
) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const routesRef = useRef<google.maps.routes.Route[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ComputeRoutesPromise;
  } | null>(null);

  const originRef = useRef(origin);
  const destinationRef = useRef(destination);
  originRef.current = origin;
  destinationRef.current = destination;

  const onSelectRouteRef = useRef(onSelectRouteIndex);
  onSelectRouteRef.current = onSelectRouteIndex;

  const [summary, setSummary] = useState<RouteResultSummary | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const originKey = serializePoint(origin);
  const destinationKey = serializePoint(destination);

  const clearPolylines = useCallback(() => {
    polylinesRef.current.forEach((p) => {
      google.maps.event.clearInstanceListeners(p);
      p.setMap(null);
    });
    polylinesRef.current = [];
  }, []);

  const renderPolylines = useCallback(
    (routes: google.maps.routes.Route[], activeIdx: number) => {
      if (!map || routes.length === 0) return;
      clearPolylines();
      const safeIdx =
        activeIdx >= 0 && activeIdx < routes.length ? activeIdx : 0;

      const created: google.maps.Polyline[] = [];

      // Draw alternative routes underneath first
      routes.forEach((route, idx) => {
        if (idx === safeIdx) return;
        const altLines = route.createPolylines();
        altLines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor: '#64748b',
            strokeOpacity: 0.65,
            strokeWeight: 5,
            zIndex: 10 + idx,
            clickable: true,
          });
          polyline.addListener('click', () => {
            onSelectRouteRef.current(idx);
          });
          polyline.setMap(map);
          created.push(polyline);
        });
      });

      // Draw selected route with high-contrast outer casing + core line
      const primaryLines = routes[safeIdx].createPolylines();
      primaryLines.forEach((polyline) => {
        const path = polyline.getPath();
        const casing = new google.maps.Polyline({
          path,
          strokeColor: '#1e3a8a',
          strokeOpacity: 0.9,
          strokeWeight: 9,
          zIndex: 24,
          clickable: false,
          map,
        });
        created.push(casing);

        polyline.setOptions({
          strokeColor: '#2563eb',
          strokeOpacity: 1,
          strokeWeight: 5,
          zIndex: 25,
          clickable: false,
        });
        polyline.setMap(map);
        created.push(polyline);
      });

      polylinesRef.current = created;
    },
    [clearPolylines, map]
  );

  // Compute routes when origin, destination, travelMode, or modifiers change
  useEffect(() => {
    if (!enabled || !originKey || !destinationKey) {
      clearPolylines();
      routesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      setSummary(null);
      setError(null);
      setIsLoading(false);
      return;
    }

    if (!routesLib || !map) {
      return;
    }

    const modifiersKey =
      travelMode === 'DRIVING'
        ? `${options.avoidTolls ? 'nt' : 't'}-${options.avoidHighways ? 'nh' : 'h'}`
        : 'std';
    const requestKey = `${originKey}->${destinationKey}:${travelMode}:${modifiersKey}:${retryCount}`;

    if (lastFetchedKeyRef.current === requestKey && routesRef.current.length > 0) {
      renderPolylines(routesRef.current, selectedIndex);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    let activePromise: ComputeRoutesPromise;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      clearPolylines();
      routesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: originRef.current as LatLngPoint | string,
        destination: destinationRef.current as LatLngPoint | string,
        travelMode,
        computeAlternativeRoutes: travelMode !== 'TRANSIT',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs', 'description'],
        ...(travelMode === 'DRIVING'
          ? {
              routingPreference: 'TRAFFIC_AWARE' as google.maps.routes.RoutingPreferenceString,
              routeModifiers: {
                avoidTolls: options.avoidTolls,
                avoidHighways: options.avoidHighways,
              },
            }
          : {}),
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    setError(null);
    setIsLoading(true);

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        setIsLoading(false);

        if (!routes || routes.length === 0) {
          routesRef.current = [];
          setSummary(null);
          setError('Aucun itinéraire trouvé pour ce trajet.');
          return;
        }

        routesRef.current = routes;
        const safeIdx =
          selectedIndex >= 0 && selectedIndex < routes.length ? selectedIndex : 0;
        if (safeIdx !== selectedIndex) {
          onSelectRouteRef.current(safeIdx);
        }

        renderPolylines(routes, safeIdx);
        const vp = routes[safeIdx].viewport;
        if (vp) {
          map.fitBounds(vp, {
            top: 56,
            right: 56,
            bottom: 56,
            left: 56,
          });
        }

        setSummary(buildRouteSummary(routes, safeIdx));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        routesRef.current = [];
        setIsLoading(false);
        setSummary(null);
        notifyGmpQuotaIfNeeded(err);
        setError(
          'Impossible de calculer l’itinéraire. Vérifiez les points sélectionnés.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [
    enabled,
    routesLib,
    map,
    originKey,
    destinationKey,
    travelMode,
    options.avoidTolls,
    options.avoidHighways,
    retryCount,
    clearPolylines,
    renderPolylines,
    selectedIndex,
  ]);

  // Switch instantly between already-fetched alternative routes
  useEffect(() => {
    if (!enabled || routesRef.current.length === 0 || !map) return;
    const routes = routesRef.current;
    const safeIdx =
      selectedIndex >= 0 && selectedIndex < routes.length ? selectedIndex : 0;
    renderPolylines(routes, safeIdx);
    setSummary(buildRouteSummary(routes, safeIdx));
  }, [enabled, map, renderPolylines, selectedIndex]);

  useEffect(() => {
    return () => {
      clearPolylines();
    };
  }, [clearPolylines]);

  const retry = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setRetryCount((c) => c + 1);
  }, []);

  const recenter = useCallback(() => {
    const routes = routesRef.current;
    if (!map || routes.length === 0) return;
    const safeIdx =
      selectedIndex >= 0 && selectedIndex < routes.length ? selectedIndex : 0;
    const vp = routes[safeIdx].viewport;
    if (vp) {
      map.fitBounds(vp, {
        top: 56,
        right: 56,
        bottom: 56,
        left: 56,
      });
    }
  }, [map, selectedIndex]);

  return {
    summary,
    isLoading,
    error,
    retry,
    recenter,
  };
}
