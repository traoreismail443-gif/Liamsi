import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AltitudeMode,
  Map3D,
  MapMode,
  Marker3D,
  Pin,
  type Map3DRef,
} from '@vis.gl/react-google-maps';
import { Polyline3D } from '@vis.gl/react-google-maps/3d';
import {
  Compass,
  Layers,
  LocateFixed,
  Map as MapIcon,
  Moon,
  Pause,
  Plane,
  Radar,
  RotateCw,
  Sun,
  TrainFront,
  X,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { buildFlightProjectedPath } from '../hooks/useLiveRadar';
import type {
  FlightRadarItem,
  FlightRouteDetails,
  LatLngPoint,
  PlaceSummary,
  RoadAlertItem,
  RoadCameraItem,
  TrainRadarItem,
  TransitStopPin,
} from '../types/location';
import { formatCoordDecimal, ROAD_ALERT_CATEGORIES } from '../utils/geo';

interface Map3DCanvasProps {
  center: LatLngPoint;
  userLocation: LatLngPoint | null;
  inspectedPoint: LatLngPoint | null;
  inspectedTitle?: string;
  selectedPlace: PlaceSummary | null;
  roadAlerts: RoadAlertItem[];
  flights: FlightRadarItem[];
  trains: TrainRadarItem[];
  cameras: RoadCameraItem[];
  flightTrails: Record<string, LatLngPoint[]>;
  selectedVehicleKey: string | null;
  followingVehicleKey: string | null;
  selectedFlightDetails?: FlightRouteDetails | null;
  routeOrigin: LatLngPoint | null;
  routeDestination: LatLngPoint | null;
  routePath: LatLngPoint[];
  transitStopPins?: TransitStopPin[];
  radarEnabled: boolean;
  isWatchingGps: boolean;
  onToggleRadar: () => void;
  onMapClick: (coords: LatLngPoint, placeId?: string | null) => void;
  onSelectFlight: (flight: FlightRadarItem) => void;
  onSelectTrain: (train: TrainRadarItem) => void;
  onSelectCamera?: (camera: RoadCameraItem) => void;
  onStopFollow: () => void;
  onViewportChange?: (viewport: {
    center: LatLngPoint;
    radiusKm: number;
  }) => void;
  onSwitchTo2D: () => void;
  onLocateUser: () => void;
  isLocating: boolean;
}

function detectWebGL2Support(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGL2RenderingContext && canvas.getContext('webgl2')
    );
  } catch {
    return false;
  }
}

export function Map3DCanvas({
  center,
  userLocation,
  inspectedPoint,
  inspectedTitle,
  selectedPlace,
  roadAlerts,
  flights,
  trains,
  cameras,
  flightTrails,
  selectedVehicleKey,
  followingVehicleKey,
  selectedFlightDetails,
  routeOrigin,
  routeDestination,
  routePath,
  transitStopPins = [],
  radarEnabled,
  isWatchingGps,
  onToggleRadar,
  onMapClick,
  onSelectFlight,
  onSelectTrain,
  onSelectCamera,
  onStopFollow,
  onViewportChange,
  onSwitchTo2D,
  onLocateUser,
  isLocating,
}: Map3DCanvasProps) {
  const { isDark, toggleTheme } = useTheme();
  const hasWebGL2 = useMemo(() => detectWebGL2Support(), []);
  const map3dRef = useRef<Map3DRef | null>(null);
  const [mode, setMode] = useState<MapMode>(MapMode.HYBRID);
  const [isOrbiting, setIsOrbiting] = useState(false);

  const lastCenterRef = useRef<string>('');
  const centerKey = `${center.lat.toFixed(5)},${center.lng.toFixed(5)}`;

  // Sync colorScheme imperatively onto <gmp-map-3d> because useMap3DOptions does not watch colorScheme changes
  useEffect(() => {
    const el = map3dRef.current?.map3d as
      | (google.maps.maps3d.Map3DElement & { colorScheme?: string })
      | null
      | undefined;
    if (el) {
      el.colorScheme = isDark ? 'DARK' : 'LIGHT';
    }
  }, [isDark]);

  const activeVehicleKey = followingVehicleKey ?? selectedVehicleKey;

  const selectedFlight = useMemo(() => {
    if (!radarEnabled || !activeVehicleKey?.startsWith('flight:')) return null;
    const id = activeVehicleKey.slice('flight:'.length);
    return flights.find((f) => f.id === id) ?? null;
  }, [activeVehicleKey, flights, radarEnabled]);

  const selectedTrain = useMemo(() => {
    if (!radarEnabled || !activeVehicleKey?.startsWith('train:')) return null;
    const id = activeVehicleKey.slice('train:'.length);
    return trains.find((t) => t.id === id) ?? null;
  }, [activeVehicleKey, radarEnabled, trains]);

  const followedFlight = useMemo(() => {
    if (!followingVehicleKey?.startsWith('flight:')) return null;
    const id = followingVehicleKey.slice('flight:'.length);
    return flights.find((f) => f.id === id) ?? null;
  }, [flights, followingVehicleKey]);

  const followedTrain = useMemo(() => {
    if (!followingVehicleKey?.startsWith('train:')) return null;
    const id = followingVehicleKey.slice('train:'.length);
    return trains.find((t) => t.id === id) ?? null;
  }, [followingVehicleKey, trains]);

  // Smooth live follow in 3D when tracking a flight or train
  const lastFollowKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const el = map3dRef.current?.map3d;
    if (!el || !followingVehicleKey) {
      lastFollowKeyRef.current = null;
      return;
    }

    const target = followedFlight
      ? {
          lat: followedFlight.lat,
          lng: followedFlight.lng,
          altitude:
            followedFlight.altitudeMeters && followedFlight.altitudeMeters > 60
              ? followedFlight.altitudeMeters
              : 180,
          range: 3200,
          heading: followedFlight.heading ?? 0,
        }
      : followedTrain
        ? {
            lat: followedTrain.lat,
            lng: followedTrain.lng,
            altitude: 30,
            range: 950,
            heading: followedTrain.heading ?? 0,
          }
        : null;

    if (!target) return;

    if (lastFollowKeyRef.current !== followingVehicleKey) {
      lastFollowKeyRef.current = followingVehicleKey;
      setIsOrbiting(false);
      map3dRef.current?.flyCameraTo({
        endCamera: {
          center: {
            lat: target.lat,
            lng: target.lng,
            altitude: target.altitude,
          },
          range: target.range,
          tilt: 62,
          heading: target.heading,
        },
        durationMillis: 900,
      });
    } else {
      el.center = {
        lat: target.lat,
        lng: target.lng,
        altitude: target.altitude,
      };
    }
  }, [followedFlight, followedTrain, followingVehicleKey]);

  useEffect(() => {
    if (followingVehicleKey) return;
    if (!map3dRef.current) return;
    if (lastCenterRef.current === '' || lastCenterRef.current === centerKey) {
      lastCenterRef.current = centerKey;
      return;
    }
    lastCenterRef.current = centerKey;
    setIsOrbiting(false);
    map3dRef.current.flyCameraTo({
      endCamera: {
        center: { lat: center.lat, lng: center.lng, altitude: 25 },
        range: 340,
        tilt: 67.5,
        heading: 0,
      },
      durationMillis: 1100,
    });
  }, [center.lat, center.lng, centerKey, followingVehicleKey]);

  const handleToggleOrbit = useCallback(() => {
    if (!map3dRef.current) return;
    if (isOrbiting) {
      map3dRef.current.stopCameraAnimation();
      setIsOrbiting(false);
    } else {
      setIsOrbiting(true);
      map3dRef.current.flyCameraAround({
        camera: {
          center: { lat: center.lat, lng: center.lng, altitude: 25 },
          range: 340,
          tilt: 67.5,
          heading: 0,
        },
        durationMillis: 14000,
        rounds: 1,
      });
    }
  }, [center.lat, center.lng, isOrbiting]);

  const selectedFlightTrail3D = useMemo(() => {
    if (!selectedFlight) return [];
    const alt =
      selectedFlight.altitudeMeters && selectedFlight.altitudeMeters > 50
        ? selectedFlight.altitudeMeters
        : 60;
    const raw = [
      ...(flightTrails[selectedFlight.id] ?? []),
      { lat: selectedFlight.lat, lng: selectedFlight.lng },
    ];
    return raw.map((pt) => ({ lat: pt.lat, lng: pt.lng, altitude: alt }));
  }, [flightTrails, selectedFlight]);

  const selectedFlightProjected3D = useMemo(() => {
    if (!selectedFlight) return [];
    const alt =
      selectedFlight.altitudeMeters && selectedFlight.altitudeMeters > 50
        ? selectedFlight.altitudeMeters
        : 60;
    return buildFlightProjectedPath(selectedFlight, 8).map((pt) => ({
      lat: pt.lat,
      lng: pt.lng,
      altitude: alt,
    }));
  }, [selectedFlight]);

  const hasVerifiedFlightRoute = Boolean(
    selectedFlight &&
      selectedFlightDetails &&
      selectedFlightDetails.id === selectedFlight.id &&
      selectedFlightDetails.routeMatchesTrack &&
      selectedFlightDetails.origin &&
      selectedFlightDetails.destination
  );

  const selectedFlightCorridor3D = useMemo(() => {
    if (
      !hasVerifiedFlightRoute ||
      !selectedFlight ||
      !selectedFlightDetails?.origin ||
      !selectedFlightDetails?.destination
    ) {
      return null;
    }
    const planeAlt =
      selectedFlight.altitudeMeters && selectedFlight.altitudeMeters > 50
        ? selectedFlight.altitudeMeters
        : 80;
    const origAlt =
      selectedFlightDetails.origin.elevationFeet != null
        ? Math.max(25, Math.round(selectedFlightDetails.origin.elevationFeet * 0.3048) + 25)
        : 30;
    const destAlt =
      selectedFlightDetails.destination.elevationFeet != null
        ? Math.max(25, Math.round(selectedFlightDetails.destination.elevationFeet * 0.3048) + 25)
        : 30;

    const interpolateArc = (
      fromLat: number,
      fromLng: number,
      fromAlt: number,
      toLat: number,
      toLng: number,
      toAlt: number,
      steps = 6
    ) =>
      Array.from({ length: steps + 1 }, (_, i) => {
        const t = i / steps;
        return {
          lat: fromLat + (toLat - fromLat) * t,
          lng: fromLng + (toLng - fromLng) * t,
          altitude: Math.round(fromAlt + (toAlt - fromAlt) * t),
        };
      });

    return {
      flown: interpolateArc(
        selectedFlightDetails.origin.lat,
        selectedFlightDetails.origin.lng,
        origAlt,
        selectedFlight.lat,
        selectedFlight.lng,
        planeAlt
      ),
      remaining: interpolateArc(
        selectedFlight.lat,
        selectedFlight.lng,
        planeAlt,
        selectedFlightDetails.destination.lat,
        selectedFlightDetails.destination.lng,
        destAlt
      ),
      origin: selectedFlightDetails.origin,
      destination: selectedFlightDetails.destination,
    };
  }, [hasVerifiedFlightRoute, selectedFlight, selectedFlightDetails]);

  const selectedTrainPath3D = useMemo(() => {
    if (!selectedTrain) return [];
    if (selectedTrain.routePoints && selectedTrain.routePoints.length >= 2) {
      return selectedTrain.routePoints.map((p) => ({ lat: p.lat, lng: p.lng }));
    }
    if (
      selectedTrain.segmentStartLat != null &&
      selectedTrain.segmentStartLng != null &&
      selectedTrain.segmentEndLat != null &&
      selectedTrain.segmentEndLng != null
    ) {
      return [
        {
          lat: selectedTrain.segmentStartLat,
          lng: selectedTrain.segmentStartLng,
        },
        {
          lat: selectedTrain.segmentEndLat,
          lng: selectedTrain.segmentEndLng,
        },
      ];
    }
    return [];
  }, [selectedTrain]);

  if (!hasWebGL2) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-slate-100 p-6 text-center dark:bg-slate-950">
        <div className="max-w-md space-y-3 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Vue 3D indisponible sur ce navigateur
          </h2>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            La carte 3D photoréaliste nécessite WebGL2 avec accélération
            matérielle. Revenez à la carte 2D pour continuer à utiliser toutes
            les fonctionnalités de localisation.
          </p>
          <button
            type="button"
            onClick={onSwitchTo2D}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <MapIcon className="h-4 w-4" aria-hidden="true" />
            <span>Revenir à la carte 2D</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full min-h-[360px] bg-slate-900 dark:bg-slate-950">
      <Map3D
        ref={map3dRef}
        mode={mode}
        colorScheme={isDark ? 'DARK' : 'LIGHT'}
        defaultCenter={{ lat: center.lat, lng: center.lng, altitude: 25 }}
        defaultRange={340}
        defaultTilt={67.5}
        defaultHeading={0}
        defaultRoll={0}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        onSteadyChange={(ev) => {
          if (!ev.detail.isSteady || !onViewportChange) return;
          const camCenter = map3dRef.current?.map3d?.center;
          const camRange = map3dRef.current?.map3d?.range ?? 4000;
          if (camCenter) {
            const radiusKm = Math.min(
              Math.max(Math.round((camRange * 1.5) / 1000), 60),
              450
            );
            onViewportChange({
              center: { lat: camCenter.lat, lng: camCenter.lng },
              radiusKm,
            });
          }
        }}
        onClick={(ev) => {
          if (ev.detail.position) {
            onMapClick(
              {
                lat: ev.detail.position.lat,
                lng: ev.detail.position.lng,
              },
              ev.detail.placeId ?? null
            );
          }
        }}
        style={{ width: '100%', height: '100%' }}
      >
        {userLocation && (
          <Marker3D
            position={{
              lat: userLocation.lat,
              lng: userLocation.lng,
              altitude: 25,
            }}
            altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
            extruded
            label="Ma position GPS"
          >
            <Pin
              background="#2563eb"
              borderColor="#ffffff"
              glyphColor="#ffffff"
            />
          </Marker3D>
        )}

        {inspectedPoint && (
          <Marker3D
            position={{
              lat: inspectedPoint.lat,
              lng: inspectedPoint.lng,
              altitude: 25,
            }}
            altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
            extruded
            label={inspectedTitle ?? 'Point sélectionné'}
          >
            <Pin
              background="#0f172a"
              borderColor="#ffffff"
              glyphColor="#ffffff"
            />
          </Marker3D>
        )}

        {selectedPlace && (
          <Marker3D
            position={{
              lat: selectedPlace.location.lat,
              lng: selectedPlace.location.lng,
              altitude: 30,
            }}
            altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
            extruded
            label={selectedPlace.displayName}
          >
            <Pin
              background="#1d4ed8"
              borderColor="#1e3a8a"
              glyphColor="#ffffff"
            />
          </Marker3D>
        )}

        {roadAlerts.map((alert) => {
          const cat =
            ROAD_ALERT_CATEGORIES.find((c) => c.id === alert.category) ??
            ROAD_ALERT_CATEGORIES[0];
          return (
            <Marker3D
              key={alert.id}
              position={{
                lat: alert.lat,
                lng: alert.lng,
                altitude: 28,
              }}
              altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
              extruded
              label={cat.label}
            >
              <Pin
                background={cat.markerBg}
                borderColor={cat.markerBorder}
                glyphColor="#ffffff"
                glyphText={cat.shortLabel}
              />
            </Marker3D>
          );
        })}

        {radarEnabled &&
          trains.slice(0, 80).map((train) => (
            <Marker3D
              key={train.id}
              position={{
                lat: train.lat,
                lng: train.lng,
                altitude: 20,
              }}
              altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
              extruded
              label={`${train.categoryLabel} ${train.lineName}`}
              onClick={() => onSelectTrain(train)}
            >
              <Pin
                background={
                  activeVehicleKey === `train:${train.id}`
                    ? '#10b981'
                    : '#047857'
                }
                borderColor="#064e3b"
                glyphColor="#ffffff"
                glyphText="T"
              />
            </Marker3D>
          ))}

        {radarEnabled &&
          flights.slice(0, 80).map((flight) => (
            <Marker3D
              key={flight.id}
              position={{
                lat: flight.lat,
                lng: flight.lng,
                altitude:
                  flight.altitudeMeters && flight.altitudeMeters > 50
                    ? flight.altitudeMeters
                    : 60,
              }}
              altitudeMode={
                flight.altitudeMeters && flight.altitudeMeters > 50
                  ? AltitudeMode.ABSOLUTE
                  : AltitudeMode.RELATIVE_TO_GROUND
              }
              extruded
              label={flight.callsign}
              onClick={() => onSelectFlight(flight)}
            >
              <Pin
                background={
                  activeVehicleKey === `flight:${flight.id}`
                    ? '#0284c7'
                    : '#1d4ed8'
                }
                borderColor="#1e3a8a"
                glyphColor="#ffffff"
                glyphText="✈"
              />
            </Marker3D>
          ))}

        {radarEnabled &&
          cameras.slice(0, 80).map((camera) => {
            const camType = camera.cameraType ?? 'road';
            const bg =
              camType === 'airport'
                ? '#0284c7'
                : camType === 'train'
                  ? '#059669'
                  : '#6d28d9';
            const border =
              camType === 'airport'
                ? '#0c4a6e'
                : camType === 'train'
                  ? '#064e3b'
                  : '#4c1d95';
            const glyph =
              camType === 'airport' ? '✈' : camType === 'train' ? 'T' : 'C';
            return (
              <Marker3D
                key={camera.id}
                position={{
                  lat: camera.lat,
                  lng: camera.lng,
                  altitude: 22,
                }}
                altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
                extruded
                label={camera.name}
                onClick={() => onSelectCamera?.(camera)}
              >
                <Pin
                  background={bg}
                  borderColor={border}
                  glyphColor="#ffffff"
                  glyphText={glyph}
                />
              </Marker3D>
            );
          })}

        {/* 3D Selected/Followed Flight Trajectory or Full Origin-Destination Corridor */}
        {selectedFlightCorridor3D ? (
          <>
            <Polyline3D
              path={selectedFlightCorridor3D.flown}
              altitudeMode={AltitudeMode.ABSOLUTE}
              strokeColor="#38bdf8"
              outerColor="#1d4ed8"
              strokeWidth={5}
              outerWidth={0.4}
              drawsOccludedSegments={true}
            />
            <Polyline3D
              path={selectedFlightCorridor3D.remaining}
              altitudeMode={AltitudeMode.ABSOLUTE}
              strokeColor="#7dd3fc"
              outerColor="#0284c7"
              strokeWidth={3}
              outerWidth={0.3}
              drawsOccludedSegments={true}
            />
            <Marker3D
              position={{
                lat: selectedFlightCorridor3D.origin.lat,
                lng: selectedFlightCorridor3D.origin.lng,
                altitude: 35,
              }}
              altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
              extruded
              label={`Départ · ${selectedFlightCorridor3D.origin.iataCode || selectedFlightCorridor3D.origin.icaoCode}`}
            >
              <Pin
                background="#1d4ed8"
                borderColor="#1e3a8a"
                glyphColor="#ffffff"
                glyphText={
                  selectedFlightCorridor3D.origin.iataCode ||
                  selectedFlightCorridor3D.origin.icaoCode.slice(0, 3)
                }
              />
            </Marker3D>
            <Marker3D
              position={{
                lat: selectedFlightCorridor3D.destination.lat,
                lng: selectedFlightCorridor3D.destination.lng,
                altitude: 35,
              }}
              altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
              extruded
              label={`Arrivée · ${selectedFlightCorridor3D.destination.iataCode || selectedFlightCorridor3D.destination.icaoCode}`}
            >
              <Pin
                background="#be123c"
                borderColor="#881337"
                glyphColor="#ffffff"
                glyphText={
                  selectedFlightCorridor3D.destination.iataCode ||
                  selectedFlightCorridor3D.destination.icaoCode.slice(0, 3)
                }
              />
            </Marker3D>
          </>
        ) : (
          <>
            {selectedFlightTrail3D.length >= 2 && (
              <Polyline3D
                path={selectedFlightTrail3D}
                altitudeMode={AltitudeMode.ABSOLUTE}
                strokeColor="#38bdf8"
                outerColor="#1d4ed8"
                strokeWidth={5}
                outerWidth={0.4}
                drawsOccludedSegments={true}
              />
            )}

            {selectedFlightProjected3D.length >= 2 && (
              <Polyline3D
                path={selectedFlightProjected3D}
                altitudeMode={AltitudeMode.ABSOLUTE}
                strokeColor="#7dd3fc"
                outerColor="#0284c7"
                strokeWidth={3}
                outerWidth={0.35}
                drawsOccludedSegments={true}
              />
            )}
          </>
        )}

        {/* 3D Selected/Followed Train Trajectory */}
        {selectedTrainPath3D.length >= 2 && (
          <Polyline3D
            path={selectedTrainPath3D}
            altitudeMode={AltitudeMode.CLAMP_TO_GROUND}
            strokeColor="#10b981"
            outerColor="#065f46"
            strokeWidth={6}
            outerWidth={0.4}
            drawsOccludedSegments={true}
          />
        )}

        {routePath.length >= 2 && (
          <Polyline3D
            path={routePath}
            altitudeMode={AltitudeMode.CLAMP_TO_GROUND}
            strokeColor="#2563eb"
            outerColor="#1e3a8a"
            strokeWidth={6}
            outerWidth={0.4}
            drawsOccludedSegments={true}
          />
        )}

        {routeOrigin && (
          <Marker3D
            position={{
              lat: routeOrigin.lat,
              lng: routeOrigin.lng,
              altitude: 25,
            }}
            altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
            extruded
            label="Départ (A)"
          >
            <Pin
              background="#0f766e"
              borderColor="#115e59"
              glyphColor="#ffffff"
              glyphText="A"
            />
          </Marker3D>
        )}

        {transitStopPins.map((pin) => (
          <Marker3D
            key={pin.id}
            position={{
              lat: pin.location.lat,
              lng: pin.location.lng,
              altitude: 22,
            }}
            altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
            extruded
            label={`${pin.name}${pin.timeText ? ` (${pin.timeText})` : ''}`}
          >
            <Pin
              background={pin.lineColor}
              borderColor="#ffffff"
              glyphColor={pin.lineTextColor}
              glyphText={pin.lineShortName.slice(0, 3)}
            />
          </Marker3D>
        ))}

        {routeDestination && (
          <Marker3D
            position={{
              lat: routeDestination.lat,
              lng: routeDestination.lng,
              altitude: 25,
            }}
            altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
            extruded
            label="Arrivée (B)"
          >
            <Pin
              background="#be123c"
              borderColor="#881337"
              glyphColor="#ffffff"
              glyphText="B"
            />
          </Marker3D>
        )}
      </Map3D>

      {/* Live 3D Follow HUD */}
      {(followedFlight || followedTrain) && (
        <div className="pointer-events-auto absolute left-4 top-4 z-10 flex max-w-[min(340px,calc(100vw-2rem))] items-center gap-3 rounded-lg border border-slate-200 bg-white/95 px-3 py-2 shadow-md backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
            {followedFlight ? (
              <Plane className="h-4 w-4" aria-hidden="true" />
            ) : (
              <TrainFront
                className="h-4 w-4 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
              <span className="truncate">
                {followedFlight
                  ? `Suivi 3D · ${followedFlight.callsign}`
                  : `Suivi 3D · ${followedTrain!.categoryLabel} ${followedTrain!.lineName}`}
              </span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
              {followedFlight
                ? `${followedFlight.speedKmh ?? '—'} km/h · ${
                    followedFlight.altitudeMeters != null
                      ? `${followedFlight.altitudeMeters.toLocaleString('fr-FR')} m`
                      : 'En vol'
                  }`
                : `${followedTrain!.speedKmh ?? '—'} km/h · ${formatCoordDecimal(followedTrain!.lat)}, ${formatCoordDecimal(followedTrain!.lng)}`}
            </div>
          </div>
          <button
            type="button"
            onClick={onStopFollow}
            aria-label="Arrêter le suivi en direct"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Top-right 3D controls */}
      <div className="pointer-events-none absolute right-4 top-4 bottom-6 z-10 flex flex-col items-end justify-between">
        <div className="pointer-events-auto flex max-w-[calc(100vw-2rem)] items-center gap-2">
          <div className="flex max-w-full items-center overflow-x-auto rounded-lg border border-slate-200 bg-white/95 shadow-sm backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95">
            <button
              type="button"
              onClick={() =>
                setMode((m) =>
                  m === MapMode.HYBRID ? MapMode.SATELLITE : MapMode.HYBRID
                )
              }
              className="flex h-10 items-center gap-1.5 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Layers
                className="h-4 w-4 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
              <span>
                {mode === MapMode.HYBRID ? '3D + Noms' : '3D Satellite'}
              </span>
            </button>
            <div
              className="h-5 w-px bg-slate-200 dark:bg-slate-700"
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={handleToggleOrbit}
              className={`flex h-10 items-center gap-1.5 px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                isOrbiting
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                  : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {isOrbiting ? (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isOrbiting ? 'Arrêter rotation' : 'Orbite 360°'}</span>
            </button>
            <div
              className="h-5 w-px bg-slate-200 dark:bg-slate-700"
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={onToggleRadar}
              aria-pressed={radarEnabled}
              className={`flex h-10 items-center gap-1.5 px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                radarEnabled
                  ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                  : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Radar className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Radar</span>
            </button>
            <div
              className="h-5 w-px bg-slate-200 dark:bg-slate-700"
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={onSwitchTo2D}
              className="flex h-10 items-center gap-1.5 px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50 whitespace-nowrap"
            >
              <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Carte 2D</span>
            </button>
            <div
              className="h-5 w-px bg-slate-200 dark:bg-slate-700"
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                isDark ? 'Passer en mode clair' : 'Passer en mode sombre'
              }
              title={isDark ? 'Mode clair' : 'Mode sombre'}
              className="flex h-10 w-10 items-center justify-center text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              {isDark ? (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={onLocateUser}
            disabled={isLocating}
            aria-label="Recentrer sur ma position GPS"
            title={isWatchingGps ? 'Suivi GPS actif — recentrer' : 'Ma position'}
            className={`flex h-11 w-11 items-center justify-center rounded-lg border shadow-sm backdrop-blur-sm transition-colors disabled:opacity-60 ${
              isWatchingGps
                ? 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800'
                : 'border-slate-200 bg-white/95 text-slate-700 hover:bg-slate-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-blue-400'
            }`}
          >
            {isLocating ? (
              <Compass className="h-5 w-5 animate-spin" />
            ) : (
              <LocateFixed className="h-5 w-5" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
