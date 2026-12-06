import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import type {
  LatLngPoint,
  ModeComparisonStatus,
  RouteModeComparisonState,
  RouteModeMetric,
  RouteOptions,
  RouteResultSummary,
} from '../types/location';
import { notifyGmpQuotaIfNeeded, parseLocalDateTimeInput } from '../utils/geo';

interface CachedModeMetric {
  status: 'ready' | 'unavailable';
  durationMillis: number | null;
  distanceMeters: number | null;
}

type ComputeRoutesPromise = ReturnType<
  typeof google.maps.routes.Route.computeRoutes
>;

const MAX_CACHE_ENTRIES = 80;
const comparisonCache = new globalThis.Map<string, CachedModeMetric>();
const inFlightRequests = new globalThis.Map<string, ComputeRoutesPromise>();

function serializePoint(point: LatLngPoint | string | null): string {
  if (!point) return '';
  if (typeof point === 'string') return point.trim();
  return `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
}

function setCachedMetric(key: string, value: CachedModeMetric): void {
  if (comparisonCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = comparisonCache.keys().next().value;
    if (oldestKey) {
      comparisonCache.delete(oldestKey);
    }
  }
  comparisonCache.set(key, value);
}

function toMetric(
  mode: 'DRIVING' | 'TRANSIT',
  status: ModeComparisonStatus,
  durationMillis: number | null,
  distanceMeters: number | null
): RouteModeMetric {
  const durationMinutes =
    durationMillis !== null && Number.isFinite(durationMillis) && durationMillis > 0
      ? Math.max(1, Math.round(durationMillis / 60000))
      : null;

  return {
    mode,
    label: mode === 'DRIVING' ? 'Voiture' : 'Transports',
    status,
    durationMillis,
    durationMinutes,
    distanceMeters,
  };
}

function buildRequestForMode(
  mode: 'DRIVING' | 'TRANSIT',
  origin: LatLngPoint | string,
  destination: LatLngPoint | string,
  options: RouteOptions
): google.maps.routes.ComputeRoutesRequest {
  if (mode === 'DRIVING') {
    return {
      origin,
      destination,
      travelMode: 'DRIVING',
      computeAlternativeRoutes: false,
      fields: ['durationMillis', 'distanceMeters'],
      routingPreference:
        'TRAFFIC_AWARE' as google.maps.routes.RoutingPreferenceString,
      routeModifiers: {
        avoidTolls: options.avoidTolls,
        avoidHighways: options.avoidHighways,
      },
    };
  }

  const parsedScheduleDate =
    options.transitScheduleMode !== 'now'
      ? parseLocalDateTimeInput(options.transitDateTime)
      : null;

  const transitPref: google.maps.routes.TransitPreference = {};
  if (
    options.transitAllowedModes.length > 0 &&
    options.transitAllowedModes.length < 5
  ) {
    transitPref.allowedTransitModes = options.transitAllowedModes;
  }
  if (options.transitPreferenceMode !== 'DEFAULT') {
    transitPref.routingPreference = options.transitPreferenceMode;
  }

  return {
    origin,
    destination,
    travelMode: 'TRANSIT',
    computeAlternativeRoutes: false,
    fields: ['durationMillis', 'distanceMeters'],
    ...(options.transitScheduleMode === 'depart_at' && parsedScheduleDate
      ? { departureTime: parsedScheduleDate }
      : {}),
    ...(options.transitScheduleMode === 'arrive_by' && parsedScheduleDate
      ? { arrivalTime: parsedScheduleDate }
      : {}),
    ...(Object.keys(transitPref).length > 0
      ? { transitPreference: transitPref }
      : {}),
  };
}

export function useRouteModeComparison(
  origin: LatLngPoint | string | null,
  destination: LatLngPoint | string | null,
  travelMode: google.maps.TravelModeString,
  options: RouteOptions,
  activeSummary: RouteResultSummary | null,
  activeLoading: boolean,
  activeError: string | null,
  activeHandledExternally: boolean,
  enabled: boolean
): RouteModeComparisonState {
  const routesLib = useMapsLibrary('routes');

  const originRef = useRef(origin);
  const destinationRef = useRef(destination);
  const optionsRef = useRef(options);
  originRef.current = origin;
  destinationRef.current = destination;
  optionsRef.current = options;

  const [cacheVersion, setCacheVersion] = useState(0);
  const [retryTick, setRetryTick] = useState(0);

  const originKey = serializePoint(origin);
  const destinationKey = serializePoint(destination);
  const allowedModesKey = [...options.transitAllowedModes].sort().join(',');

  const drivingModifiersKey = `${options.avoidTolls ? 'nt' : 't'}-${
    options.avoidHighways ? 'nh' : 'h'
  }`;
  const transitModifiersKey = `${options.transitScheduleMode}-${
    options.transitScheduleMode === 'now' ? 'now' : options.transitDateTime
  }-${options.transitPreferenceMode}-${allowedModesKey}`;

  const drivingKey =
    originKey && destinationKey
      ? `${originKey}->${destinationKey}:DRIVING:${drivingModifiersKey}`
      : '';
  const transitKey =
    originKey && destinationKey
      ? `${originKey}->${destinationKey}:TRANSIT:${transitModifiersKey}`
      : '';

  const activeDurationMillis = activeSummary?.durationMillis ?? null;
  const activeDistanceMeters = activeSummary?.distanceMeters ?? null;
  const activeHasError = Boolean(activeError);

  // Sync active RouteCalculator result into cache without issuing extra API requests
  useEffect(() => {
    if (!enabled || !originKey || !destinationKey || activeLoading) return;

    if (travelMode === 'DRIVING' && drivingKey) {
      if (activeDurationMillis !== null && activeDurationMillis > 0) {
        const existing = comparisonCache.get(drivingKey);
        if (
          existing?.status !== 'ready' ||
          existing.durationMillis !== activeDurationMillis ||
          existing.distanceMeters !== activeDistanceMeters
        ) {
          setCachedMetric(drivingKey, {
            status: 'ready',
            durationMillis: activeDurationMillis,
            distanceMeters: activeDistanceMeters,
          });
          setCacheVersion((v) => v + 1);
        }
      } else if (activeHasError) {
        const existing = comparisonCache.get(drivingKey);
        if (existing?.status !== 'unavailable') {
          setCachedMetric(drivingKey, {
            status: 'unavailable',
            durationMillis: null,
            distanceMeters: null,
          });
          setCacheVersion((v) => v + 1);
        }
      }
    }

    if (travelMode === 'TRANSIT' && transitKey) {
      if (activeDurationMillis !== null && activeDurationMillis > 0) {
        const existing = comparisonCache.get(transitKey);
        if (
          existing?.status !== 'ready' ||
          existing.durationMillis !== activeDurationMillis ||
          existing.distanceMeters !== activeDistanceMeters
        ) {
          setCachedMetric(transitKey, {
            status: 'ready',
            durationMillis: activeDurationMillis,
            distanceMeters: activeDistanceMeters,
          });
          setCacheVersion((v) => v + 1);
        }
      } else if (activeHasError) {
        const existing = comparisonCache.get(transitKey);
        if (existing?.status !== 'unavailable') {
          setCachedMetric(transitKey, {
            status: 'unavailable',
            durationMillis: null,
            distanceMeters: null,
          });
          setCacheVersion((v) => v + 1);
        }
      }
    }
  }, [
    enabled,
    originKey,
    destinationKey,
    travelMode,
    drivingKey,
    transitKey,
    activeLoading,
    activeDurationMillis,
    activeDistanceMeters,
    activeHasError,
  ]);

  // Fetch missing comparison mode(s) with deduplication and latched error states
  useEffect(() => {
    if (!enabled || !routesLib || !drivingKey || !transitKey) {
      return;
    }

    let cancelled = false;
    const modesToEnsure: Array<{ mode: 'DRIVING' | 'TRANSIT'; key: string }> =
      [];

    const drivingHandledByPrimary =
      activeHandledExternally && travelMode === 'DRIVING';
    const transitHandledByPrimary =
      activeHandledExternally && travelMode === 'TRANSIT';

    if (!drivingHandledByPrimary && !comparisonCache.has(drivingKey)) {
      modesToEnsure.push({ mode: 'DRIVING', key: drivingKey });
    }
    if (!transitHandledByPrimary && !comparisonCache.has(transitKey)) {
      modesToEnsure.push({ mode: 'TRANSIT', key: transitKey });
    }

    if (modesToEnsure.length === 0) {
      return;
    }

    const currentOrigin = originRef.current;
    const currentDestination = destinationRef.current;
    const currentOptions = optionsRef.current;
    if (!currentOrigin || !currentDestination) return;

    modesToEnsure.forEach(({ mode, key }) => {
      let activePromise = inFlightRequests.get(key);
      if (!activePromise) {
        const req = buildRequestForMode(
          mode,
          currentOrigin,
          currentDestination,
          currentOptions
        );
        activePromise = routesLib.Route.computeRoutes(req);
        inFlightRequests.set(key, activePromise);
      }

      activePromise
        .then(({ routes }) => {
          if (inFlightRequests.get(key) === activePromise) {
            inFlightRequests.delete(key);
          }
          const primary = routes?.[0];
          const durationMillis = primary?.durationMillis ?? null;
          if (durationMillis !== null && durationMillis > 0) {
            setCachedMetric(key, {
              status: 'ready',
              durationMillis,
              distanceMeters: primary?.distanceMeters ?? null,
            });
          } else {
            setCachedMetric(key, {
              status: 'unavailable',
              durationMillis: null,
              distanceMeters: null,
            });
          }
          if (!cancelled) {
            setCacheVersion((v) => v + 1);
          }
        })
        .catch((err: unknown) => {
          if (inFlightRequests.get(key) === activePromise) {
            inFlightRequests.delete(key);
          }
          notifyGmpQuotaIfNeeded(err);
          setCachedMetric(key, {
            status: 'unavailable',
            durationMillis: null,
            distanceMeters: null,
          });
          if (!cancelled) {
            setCacheVersion((v) => v + 1);
          }
        });
    });

    return () => {
      cancelled = true;
    };
  }, [
    enabled,
    routesLib,
    drivingKey,
    transitKey,
    travelMode,
    activeHandledExternally,
    retryTick,
  ]);

  const onRetryComparison = useCallback(() => {
    if (drivingKey && comparisonCache.get(drivingKey)?.status === 'unavailable') {
      comparisonCache.delete(drivingKey);
    }
    if (transitKey && comparisonCache.get(transitKey)?.status === 'unavailable') {
      comparisonCache.delete(transitKey);
    }
    setRetryTick((t) => t + 1);
    setCacheVersion((v) => v + 1);
  }, [drivingKey, transitKey]);

  return useMemo(() => {
    // cacheVersion triggers memo refresh when async cache entries resolve
    void cacheVersion;

    if (!enabled || !drivingKey || !transitKey) {
      return {
        driving: toMetric('DRIVING', 'idle', null, null),
        transit: toMetric('TRANSIT', 'idle', null, null),
        isAnyLoading: false,
        onRetryComparison,
      };
    }

    const resolveMode = (
      mode: 'DRIVING' | 'TRANSIT',
      key: string
    ): RouteModeMetric => {
      if (travelMode === mode) {
        if (activeLoading) {
          return toMetric(mode, 'loading', null, null);
        }
        if (activeDurationMillis !== null && activeDurationMillis > 0) {
          return toMetric(
            mode,
            'ready',
            activeDurationMillis,
            activeDistanceMeters
          );
        }
      }

      const cached = comparisonCache.get(key);
      if (cached) {
        return toMetric(
          mode,
          cached.status,
          cached.durationMillis,
          cached.distanceMeters
        );
      }

      return toMetric(mode, 'loading', null, null);
    };

    const driving = resolveMode('DRIVING', drivingKey);
    const transit = resolveMode('TRANSIT', transitKey);

    return {
      driving,
      transit,
      isAnyLoading:
        driving.status === 'loading' || transit.status === 'loading',
      onRetryComparison,
    };
  }, [
    enabled,
    drivingKey,
    transitKey,
    travelMode,
    activeLoading,
    activeDurationMillis,
    activeDistanceMeters,
    cacheVersion,
    onRetryComparison,
  ]);
}
