import React, { useEffect, useMemo, useRef } from 'react';
import {
  AdvancedMarker,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { buildFlightProjectedPath, projectLatLng } from '../hooks/useLiveRadar';
import type {
  FlightRadarItem,
  FlightRouteDetails,
  LatLngPoint,
  TrainRadarItem,
} from '../types/location';

interface RadarTrajectoryOverlayProps {
  enabled: boolean;
  flights: FlightRadarItem[];
  trains: TrainRadarItem[];
  flightTrails: Record<string, LatLngPoint[]>;
  selectedVehicleKey: string | null;
  selectedFlightDetails?: FlightRouteDetails | null;
  isDark: boolean;
}

function formatAirportTimeFr(ms: number | null | undefined): string | null {
  if (!ms) return null;
  return new Date(ms).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function RadarTrajectoryOverlay({
  enabled,
  flights,
  trains,
  flightTrails,
  selectedVehicleKey,
  selectedFlightDetails,
  isDark,
}: RadarTrajectoryOverlayProps) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  const selectedFlight = useMemo(() => {
    if (!enabled || !selectedVehicleKey?.startsWith('flight:')) return null;
    const id = selectedVehicleKey.slice('flight:'.length);
    return flights.find((f) => f.id === id) ?? null;
  }, [enabled, flights, selectedVehicleKey]);

  const selectedTrain = useMemo(() => {
    if (!enabled || !selectedVehicleKey?.startsWith('train:')) return null;
    const id = selectedVehicleKey.slice('train:'.length);
    return trains.find((t) => t.id === id) ?? null;
  }, [enabled, trains, selectedVehicleKey]);

  const hasVerifiedFlightRoute = Boolean(
    selectedFlight &&
      selectedFlightDetails &&
      selectedFlightDetails.id === selectedFlight.id &&
      selectedFlightDetails.routeMatchesTrack &&
      selectedFlightDetails.origin &&
      selectedFlightDetails.destination
  );

  useEffect(() => {
    const clearLines = () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };

    if (!map || !mapsLib || !enabled) {
      clearLines();
      return;
    }

    clearLines();
    const created: google.maps.Polyline[] = [];

    // 1. Subtle live trajectory vectors for moving flights across the entire map
    const maxAmbientFlights = 70;
    for (let i = 0; i < Math.min(flights.length, maxAmbientFlights); i += 1) {
      const f = flights[i];
      if (selectedFlight && f.id === selectedFlight.id) continue;
      if (f.onGround || f.heading === null || !f.speedKmh || f.speedKmh < 40) {
        continue;
      }
      const trail = flightTrails[f.id];
      const backTail =
        trail && trail.length >= 2
          ? trail.slice(-8)
          : [
              projectLatLng(
                f.lat,
                f.lng,
                (f.heading + 180) % 360,
                (f.speedKmh / 3.6) * 35
              ),
              { lat: f.lat, lng: f.lng },
            ];
      const ahead = projectLatLng(
        f.lat,
        f.lng,
        f.heading,
        (f.speedKmh / 3.6) * 45
      );

      const trailLine = new google.maps.Polyline({
        path: [...backTail, { lat: f.lat, lng: f.lng }],
        strokeColor: isDark ? '#38bdf8' : '#2563eb',
        strokeOpacity: isDark ? 0.42 : 0.32,
        strokeWeight: 1.75,
        clickable: false,
        zIndex: 14,
        map,
      });
      created.push(trailLine);

      const leadLine = new google.maps.Polyline({
        path: [{ lat: f.lat, lng: f.lng }, ahead],
        strokeOpacity: 0,
        icons: [
          {
            icon: {
              path: 'M 0,-1 0,1',
              strokeOpacity: isDark ? 0.55 : 0.42,
              strokeColor: isDark ? '#7dd3fc' : '#3b82f6',
              strokeWeight: 1.5,
              scale: 2,
            },
            offset: '0',
            repeat: '10px',
          },
        ],
        clickable: false,
        zIndex: 14,
        map,
      });
      created.push(leadLine);
    }

    // 2. Subtle live active-segment rail lines for visible moving trains
    const maxAmbientTrains = 60;
    for (let i = 0; i < Math.min(trains.length, maxAmbientTrains); i += 1) {
      const t = trains[i];
      if (selectedTrain && t.id === selectedTrain.id) continue;
      if (
        t.segmentStartLat == null ||
        t.segmentStartLng == null ||
        t.segmentEndLat == null ||
        t.segmentEndLng == null
      ) {
        continue;
      }
      const segLine = new google.maps.Polyline({
        path: [
          { lat: t.segmentStartLat, lng: t.segmentStartLng },
          { lat: t.segmentEndLat, lng: t.segmentEndLng },
        ],
        strokeColor: isDark ? '#34d399' : '#059669',
        strokeOpacity: isDark ? 0.35 : 0.28,
        strokeWeight: 2,
        clickable: false,
        zIndex: 13,
        map,
      });
      created.push(segLine);
    }

    // 3. Highlighted full corridor or live trajectory for selected/followed flight
    if (selectedFlight) {
      if (
        hasVerifiedFlightRoute &&
        selectedFlightDetails?.origin &&
        selectedFlightDetails?.destination
      ) {
        const originPt = {
          lat: selectedFlightDetails.origin.lat,
          lng: selectedFlightDetails.origin.lng,
        };
        const destPt = {
          lat: selectedFlightDetails.destination.lat,
          lng: selectedFlightDetails.destination.lng,
        };
        const planePt = { lat: selectedFlight.lat, lng: selectedFlight.lng };

        const flownCorridorLine = new google.maps.Polyline({
          path: [originPt, planePt],
          geodesic: true,
          strokeColor: isDark ? '#38bdf8' : '#1d4ed8',
          strokeOpacity: 0.9,
          strokeWeight: 3,
          clickable: false,
          zIndex: 42,
          map,
        });
        created.push(flownCorridorLine);

        const remainingCorridorLine = new google.maps.Polyline({
          path: [planePt, destPt],
          geodesic: true,
          strokeOpacity: 0,
          icons: [
            {
              icon: {
                path: 'M 0,-1 0,1',
                strokeOpacity: 0.85,
                strokeColor: isDark ? '#7dd3fc' : '#0284c7',
                strokeWeight: 2.5,
                scale: 2.4,
              },
              offset: '0',
              repeat: '13px',
            },
          ],
          clickable: false,
          zIndex: 41,
          map,
        });
        created.push(remainingCorridorLine);
      } else {
        const trail = flightTrails[selectedFlight.id] ?? [];
        const flownPath = [
          ...trail,
          { lat: selectedFlight.lat, lng: selectedFlight.lng },
        ];
        if (flownPath.length >= 2) {
          const flownLine = new google.maps.Polyline({
            path: flownPath,
            strokeColor: isDark ? '#38bdf8' : '#1d4ed8',
            strokeOpacity: 0.95,
            strokeWeight: 3.5,
            clickable: false,
            zIndex: 42,
            map,
          });
          created.push(flownLine);
        }

        const projected = buildFlightProjectedPath(selectedFlight, 8);
        if (projected.length >= 2) {
          const projLine = new google.maps.Polyline({
            path: projected,
            strokeOpacity: 0,
            icons: [
              {
                icon: {
                  path: 'M 0,-1 0,1',
                  strokeOpacity: 0.9,
                  strokeColor: isDark ? '#7dd3fc' : '#0284c7',
                  strokeWeight: 3,
                  scale: 2.5,
                },
                offset: '0',
                repeat: '14px',
              },
            ],
            clickable: false,
            zIndex: 41,
            map,
          });
          created.push(projLine);
        }
      }
    }

    // 4. Highlighted full rail route for selected/followed train
    if (selectedTrain) {
      const pts = selectedTrain.routePoints ?? [];
      if (pts.length >= 2) {
        const routeLine = new google.maps.Polyline({
          path: pts.map((p) => ({ lat: p.lat, lng: p.lng })),
          strokeColor: isDark ? '#10b981' : '#047857',
          strokeOpacity: 0.9,
          strokeWeight: 4,
          clickable: false,
          zIndex: 42,
          map,
        });
        created.push(routeLine);
      } else if (
        selectedTrain.segmentStartLat != null &&
        selectedTrain.segmentStartLng != null &&
        selectedTrain.segmentEndLat != null &&
        selectedTrain.segmentEndLng != null
      ) {
        const segLine = new google.maps.Polyline({
          path: [
            {
              lat: selectedTrain.segmentStartLat,
              lng: selectedTrain.segmentStartLng,
            },
            {
              lat: selectedTrain.segmentEndLat,
              lng: selectedTrain.segmentEndLng,
            },
          ],
          strokeColor: isDark ? '#10b981' : '#047857',
          strokeOpacity: 0.9,
          strokeWeight: 4,
          clickable: false,
          zIndex: 42,
          map,
        });
        created.push(segLine);
      }
    }

    polylinesRef.current = created;

    return clearLines;
  }, [
    enabled,
    flightTrails,
    flights,
    hasVerifiedFlightRoute,
    isDark,
    map,
    mapsLib,
    selectedFlight,
    selectedFlightDetails,
    selectedTrain,
    trains,
  ]);

  if (!enabled) {
    return null;
  }

  const depTime = formatAirportTimeFr(
    selectedFlightDetails?.estimatedDepartureMs
  );
  const arrTime = formatAirportTimeFr(
    selectedFlightDetails?.estimatedArrivalMs
  );

  return (
    <>
      {hasVerifiedFlightRoute &&
        selectedFlightDetails?.origin &&
        selectedFlightDetails?.destination && (
          <>
            <AdvancedMarker
              position={{
                lat: selectedFlightDetails.origin.lat,
                lng: selectedFlightDetails.origin.lng,
              }}
              title={`Départ : ${selectedFlightDetails.origin.name}`}
              zIndex={46}
            >
              <div className="rounded-md border border-blue-700 bg-white px-2 py-1 shadow-md dark:border-sky-400 dark:bg-slate-900">
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-blue-700 tabular-nums dark:text-sky-300">
                  <span>
                    DÉP ·{' '}
                    {selectedFlightDetails.origin.iataCode ||
                      selectedFlightDetails.origin.icaoCode}
                  </span>
                  {depTime && <span>· {depTime}</span>}
                </div>
                {selectedFlightDetails.origin.municipality && (
                  <div className="max-w-[130px] truncate text-[10px] font-medium text-slate-700 dark:text-slate-200">
                    {selectedFlightDetails.origin.municipality}
                  </div>
                )}
              </div>
            </AdvancedMarker>

            <AdvancedMarker
              position={{
                lat: selectedFlightDetails.destination.lat,
                lng: selectedFlightDetails.destination.lng,
              }}
              title={`Arrivée : ${selectedFlightDetails.destination.name}`}
              zIndex={46}
            >
              <div className="rounded-md border border-rose-700 bg-white px-2 py-1 shadow-md dark:border-rose-400 dark:bg-slate-900">
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-rose-700 tabular-nums dark:text-rose-300">
                  <span>
                    ARR ·{' '}
                    {selectedFlightDetails.destination.iataCode ||
                      selectedFlightDetails.destination.icaoCode}
                  </span>
                  {arrTime && <span>· {arrTime}</span>}
                </div>
                {selectedFlightDetails.destination.municipality && (
                  <div className="max-w-[130px] truncate text-[10px] font-medium text-slate-700 dark:text-slate-200">
                    {selectedFlightDetails.destination.municipality}
                  </div>
                )}
              </div>
            </AdvancedMarker>
          </>
        )}

      {selectedTrain?.routePoints?.map((stop, idx) => (
        <AdvancedMarker
          key={`${selectedTrain.id}-stop-${idx}-${stop.name}`}
          position={{ lat: stop.lat, lng: stop.lng }}
          title={stop.name}
          zIndex={43}
        >
          <div className="flex items-center gap-1 rounded-md border border-emerald-700 bg-white px-1.5 py-0.5 shadow-sm dark:border-emerald-400 dark:bg-slate-900">
            <span className="h-2 w-2 rounded-sm bg-emerald-600 dark:bg-emerald-400" />
            <span className="max-w-[110px] truncate text-[10px] font-semibold text-slate-800 dark:text-slate-100">
              {stop.name}
            </span>
          </div>
        </AdvancedMarker>
      ))}
    </>
  );
}
