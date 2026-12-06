import { useCallback, useEffect, useRef, useState } from 'react';
import { useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import type {
  LatLngPoint,
  RouteAlternativeSummary,
  RouteOptions,
  RouteResultSummary,
  RouteStepSummary,
  TransitBadgeItem,
  TransitSegmentDetails,
  TransitStopPin,
} from '../types/location';
import {
  formatDurationMillis,
  formatTimeHm,
  formatTransitVehicleLabelFr,
  getContrastTextColor,
  normalizeHexColor,
  notifyGmpQuotaIfNeeded,
  parseLocalDateTimeInput,
} from '../utils/geo';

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

function toLatLngPoint(
  loc: google.maps.routes.DirectionalLocation | null | undefined
): LatLngPoint | null {
  if (!loc) return null;
  if (Number.isFinite(loc.lat) && Number.isFinite(loc.lng)) {
    return { lat: loc.lat, lng: loc.lng };
  }
  return null;
}

function extractTransitFare(route: google.maps.routes.Route): string | null {
  const localized = route.localizedValues?.transitFare?.trim();
  if (localized) return localized;
  const money = route.travelAdvisory?.transitFare;
  if (!money) return null;
  const units = Number(money.units ?? 0);
  const nanos = Number(money.nanos ?? 0) / 1e9;
  const amount = units + nanos;
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (money.currencyCode) {
    try {
      return new Intl.NumberFormat('fr-FR', {
        style: 'currency',
        currency: money.currencyCode,
      }).format(amount);
    } catch {
      return `${amount.toFixed(2)} ${money.currencyCode}`;
    }
  }
  return `${amount.toFixed(2)} €`;
}

function extractRouteStepsAndSchedule(
  route: google.maps.routes.Route,
  travelMode: google.maps.TravelModeString,
  requestedDateMs: number | null
): {
  steps: RouteStepSummary[];
  departureTimeText: string | null;
  arrivalTimeText: string | null;
  transitFareText: string | null;
  walkingSeconds: number;
  transitBadges: TransitBadgeItem[];
  transitStopPins: TransitStopPin[];
  description: string;
} {
  const steps: RouteStepSummary[] = [];
  const transitBadges: TransitBadgeItem[] = [];
  const transitStopPins: TransitStopPin[] = [];
  let walkingSeconds = 0;
  let pendingWalkSeconds = 0;

  const legs = route.legs ?? [];
  for (const leg of legs) {
    const legSteps = leg.steps ?? [];
    for (const s of legSteps) {
      const stepDurationSec = s.staticDurationMillis
        ? Math.round(s.staticDurationMillis / 1000)
        : 0;
      const startLoc = toLatLngPoint(s.startLocation);
      const endLoc = toLatLngPoint(s.endLocation);
      const stepMode = s.travelMode ?? travelMode;

      let transitDetails: TransitSegmentDetails | null = null;

      if (s.transitDetails) {
        const td = s.transitDetails;
        const line = td.transitLine;
        const lineBg = normalizeHexColor(line?.color, '#1d4ed8');
        const lineFg = normalizeHexColor(
          line?.textColor,
          getContrastTextColor(lineBg)
        );
        const lineShortName =
          line?.shortName?.trim() || line?.name?.trim() || 'Ligne';
        const lineName = line?.name?.trim() || lineShortName;
        const vehicleType = line?.vehicle?.vehicleType ?? 'TRANSIT';
        const vehicleName = formatTransitVehicleLabelFr(
          vehicleType,
          line?.vehicle?.name
        );

        const depMs = td.departureTime ? td.departureTime.getTime() : null;
        const arrMs = td.arrivalTime ? td.arrivalTime.getTime() : null;
        const headwayMinutes =
          td.headwayMillis && Number.isFinite(td.headwayMillis) && td.headwayMillis > 0
            ? Math.max(1, Math.round(td.headwayMillis / 60000))
            : null;

        transitDetails = {
          lineShortName,
          lineName,
          lineColor: lineBg,
          lineTextColor: lineFg,
          vehicleType,
          vehicleName,
          headsign: td.headsign?.trim() || null,
          departureStopName: td.departureStop?.name?.trim() || 'Arrêt de départ',
          departureStopLocation:
            toLatLngPoint(td.departureStop?.location) ?? startLoc,
          arrivalStopName: td.arrivalStop?.name?.trim() || 'Arrêt d’arrivée',
          arrivalStopLocation:
            toLatLngPoint(td.arrivalStop?.location) ?? endLoc,
          departureTimeMs: depMs,
          departureTimeText: formatTimeHm(depMs),
          arrivalTimeMs: arrMs,
          arrivalTimeText: formatTimeHm(arrMs),
          stopCount: td.stopCount ?? 0,
          headwayMinutes,
          agencyName: line?.agencies?.[0]?.name?.trim() ?? null,
        };

        if (pendingWalkSeconds >= 60) {
          transitBadges.push({
            kind: 'WALK',
            label: formatDurationMillis(pendingWalkSeconds * 1000),
          });
        }
        pendingWalkSeconds = 0;

        transitBadges.push({
          kind: 'TRANSIT',
          label: lineShortName,
          bgColor: lineBg,
          textColor: lineFg,
          vehicleType,
        });
      } else if (stepMode === 'WALKING') {
        walkingSeconds += stepDurationSec;
        pendingWalkSeconds += stepDurationSec;
      }

      const instruction =
        s.instructions?.trim() ||
        (transitDetails
          ? `${transitDetails.vehicleName} ${transitDetails.lineShortName}${
              transitDetails.headsign ? ` → ${transitDetails.headsign}` : ''
            }`
          : '');

      if (instruction || transitDetails) {
        steps.push({
          instruction,
          distanceMeters: s.distanceMeters ?? 0,
          durationSeconds: stepDurationSec,
          travelMode: stepMode,
          startLocation: startLoc,
          endLocation: endLoc,
          transitDetails,
        });
      }
    }
  }

  if (pendingWalkSeconds >= 60) {
    transitBadges.push({
      kind: 'WALK',
      label: formatDurationMillis(pendingWalkSeconds * 1000),
    });
  }

  // Compute exact trip departure & arrival times bridging leading/trailing walk segments
  const transitStepIndices: number[] = [];
  steps.forEach((step, idx) => {
    if (step.transitDetails) transitStepIndices.push(idx);
  });

  let departureTimeMs: number | null = null;
  let arrivalTimeMs: number | null = null;

  if (transitStepIndices.length > 0) {
    const firstIdx = transitStepIndices[0];
    const lastIdx = transitStepIndices[transitStepIndices.length - 1];
    const firstTd = steps[firstIdx].transitDetails!;
    const lastTd = steps[lastIdx].transitDetails!;

    if (firstTd.departureTimeMs !== null) {
      let preWalkSec = 0;
      for (let i = 0; i < firstIdx; i++) {
        preWalkSec += steps[i].durationSeconds;
      }
      departureTimeMs = firstTd.departureTimeMs - preWalkSec * 1000;
    }

    if (lastTd.arrivalTimeMs !== null) {
      let postWalkSec = 0;
      for (let i = lastIdx + 1; i < steps.length; i++) {
        postWalkSec += steps[i].durationSeconds;
      }
      arrivalTimeMs = lastTd.arrivalTimeMs + postWalkSec * 1000;
    }

    // Build transit stop pins (board, transfer, alight)
    transitStepIndices.forEach((stepIdx, pos) => {
      const td = steps[stepIdx].transitDetails!;
      if (td.departureStopLocation) {
        transitStopPins.push({
          id: `board-${stepIdx}-${td.departureStopName}`,
          name: td.departureStopName,
          location: td.departureStopLocation,
          kind: pos === 0 ? 'board' : 'transfer',
          lineShortName: td.lineShortName,
          lineColor: td.lineColor,
          lineTextColor: td.lineTextColor,
          headsign: td.headsign,
          timeText: td.departureTimeText,
          vehicleName: td.vehicleName,
        });
      }
      if (pos === transitStepIndices.length - 1 && td.arrivalStopLocation) {
        transitStopPins.push({
          id: `alight-${stepIdx}-${td.arrivalStopName}`,
          name: td.arrivalStopName,
          location: td.arrivalStopLocation,
          kind: 'alight',
          lineShortName: td.lineShortName,
          lineColor: td.lineColor,
          lineTextColor: td.lineTextColor,
          headsign: td.headsign,
          timeText: td.arrivalTimeText,
          vehicleName: td.vehicleName,
        });
      }
    });
  } else if (route.durationMillis) {
    const base = requestedDateMs ?? Date.now();
    departureTimeMs = base;
    arrivalTimeMs = base + route.durationMillis;
  }

  const transitLineLabels = transitBadges
    .filter((b) => b.kind === 'TRANSIT')
    .map((b) => b.label);

  const description =
    route.description?.trim() ||
    (transitLineLabels.length > 0
      ? transitLineLabels.join(' › ')
      : '');

  return {
    steps,
    departureTimeText: formatTimeHm(departureTimeMs),
    arrivalTimeText: formatTimeHm(arrivalTimeMs),
    transitFareText: extractTransitFare(route),
    walkingSeconds,
    transitBadges,
    transitStopPins,
    description,
  };
}

function buildRouteSummary(
  routes: google.maps.routes.Route[],
  selectedIndex: number,
  travelMode: google.maps.TravelModeString,
  requestedDateMs: number | null
): RouteResultSummary {
  const safeIdx =
    selectedIndex >= 0 && selectedIndex < routes.length ? selectedIndex : 0;

  const extractedList = routes.map((r) =>
    extractRouteStepsAndSchedule(r, travelMode, requestedDateMs)
  );

  const alternatives: RouteAlternativeSummary[] = routes.map((r, idx) => {
    const meta = extractedList[idx];
    return {
      index: idx,
      distanceMeters: r.distanceMeters ?? 0,
      durationMillis: r.durationMillis ?? 0,
      description: meta.description || `Itinéraire ${idx + 1}`,
      departureTimeText: meta.departureTimeText,
      arrivalTimeText: meta.arrivalTimeText,
      transitFareText: meta.transitFareText,
      walkingSeconds: meta.walkingSeconds,
      transitBadges: meta.transitBadges,
    };
  });

  const primaryRoute = routes[safeIdx];
  const primaryMeta = extractedList[safeIdx];

  return {
    distanceMeters: primaryRoute.distanceMeters ?? 0,
    durationMillis: primaryRoute.durationMillis ?? 0,
    selectedIndex: safeIdx,
    alternatives,
    pathPoints: extractPathPoints(primaryRoute),
    steps: primaryMeta.steps,
    departureTimeText: primaryMeta.departureTimeText,
    arrivalTimeText: primaryMeta.arrivalTimeText,
    transitFareText: primaryMeta.transitFareText,
    walkingSeconds: primaryMeta.walkingSeconds,
    transitBadges: primaryMeta.transitBadges,
    transitStopPins: primaryMeta.transitStopPins,
    warnings: primaryRoute.warnings ?? [],
  };
}

export function useRouteCalculator(
  origin: LatLngPoint | string | null,
  destination: LatLngPoint | string | null,
  travelMode: google.maps.TravelModeString,
  options: RouteOptions,
  selectedIndex: number,
  onSelectRouteIndex: (index: number) => void,
  enabled: boolean,
  isDark = false
) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const routesRef = useRef<google.maps.routes.Route[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const lastRequestedDateMsRef = useRef<number | null>(null);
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
  const allowedModesKey = [...options.transitAllowedModes].sort().join(',');

  const clearPolylines = useCallback(() => {
    polylinesRef.current.forEach((p) => {
      google.maps.event.clearInstanceListeners(p);
      p.setMap(null);
    });
    polylinesRef.current = [];
  }, []);

  const renderPolylines = useCallback(
    (
      routes: google.maps.routes.Route[],
      activeIdx: number,
      activeTravelMode: google.maps.TravelModeString,
      darkMode: boolean
    ) => {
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
            strokeColor: darkMode ? '#94a3b8' : '#64748b',
            strokeOpacity: darkMode ? 0.55 : 0.65,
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

      if (activeTravelMode === 'TRANSIT') {
        const segmentStyles: Array<{ isWalk: boolean }> = [];
        const primaryLines = routes[safeIdx].createPolylines({
          colorScheme: darkMode ? 'DARK' : 'LIGHT',
          polylineOptions: (_defaults, details) => {
            const isWalk = details.travelMode === 'WALKING';
            segmentStyles.push({ isWalk });

            if (isWalk) {
              return {
                strokeColor: darkMode ? '#93c5fd' : '#2563eb',
                strokeOpacity: 0,
                strokeWeight: 4,
                zIndex: 25,
                clickable: false,
                icons: [
                  {
                    icon: {
                      path: google.maps.SymbolPath.CIRCLE,
                      fillColor: darkMode ? '#93c5fd' : '#2563eb',
                      fillOpacity: 1,
                      strokeColor: darkMode ? '#0f172a' : '#ffffff',
                      strokeWeight: 1,
                      strokeOpacity: 0.9,
                      scale: 3.2,
                    },
                    offset: '0',
                    repeat: '11px',
                  },
                ],
              };
            }

            const lineColor = normalizeHexColor(
              details.transitDetails?.transitLine?.color,
              '#2563eb'
            );
            return {
              strokeColor: lineColor,
              strokeOpacity: 1,
              strokeWeight: 6,
              zIndex: 26,
              clickable: false,
            };
          },
        });

        primaryLines.forEach((polyline, idx) => {
          const isWalk = segmentStyles[idx]?.isWalk ?? false;
          if (!isWalk) {
            const path = polyline.getPath();
            const casing = new google.maps.Polyline({
              path,
              strokeColor: darkMode ? '#0f172a' : '#ffffff',
              strokeOpacity: 0.92,
              strokeWeight: 10,
              zIndex: 24,
              clickable: false,
              map,
            });
            created.push(casing);
          }
          polyline.setMap(map);
          created.push(polyline);
        });
      } else {
        // Draw selected driving / walking / cycling route with high-contrast outer casing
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
      }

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
        : travelMode === 'TRANSIT'
          ? `${options.transitScheduleMode}-${
              options.transitScheduleMode === 'now' ? 'now' : options.transitDateTime
            }-${options.transitPreferenceMode}-${allowedModesKey}`
          : 'std';

    const requestKey = `${originKey}->${destinationKey}:${travelMode}:${modifiersKey}:${retryCount}`;

    if (lastFetchedKeyRef.current === requestKey && routesRef.current.length > 0) {
      renderPolylines(routesRef.current, selectedIndex, travelMode, isDark);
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

      const parsedScheduleDate =
        travelMode === 'TRANSIT' && options.transitScheduleMode !== 'now'
          ? parseLocalDateTimeInput(options.transitDateTime)
          : null;

      lastRequestedDateMsRef.current = parsedScheduleDate
        ? parsedScheduleDate.getTime()
        : Date.now();

      const transitPref: google.maps.routes.TransitPreference = {};
      if (
        travelMode === 'TRANSIT' &&
        options.transitAllowedModes.length > 0 &&
        options.transitAllowedModes.length < 5
      ) {
        transitPref.allowedTransitModes = options.transitAllowedModes;
      }
      if (
        travelMode === 'TRANSIT' &&
        options.transitPreferenceMode !== 'DEFAULT'
      ) {
        transitPref.routingPreference = options.transitPreferenceMode;
      }

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: originRef.current as LatLngPoint | string,
        destination: destinationRef.current as LatLngPoint | string,
        travelMode,
        computeAlternativeRoutes: true,
        fields: [
          'path',
          'distanceMeters',
          'durationMillis',
          'viewport',
          'legs',
          'description',
          'localizedValues',
          'travelAdvisory',
          'warnings',
        ],
        ...(travelMode === 'DRIVING'
          ? {
              routingPreference:
                'TRAFFIC_AWARE' as google.maps.routes.RoutingPreferenceString,
              routeModifiers: {
                avoidTolls: options.avoidTolls,
                avoidHighways: options.avoidHighways,
              },
            }
          : {}),
        ...(travelMode === 'TRANSIT' &&
        options.transitScheduleMode === 'depart_at' &&
        parsedScheduleDate
          ? { departureTime: parsedScheduleDate }
          : {}),
        ...(travelMode === 'TRANSIT' &&
        options.transitScheduleMode === 'arrive_by' &&
        parsedScheduleDate
          ? { arrivalTime: parsedScheduleDate }
          : {}),
        ...(travelMode === 'TRANSIT' && Object.keys(transitPref).length > 0
          ? { transitPreference: transitPref }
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
          setError(
            travelMode === 'TRANSIT'
              ? 'Aucun trajet en transports en commun trouvé pour cet horaire.'
              : 'Aucun itinéraire trouvé pour ce trajet.'
          );
          return;
        }

        routesRef.current = routes;
        const safeIdx =
          selectedIndex >= 0 && selectedIndex < routes.length ? selectedIndex : 0;
        if (safeIdx !== selectedIndex) {
          onSelectRouteRef.current(safeIdx);
        }

        renderPolylines(routes, safeIdx, travelMode, isDark);
        const vp = routes[safeIdx].viewport;
        if (vp) {
          map.fitBounds(vp, {
            top: 56,
            right: 56,
            bottom: 56,
            left: 56,
          });
        }

        setSummary(
          buildRouteSummary(
            routes,
            safeIdx,
            travelMode,
            lastRequestedDateMsRef.current
          )
        );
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
          travelMode === 'TRANSIT'
            ? 'Impossible de calculer un itinéraire en transports pour ces points ou cet horaire.'
            : 'Impossible de calculer l’itinéraire. Vérifiez les points sélectionnés.'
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
    options.transitScheduleMode,
    options.transitDateTime,
    options.transitPreferenceMode,
    allowedModesKey,
    retryCount,
    clearPolylines,
    renderPolylines,
    selectedIndex,
    isDark,
  ]);

  // Switch instantly between already-fetched alternative routes or dark/light style
  useEffect(() => {
    if (!enabled || routesRef.current.length === 0 || !map) return;
    const routes = routesRef.current;
    const safeIdx =
      selectedIndex >= 0 && selectedIndex < routes.length ? selectedIndex : 0;
    renderPolylines(routes, safeIdx, travelMode, isDark);
    setSummary(
      buildRouteSummary(
        routes,
        safeIdx,
        travelMode,
        lastRequestedDateMsRef.current
      )
    );
  }, [enabled, map, renderPolylines, selectedIndex, travelMode, isDark]);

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
