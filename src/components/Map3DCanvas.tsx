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
  Pause,
  Radar,
  RotateCw,
} from 'lucide-react';
import type {
  FlightRadarItem,
  LatLngPoint,
  PlaceSummary,
  RoadAlertItem,
  RoadCameraItem,
  TrainRadarItem,
} from '../types/location';
import { ROAD_ALERT_CATEGORIES } from '../utils/geo';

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
  routeOrigin: LatLngPoint | null;
  routeDestination: LatLngPoint | null;
  routePath: LatLngPoint[];
  radarEnabled: boolean;
  isWatchingGps: boolean;
  onToggleRadar: () => void;
  onMapClick: (coords: LatLngPoint, placeId?: string | null) => void;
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
  routeOrigin,
  routeDestination,
  routePath,
  radarEnabled,
  isWatchingGps,
  onToggleRadar,
  onMapClick,
  onSwitchTo2D,
  onLocateUser,
  isLocating,
}: Map3DCanvasProps) {
  const hasWebGL2 = useMemo(() => detectWebGL2Support(), []);
  const map3dRef = useRef<Map3DRef | null>(null);
  const [mode, setMode] = useState<MapMode>(MapMode.HYBRID);
  const [isOrbiting, setIsOrbiting] = useState(false);

  const lastCenterRef = useRef<string>('');
  const centerKey = `${center.lat.toFixed(5)},${center.lng.toFixed(5)}`;

  useEffect(() => {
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
  }, [center.lat, center.lng, centerKey]);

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

  if (!hasWebGL2) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-slate-100 p-6 text-center">
        <div className="max-w-md space-y-3 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Vue 3D indisponible sur ce navigateur
          </h2>
          <p className="text-xs leading-relaxed text-slate-600">
            La carte 3D photoréaliste nécessite WebGL2 avec accélération matérielle. Revenez à la carte 2D pour continuer à utiliser toutes les fonctionnalités de localisation.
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
    <div className="relative h-full w-full min-h-[360px] bg-slate-900">
      <Map3D
        ref={map3dRef}
        mode={mode}
        defaultCenter={{ lat: center.lat, lng: center.lng, altitude: 25 }}
        defaultRange={340}
        defaultTilt={67.5}
        defaultHeading={0}
        defaultRoll={0}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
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
          trains.slice(0, 60).map((train) => (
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
            >
              <Pin
                background="#047857"
                borderColor="#064e3b"
                glyphColor="#ffffff"
                glyphText="T"
              />
            </Marker3D>
          ))}

        {radarEnabled &&
          flights.slice(0, 60).map((flight) => (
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
            >
              <Pin
                background="#1d4ed8"
                borderColor="#1e3a8a"
                glyphColor="#ffffff"
                glyphText="✈"
              />
            </Marker3D>
          ))}

        {radarEnabled &&
          cameras.slice(0, 60).map((camera) => (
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
            >
              <Pin
                background="#6d28d9"
                borderColor="#4c1d95"
                glyphColor="#ffffff"
                glyphText="C"
              />
            </Marker3D>
          ))}

        {routePath.length >= 2 && (
          <Polyline3D
            path={routePath}
            altitudeMode={AltitudeMode.CLAMP_TO_GROUND}
            strokeColor="#2563eb"
            outerColor="#1e3a8a"
            strokeWidth={6}
            outerWidth={2}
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

      {/* Top-right 3D controls */}
      <div className="pointer-events-none absolute right-4 top-4 bottom-6 z-10 flex flex-col items-end justify-between">
        <div className="pointer-events-auto flex max-w-[calc(100vw-2rem)] items-center gap-2">
          <div className="flex max-w-full items-center overflow-x-auto rounded-lg border border-slate-200 bg-white/95 shadow-sm backdrop-blur-sm">
            <button
              type="button"
              onClick={() =>
                setMode((m) =>
                  m === MapMode.HYBRID ? MapMode.SATELLITE : MapMode.HYBRID
                )
              }
              className="flex h-10 items-center gap-1.5 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Layers className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <span>
                {mode === MapMode.HYBRID ? '3D + Noms' : '3D Satellite'}
              </span>
            </button>
            <div className="h-5 w-px bg-slate-200" aria-hidden="true" />
            <button
              type="button"
              onClick={handleToggleOrbit}
              className={`flex h-10 items-center gap-1.5 px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                isOrbiting
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              {isOrbiting ? (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isOrbiting ? 'Arrêter rotation' : 'Orbite 360°'}</span>
            </button>
            <div className="h-5 w-px bg-slate-200" aria-hidden="true" />
            <button
              type="button"
              onClick={onToggleRadar}
              aria-pressed={radarEnabled}
              className={`flex h-10 items-center gap-1.5 px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                radarEnabled
                  ? 'bg-blue-50 text-blue-700 font-semibold'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Radar className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Radar</span>
            </button>
            <div className="h-5 w-px bg-slate-200" aria-hidden="true" />
            <button
              type="button"
              onClick={onSwitchTo2D}
              className="flex h-10 items-center gap-1.5 px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 whitespace-nowrap"
            >
              <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Carte 2D</span>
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
                : 'border-slate-200 bg-white/95 text-slate-700 hover:bg-slate-50 hover:text-blue-700'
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
