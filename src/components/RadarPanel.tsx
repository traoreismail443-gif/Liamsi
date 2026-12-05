import React, { useState } from 'react';
import {
  Camera,
  Plane,
  RefreshCw,
  TrainFront,
  Video,
} from 'lucide-react';
import type { CameraRegionPreset } from '../hooks/useLiveRadar';
import type {
  FlightRadarItem,
  LatLngPoint,
  RadarMode,
  RoadCameraItem,
  TrainRadarItem,
} from '../types/location';
import { formatDistance, haversineDistanceMeters } from '../utils/geo';

interface RadarPanelProps {
  center: LatLngPoint;
  mode: RadarMode;
  radiusKm: number;
  flights: FlightRadarItem[];
  trains: TrainRadarItem[];
  cameras: RoadCameraItem[];
  cameraRegions: CameraRegionPreset[];
  isLoading: boolean;
  error: string | null;
  lastUpdatedAt: number | null;
  selectedVehicleKey: string | null;
  onModeChange: (mode: RadarMode) => void;
  onRadiusChange: (radiusKm: number) => void;
  onRefresh: () => void;
  onSelectFlight: (flight: FlightRadarItem) => void;
  onSelectTrain: (train: TrainRadarItem) => void;
  onSelectCamera: (camera: RoadCameraItem) => void;
  onJumpToRegion: (region: CameraRegionPreset) => void;
}

const RADAR_RADII = [50, 120, 200];

function formatTimeHHMMSS(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function LiveCameraPreview({ camera }: { camera: RoadCameraItem }) {
  const [imgNonce, setImgNonce] = useState(() => Date.now());
  const [showVideo, setShowVideo] = useState(Boolean(camera.videoUrl));
  const [imgError, setImgError] = useState(false);

  const imageSrc = `${camera.imageUrl}${camera.imageUrl.includes('?') ? '&' : '?'}t=${imgNonce}`;

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-slate-900">
            {camera.name}
          </div>
          <div className="truncate text-[11px] text-slate-500">
            {camera.roadInfo || camera.region}
            {camera.direction ? ` · ${camera.direction}` : ''}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setImgError(false);
            setImgNonce(Date.now());
          }}
          className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          <span>Actualiser</span>
        </button>
      </div>

      <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
        {showVideo && camera.videoUrl ? (
          <video
            key={camera.videoUrl}
            src={camera.videoUrl}
            autoPlay
            loop
            muted
            playsInline
            controls
            className="h-44 w-full object-cover"
          />
        ) : !imgError ? (
          <img
            src={imageSrc}
            alt={`Vue caméra routière ${camera.name}`}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-44 w-full object-cover"
          />
        ) : (
          <div className="flex h-44 w-full flex-col items-center justify-center gap-2 bg-slate-800 px-4 text-center text-xs text-slate-300">
            <Camera className="h-6 w-6 text-slate-400" aria-hidden="true" />
            <span>Flux image temporairement indisponible pour cette caméra.</span>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>{camera.source}</span>
        {camera.videoUrl && (
          <button
            type="button"
            onClick={() => setShowVideo((v) => !v)}
            className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
          >
            <Video className="h-3 w-3" aria-hidden="true" />
            <span>{showVideo ? 'Image fixe' : 'Boucle vidéo'}</span>
          </button>
        )}
      </div>
    </div>
  );
}

export function RadarPanel({
  center,
  mode,
  radiusKm,
  flights,
  trains,
  cameras,
  cameraRegions,
  isLoading,
  error,
  lastUpdatedAt,
  selectedVehicleKey,
  onModeChange,
  onRadiusChange,
  onRefresh,
  onSelectFlight,
  onSelectTrain,
  onSelectCamera,
  onJumpToRegion,
}: RadarPanelProps) {
  const showFlights = mode === 'all' || mode === 'flights';
  const showTrains = mode === 'all' || mode === 'trains';
  const showCameras = mode === 'all' || mode === 'cameras';

  const selectedCamera = selectedVehicleKey?.startsWith('cam:')
    ? cameras.find((c) => `cam:${c.id}` === selectedVehicleKey) ?? null
    : null;

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Radar & caméras routières
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">
              Actualisation auto 15 s · MàJ {formatTimeHHMMSS(lastUpdatedAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            aria-label="Actualiser le radar"
            className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin text-blue-700' : ''}`}
              aria-hidden="true"
            />
            <span>Actualiser</span>
          </button>
        </div>

        {/* Mode selector */}
        <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { id: 'all', label: 'Tous' },
              { id: 'cameras', label: `Caméras (${cameras.length})` },
              { id: 'trains', label: `Trains (${trains.length})` },
              { id: 'flights', label: `Avions (${flights.length})` },
            ] as const
          ).map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onModeChange(item.id)}
                className={`h-8 rounded-md px-1.5 text-[11px] font-medium transition-colors tabular-nums whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Radius selector */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-slate-500">
            Rayon radar
          </span>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
            {RADAR_RADII.map((r) => {
              const active = radiusKm === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => onRadiusChange(r)}
                  className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors tabular-nums whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {r} km
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
        >
          {error}
        </div>
      )}

      {selectedCamera && <LiveCameraPreview key={selectedCamera.id} camera={selectedCamera} />}

      {/* Road Cameras section */}
      {showCameras && (
        <div className="border-t border-slate-200 pt-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800">
              Caméras routières en direct
            </span>
            <span className="text-slate-500 tabular-nums">
              {cameras.length} caméra{cameras.length > 1 ? 's' : ''}
            </span>
          </div>

          {cameraRegions.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {cameraRegions.map((reg) => (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => onJumpToRegion(reg)}
                  className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-blue-700 whitespace-nowrap"
                >
                  {reg.label}
                </button>
              ))}
            </div>
          )}

          {isLoading && cameras.length === 0 ? (
            <div className="divide-y divide-slate-100">
              {[1, 2].map((n) => (
                <div key={n} className="space-y-2 py-3">
                  <div className="h-3.5 w-1/2 animate-pulse rounded bg-slate-100" />
                  <div className="h-3 w-3/4 animate-pulse rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : cameras.length === 0 ? (
            <div className="py-3 text-xs text-slate-500">
              Aucune caméra publique dans ce rayon. Choisissez une zone
              couverte ci-dessus (ex. Lyon · CRITER ou Londres · TfL) pour
              afficher les caméras routières en direct.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {cameras.slice(0, 35).map((cam) => {
                const dist = haversineDistanceMeters(center, {
                  lat: cam.lat,
                  lng: cam.lng,
                });
                const isSelected = selectedVehicleKey === `cam:${cam.id}`;
                return (
                  <li
                    key={cam.id}
                    className={`py-2.5 ${isSelected ? 'bg-violet-50/60 -mx-2 px-2 rounded-lg' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectCamera(cam)}
                      className="flex w-full items-start gap-2.5 text-left group"
                    >
                      <Camera
                        className="mt-0.5 h-4 w-4 shrink-0 text-violet-700"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-semibold text-slate-900 group-hover:text-violet-700">
                            {cam.name}
                          </span>
                          <span className="shrink-0 text-[11px] text-slate-500 tabular-nums">
                            {formatDistance(dist)}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-500">
                          {cam.roadInfo || cam.region} · {cam.source}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Trains section */}
      {showTrains && (
        <div className="border-t border-slate-200 pt-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800">
              Trains en circulation
            </span>
            <span className="text-slate-500 tabular-nums">
              {trains.length} suivi{trains.length > 1 ? 's' : ''}
            </span>
          </div>

          {isLoading && trains.length === 0 ? (
            <div className="divide-y divide-slate-100">
              {[1, 2].map((n) => (
                <div key={n} className="space-y-2 py-3">
                  <div className="h-3.5 w-1/2 animate-pulse rounded bg-slate-100" />
                  <div className="h-3 w-3/4 animate-pulse rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : trains.length === 0 ? (
            <div className="py-4 text-xs text-slate-500">
              Aucun train en direct détecté dans ce secteur (données temps réel
              SNCF en France et réseau ferré Finlande).
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {trains.slice(0, 30).map((train) => {
                const dist = haversineDistanceMeters(center, {
                  lat: train.lat,
                  lng: train.lng,
                });
                const isSelected = selectedVehicleKey === `train:${train.id}`;
                return (
                  <li
                    key={train.id}
                    className={`py-2.5 ${isSelected ? 'bg-emerald-50/60 -mx-2 px-2 rounded-lg' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTrain(train)}
                      className="flex w-full items-start gap-2.5 text-left group"
                    >
                      <TrainFront
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-semibold text-slate-900 group-hover:text-emerald-700">
                            {train.categoryLabel} · {train.lineName}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-slate-600 tabular-nums">
                            {train.speedKmh !== null
                              ? `${train.speedKmh} km/h`
                              : '—'}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-xs text-slate-600">
                          {train.origin && train.destination
                            ? `${train.origin} → ${train.destination}`
                            : `Train n° ${train.trainNumber}`}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 tabular-nums">
                          <span>{formatDistance(dist)}</span>
                          {train.nextStop && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[160px]">
                                Prochain : {train.nextStop}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              train.delayMinutes >= 5
                                ? 'font-medium text-amber-700'
                                : 'text-emerald-700'
                            }
                          >
                            {train.delayMinutes > 0
                              ? `+${train.delayMinutes} min`
                              : 'À l’heure'}
                          </span>
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Flights section */}
      {showFlights && (
        <div className="border-t border-slate-200 pt-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800">
              Avions en vol (ADS-B)
            </span>
            <span className="text-slate-500 tabular-nums">
              {flights.length} appareil{flights.length > 1 ? 's' : ''}
            </span>
          </div>

          {isLoading && flights.length === 0 ? (
            <div className="divide-y divide-slate-100">
              {[1, 2, 3].map((n) => (
                <div key={n} className="space-y-2 py-3">
                  <div className="h-3.5 w-2/5 animate-pulse rounded bg-slate-100" />
                  <div className="h-3 w-3/4 animate-pulse rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : flights.length === 0 ? (
            <div className="py-4 text-xs text-slate-500">
              Aucun avion détecté dans ce rayon. Essayez d’élargir le rayon
              radar à 120 ou 200 km.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {flights.slice(0, 40).map((flight) => {
                const dist = haversineDistanceMeters(center, {
                  lat: flight.lat,
                  lng: flight.lng,
                });
                const isSelected = selectedVehicleKey === `flight:${flight.id}`;
                return (
                  <li
                    key={flight.id}
                    className={`py-2.5 ${isSelected ? 'bg-blue-50/70 -mx-2 px-2 rounded-lg' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectFlight(flight)}
                      className="flex w-full items-start gap-2.5 text-left group"
                    >
                      <Plane
                        className="mt-0.5 h-4 w-4 shrink-0 text-blue-700"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-semibold text-slate-900 group-hover:text-blue-700">
                            {flight.callsign}
                            {flight.aircraftType
                              ? ` · ${flight.aircraftType}`
                              : ''}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-slate-600 tabular-nums">
                            {flight.speedKmh !== null
                              ? `${flight.speedKmh} km/h`
                              : '—'}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 tabular-nums">
                          <span>{formatDistance(dist)}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {flight.onGround
                              ? 'Au sol'
                              : flight.altitudeMeters !== null
                                ? `Alt. ${flight.altitudeMeters.toLocaleString('fr-FR')} m`
                                : 'En vol'}
                          </span>
                          {flight.heading !== null && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Cap {flight.heading}°</span>
                            </>
                          )}
                          {flight.registration && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">
                                {flight.registration}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
