import React, { useEffect, useState } from 'react';
import {
  Camera,
  Crosshair,
  Maximize2,
  Plane,
  RefreshCw,
  Route,
  TrainFront,
  Video,
} from 'lucide-react';
import type { CameraRegionPreset } from '../hooks/useLiveRadar';
import type {
  FlightRadarItem,
  FlightRouteDetails,
  LatLngPoint,
  RadarMode,
  RadarRadiusOption,
  RoadCameraItem,
  TrainRadarItem,
} from '../types/location';
import {
  formatCoordDecimal,
  formatDistance,
  haversineDistanceMeters,
} from '../utils/geo';
import { CameraMediaPlayer } from './CameraStreamViewer';

interface RadarPanelProps {
  center: LatLngPoint;
  mode: RadarMode;
  radiusKm: RadarRadiusOption;
  effectiveRadiusKm: number;
  flights: FlightRadarItem[];
  trains: TrainRadarItem[];
  cameras: RoadCameraItem[];
  cameraRegions: CameraRegionPreset[];
  isLoading: boolean;
  error: string | null;
  lastUpdatedAt: number | null;
  selectedVehicleKey: string | null;
  followingVehicleKey: string | null;
  selectedFlightDetails?: FlightRouteDetails | null;
  isLoadingFlightDetails?: boolean;
  onModeChange: (mode: RadarMode) => void;
  onRadiusChange: (radiusKm: RadarRadiusOption) => void;
  onRefresh: () => void;
  onSelectFlight: (flight: FlightRadarItem) => void;
  onSelectTrain: (train: TrainRadarItem) => void;
  onSelectCamera: (camera: RoadCameraItem) => void;
  onToggleFollowVehicle: (vehicleKey: string) => void;
  onZoomToFlight2D?: (flight: FlightRadarItem) => void;
  onFitFlightRoute?: (details: FlightRouteDetails) => void;
  onExpandCamera?: (camera: RoadCameraItem) => void;
  onOpenAirportCameraForFlight?: (
    flight: FlightRadarItem,
    details: FlightRouteDetails | null
  ) => void;
  onOpenTrainCamera?: (train: TrainRadarItem) => void;
  onJumpToRegion: (region: CameraRegionPreset) => void;
}

const RADAR_RADIUS_OPTIONS: Array<{ value: RadarRadiusOption; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 80, label: '80 km' },
  { value: 150, label: '150 km' },
  { value: 300, label: '300 km' },
  { value: 450, label: '450 km' },
];

function formatTimeHHMMSS(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatStopTime(ms: number | null): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function LiveCameraPreview({
  camera,
  onExpand,
}: {
  camera: RoadCameraItem;
  onExpand?: (camera: RoadCameraItem) => void;
}) {
  const camType = camera.cameraType ?? 'road';
  const CamIcon =
    camType === 'airport'
      ? Plane
      : camType === 'train'
        ? TrainFront
        : Camera;
  const iconColor =
    camType === 'airport'
      ? 'text-sky-600 dark:text-sky-400'
      : camType === 'train'
        ? 'text-emerald-600 dark:text-emerald-400'
        : 'text-violet-600 dark:text-violet-400';

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <CamIcon className={`h-3.5 w-3.5 shrink-0 ${iconColor}`} aria-hidden="true" />
            <span className="truncate">{camera.name}</span>
          </div>
          <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
            {camera.roadInfo || camera.region}
            {camera.direction ? ` · ${camera.direction}` : ''}
          </div>
        </div>
        {onExpand && (
          <button
            type="button"
            onClick={() => onExpand(camera)}
            className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            <Maximize2 className="h-3 w-3 text-blue-700 dark:text-sky-400" aria-hidden="true" />
            <span>Agrandir</span>
          </button>
        )}
      </div>

      <CameraMediaPlayer camera={camera} variant="panel" onExpand={onExpand} />
    </div>
  );
}

function formatFlightDurationFr(totalMinutes: number | null | undefined): string {
  if (!totalMinutes || totalMinutes <= 0) return '—';
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

function SelectedFlightTelemetry({
  flight,
  details,
  isLoadingDetails,
  isFollowing,
  onToggleFollow,
  onZoomTo2D,
  onFitRoute,
  onOpenCamera,
}: {
  flight: FlightRadarItem;
  details: FlightRouteDetails | null;
  isLoadingDetails: boolean;
  isFollowing: boolean;
  onToggleFollow: () => void;
  onZoomTo2D?: () => void;
  onFitRoute?: (details: FlightRouteDetails) => void;
  onOpenCamera?: (
    flight: FlightRadarItem,
    details: FlightRouteDetails | null
  ) => void;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    setPhotoFailed(false);
  }, [flight.id, details?.photoUrl]);

  const activeDetails = details && details.id === flight.id ? details : null;
  const hasRoute = Boolean(
    activeDetails?.routeMatchesTrack &&
      activeDetails.origin &&
      activeDetails.destination
  );

  return (
    <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 dark:border-blue-900/70 dark:bg-blue-950/30">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <Plane
              className="h-3.5 w-3.5 shrink-0 text-blue-700 dark:text-blue-400"
              aria-hidden="true"
            />
            <span className="truncate">
              Vol {flight.callsign}
              {activeDetails?.callsignIata &&
              activeDetails.callsignIata !== flight.callsign
                ? ` (${activeDetails.callsignIata})`
                : ''}
            </span>
          </div>
          <div className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-300">
            {activeDetails?.airlineName ? `${activeDetails.airlineName} · ` : ''}
            {activeDetails?.aircraftModel ||
              flight.aircraftType ||
              'Aéronef ADS-B'}
            {activeDetails?.registration || flight.registration
              ? ` · ${activeDetails?.registration || flight.registration}`
              : ''}
          </div>
        </div>
        {activeDetails?.flightPhaseLabel && (
          <span className="shrink-0 text-[11px] font-semibold text-blue-700 dark:text-sky-300">
            {activeDetails.flightPhaseLabel}
          </span>
        )}
      </div>

      {activeDetails?.photoUrl && !photoFailed && (
        <img
          src={activeDetails.photoUrl}
          alt={`Photographie de l’appareil ${flight.callsign}`}
          referrerPolicy="no-referrer"
          onError={() => setPhotoFailed(true)}
          className="h-28 w-full rounded-lg border border-blue-200/80 bg-slate-900 object-cover dark:border-blue-900/60"
        />
      )}

      {/* Route origin -> destination & exact times */}
      {isLoadingDetails && !activeDetails ? (
        <div className="space-y-1.5 rounded-lg border border-blue-200/70 bg-white/80 p-2.5 dark:border-blue-900/60 dark:bg-slate-900/70">
          <div className="h-3.5 w-2/5 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
          <div className="h-3 w-4/5 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
        </div>
      ) : hasRoute && activeDetails?.origin && activeDetails?.destination ? (
        <div className="space-y-2 rounded-lg border border-blue-200/70 bg-white/85 p-2.5 dark:border-blue-900/60 dark:bg-slate-900/80">
          <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Départ
              </div>
              <div className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                {activeDetails.origin.iataCode || activeDetails.origin.icaoCode}
              </div>
              <div className="truncate text-[11px] font-medium text-slate-700 dark:text-slate-200">
                {activeDetails.origin.municipality || activeDetails.origin.name}
              </div>
              <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                {activeDetails.origin.name}
              </div>
              <div className="mt-1 font-mono text-xs font-bold text-blue-700 tabular-nums dark:text-sky-300">
                {formatStopTime(activeDetails.estimatedDepartureMs)}
              </div>
            </div>

            <div className="flex flex-col items-center pt-2 text-center">
              <span className="font-mono text-[10px] font-semibold text-slate-700 tabular-nums dark:text-slate-200">
                {formatFlightDurationFr(activeDetails.totalDurationMinutes)}
              </span>
              <span className="text-xs text-slate-400">→</span>
              {activeDetails.distanceTotalKm !== null && (
                <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                  {activeDetails.distanceTotalKm.toLocaleString('fr-FR')} km
                </span>
              )}
            </div>

            <div className="min-w-0 text-right">
              <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Arrivée
              </div>
              <div className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                {activeDetails.destination.iataCode ||
                  activeDetails.destination.icaoCode}
              </div>
              <div className="truncate text-[11px] font-medium text-slate-700 dark:text-slate-200">
                {activeDetails.destination.municipality ||
                  activeDetails.destination.name}
              </div>
              <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                {activeDetails.destination.name}
              </div>
              <div className="mt-1 font-mono text-xs font-bold text-rose-700 tabular-nums dark:text-rose-300">
                {formatStopTime(activeDetails.estimatedArrivalMs)}
              </div>
            </div>
          </div>

          {activeDetails.progressPercent !== null && (
            <div className="space-y-1 pt-0.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all dark:bg-sky-400"
                  style={{ width: `${activeDetails.progressPercent}%` }}
                />
              </div>
              <div className="flex justify-between font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                <span>
                  {activeDetails.distanceFlownKm ?? 0} km parcourus (
                  {activeDetails.progressPercent} %)
                </span>
                <span>{activeDetails.distanceRemainingKm ?? 0} km restants</span>
              </div>
            </div>
          )}
        </div>
      ) : activeDetails ? (
        <div className="rounded-lg border border-blue-200/70 bg-white/80 px-2.5 py-2 text-[11px] text-slate-600 dark:border-blue-900/60 dark:bg-slate-900/70 dark:text-slate-300">
          <div>Plan de vol départ/arrivée non publié pour cet indicatif.</div>
          {(activeDetails.registeredOwner || activeDetails.countryName) && (
            <div className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
              {[activeDetails.registeredOwner, activeDetails.countryName]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
        </div>
      ) : null}

      <div className="grid grid-cols-3 gap-2 border-t border-blue-200/70 pt-2.5 text-xs dark:border-blue-900/60">
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Vitesse
          </div>
          <div className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {flight.speedKmh !== null ? `${flight.speedKmh} km/h` : '—'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Altitude
          </div>
          <div className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {flight.onGround
              ? 'Au sol'
              : flight.altitudeMeters !== null
                ? `${flight.altitudeMeters.toLocaleString('fr-FR')} m`
                : '—'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Cap
          </div>
          <div className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {flight.heading !== null ? `${flight.heading}°` : '—'}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-blue-200/70 pt-2.5 dark:border-blue-900/60">
        {onZoomTo2D && (
          <button
            type="button"
            onClick={onZoomTo2D}
            className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            <Maximize2 className="h-3.5 w-3.5 text-blue-700 dark:text-sky-300" aria-hidden="true" />
            <span>Vue 2D proche</span>
          </button>
        )}
        {hasRoute && onFitRoute && activeDetails && (
          <button
            type="button"
            onClick={() => onFitRoute(activeDetails)}
            className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            <Route className="h-3.5 w-3.5 text-blue-700 dark:text-sky-300" aria-hidden="true" />
            <span>Trajet complet</span>
          </button>
        )}
        {onOpenCamera && (
          <button
            type="button"
            onClick={() => onOpenCamera(flight, activeDetails)}
            className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-sky-900/60 whitespace-nowrap"
          >
            <Video className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300" aria-hidden="true" />
            <span>Caméra direct</span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleFollow}
          className={`flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
            isFollowing
              ? 'bg-sky-600 text-white hover:bg-sky-700'
              : 'bg-blue-700 text-white hover:bg-blue-800'
          }`}
        >
          <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isFollowing ? 'Suivi actif' : 'Suivre en direct'}</span>
        </button>
      </div>

      <div className="flex items-center justify-between border-t border-blue-200/70 pt-2 font-mono text-[11px] text-slate-600 tabular-nums dark:border-blue-900/60 dark:text-slate-300">
        <span>
          {formatCoordDecimal(flight.lat)}, {formatCoordDecimal(flight.lng)}
        </span>
        {flight.verticalRateFpm !== null && flight.verticalRateFpm !== 0 && (
          <span>
            {flight.verticalRateFpm > 0 ? '+' : ''}
            {flight.verticalRateFpm} ft/min
          </span>
        )}
      </div>
    </div>
  );
}

function SelectedTrainTelemetry({
  train,
  isFollowing,
  onToggleFollow,
  onOpenCamera,
}: {
  train: TrainRadarItem;
  isFollowing: boolean;
  onToggleFollow: () => void;
  onOpenCamera?: (train: TrainRadarItem) => void;
}) {
  const stops = train.routePoints ?? [];

  return (
    <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 dark:border-emerald-900/70 dark:bg-emerald-950/30">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <TrainFront
              className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400"
              aria-hidden="true"
            />
            <span className="truncate">
              {train.categoryLabel} · {train.lineName}
            </span>
          </div>
          {(train.origin || train.destination) && (
            <div className="mt-0.5 truncate text-xs text-slate-700 dark:text-slate-300">
              {train.origin} → {train.destination}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {onOpenCamera && (
            <button
              type="button"
              onClick={() => onOpenCamera(train)}
              className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-50 dark:border-emerald-700 dark:bg-slate-800 dark:text-emerald-200 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <Video className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              <span>Caméra</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleFollow}
            className={`flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              isFollowing
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-emerald-700 text-white hover:bg-emerald-800'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isFollowing ? 'Suivi actif' : 'Suivre'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 border-t border-emerald-200/70 pt-2.5 text-xs dark:border-emerald-900/60">
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Vitesse
          </div>
          <div className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {train.speedKmh !== null ? `${train.speedKmh} km/h` : '—'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Ponctualité
          </div>
          <div
            className={`font-semibold tabular-nums ${
              train.delayMinutes >= 5
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {train.delayMinutes > 0 ? `+${train.delayMinutes} min` : 'À l’heure'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Prochain arrêt
          </div>
          <div className="truncate font-medium text-slate-900 dark:text-slate-100">
            {train.nextStop || '—'}
          </div>
        </div>
      </div>

      {stops.length >= 2 && (
        <div className="border-t border-emerald-200/70 pt-2 dark:border-emerald-900/60">
          <div className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Trajet &amp; gares ({stops.length})
          </div>
          <ul className="max-h-36 space-y-1 overflow-y-auto pr-1 text-[11px]">
            {stops.map((stop, idx) => (
              <li
                key={`${stop.name}-${idx}`}
                className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300"
              >
                <span className="truncate">
                  {stop.name === train.nextStop ? (
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      ● {stop.name}
                    </strong>
                  ) : (
                    stop.name
                  )}
                </span>
                <span className="shrink-0 font-mono text-slate-500 tabular-nums dark:text-slate-400">
                  {formatStopTime(stop.depMs ?? stop.arrMs)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function RadarPanel({
  center,
  mode,
  radiusKm,
  effectiveRadiusKm,
  flights,
  trains,
  cameras,
  cameraRegions,
  isLoading,
  error,
  lastUpdatedAt,
  selectedVehicleKey,
  followingVehicleKey,
  selectedFlightDetails = null,
  isLoadingFlightDetails = false,
  onModeChange,
  onRadiusChange,
  onRefresh,
  onSelectFlight,
  onSelectTrain,
  onSelectCamera,
  onToggleFollowVehicle,
  onZoomToFlight2D,
  onFitFlightRoute,
  onExpandCamera,
  onOpenAirportCameraForFlight,
  onOpenTrainCamera,
  onJumpToRegion,
}: RadarPanelProps) {
  const [cameraFilter, setCameraFilter] = useState<
    'all' | 'airport' | 'train' | 'road'
  >('all');
  const showFlights = mode === 'all' || mode === 'flights';
  const showTrains = mode === 'all' || mode === 'trains';
  const showCameras = mode === 'all' || mode === 'cameras';

  const airportCamCount = cameras.filter((c) => c.cameraType === 'airport').length;
  const trainCamCount = cameras.filter((c) => c.cameraType === 'train').length;
  const roadCamCount = cameras.filter(
    (c) => (c.cameraType ?? 'road') === 'road'
  ).length;
  const filteredCameras = cameras.filter((c) => {
    if (cameraFilter === 'all') return true;
    return (c.cameraType ?? 'road') === cameraFilter;
  });

  const selectedCamera = selectedVehicleKey?.startsWith('cam:')
    ? cameras.find((c) => `cam:${c.id}` === selectedVehicleKey) ?? null
    : null;

  const activeKey = followingVehicleKey ?? selectedVehicleKey;
  const selectedFlight = activeKey?.startsWith('flight:')
    ? flights.find((f) => `flight:${f.id}` === activeKey) ?? null
    : null;
  const selectedTrain = activeKey?.startsWith('train:')
    ? trains.find((t) => `train:${t.id}` === activeKey) ?? null
    : null;

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Radar en direct &amp; trajectoires
            </h2>
            <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
              Auto 10 s · Rayon {effectiveRadiusKm} km · MàJ{' '}
              {formatTimeHHMMSS(lastUpdatedAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            aria-label="Actualiser le radar"
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                isLoading
                  ? 'animate-spin text-blue-700 dark:text-blue-400'
                  : ''
              }`}
              aria-hidden="true"
            />
            <span>Actualiser</span>
          </button>
        </div>

        {/* Mode selector */}
        <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {(
            [
              { id: 'all', label: 'Tous' },
              { id: 'flights', label: `Vols (${flights.length})` },
              { id: 'trains', label: `Trains (${trains.length})` },
              { id: 'cameras', label: `Cam (${cameras.length})` },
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
                    ? 'bg-white font-semibold text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Radius selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-500 dark:text-slate-400">
              Couverture radar
            </span>
            <span className="text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
              {radiusKm === 'auto'
                ? `Synchronisé à la carte (${effectiveRadiusKm} km)`
                : `${radiusKm} km fixes`}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {RADAR_RADIUS_OPTIONS.map((opt) => {
              const active = radiusKm === opt.value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => onRadiusChange(opt.value)}
                  className={`h-7 rounded-md px-1.5 text-[11px] font-medium transition-colors tabular-nums whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm font-semibold dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {selectedFlight && (
        <SelectedFlightTelemetry
          flight={selectedFlight}
          details={selectedFlightDetails}
          isLoadingDetails={isLoadingFlightDetails}
          isFollowing={followingVehicleKey === `flight:${selectedFlight.id}`}
          onToggleFollow={() =>
            onToggleFollowVehicle(`flight:${selectedFlight.id}`)
          }
          onZoomTo2D={
            onZoomToFlight2D
              ? () => onZoomToFlight2D(selectedFlight)
              : undefined
          }
          onFitRoute={onFitFlightRoute}
          onOpenCamera={onOpenAirportCameraForFlight}
        />
      )}

      {selectedTrain && (
        <SelectedTrainTelemetry
          train={selectedTrain}
          isFollowing={followingVehicleKey === `train:${selectedTrain.id}`}
          onToggleFollow={() =>
            onToggleFollowVehicle(`train:${selectedTrain.id}`)
          }
          onOpenCamera={onOpenTrainCamera}
        />
      )}

      {selectedCamera && (
        <LiveCameraPreview
          key={selectedCamera.id}
          camera={selectedCamera}
          onExpand={onExpandCamera}
        />
      )}

      {/* Flights section */}
      {showFlights && (
        <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Vols en direct (ADS-B)
            </span>
            <span className="text-slate-500 tabular-nums dark:text-slate-400">
              {flights.length} appareil{flights.length > 1 ? 's' : ''}
            </span>
          </div>

          {isLoading && flights.length === 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {[1, 2, 3].map((n) => (
                <div key={n} className="space-y-2 py-3">
                  <div className="h-3.5 w-2/5 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-3 w-3/4 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                </div>
              ))}
            </div>
          ) : flights.length === 0 ? (
            <div className="py-4 text-xs text-slate-500 dark:text-slate-400">
              Aucun vol détecté dans cette zone. Déplacez ou dézoomez la carte
              pour balayer un secteur plus large.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {flights.slice(0, 50).map((flight) => {
                const dist = haversineDistanceMeters(center, {
                  lat: flight.lat,
                  lng: flight.lng,
                });
                const key = `flight:${flight.id}`;
                const isSelected = activeKey === key;
                const isFollowing = followingVehicleKey === key;
                return (
                  <li
                    key={flight.id}
                    className={`py-2.5 ${
                      isSelected
                        ? '-mx-2 rounded-lg bg-blue-50/70 px-2 dark:bg-blue-950/40'
                        : ''
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectFlight(flight)}
                        className="group flex min-w-0 flex-1 items-start gap-2.5 text-left"
                      >
                        <Plane
                          className="mt-0.5 h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-semibold text-slate-900 group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-blue-400">
                              {flight.callsign}
                              {flight.aircraftType
                                ? ` · ${flight.aircraftType}`
                                : ''}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
                              {flight.speedKmh !== null
                                ? `${flight.speedKmh} km/h`
                                : '—'}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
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
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleFollowVehicle(key)}
                        title={
                          isFollowing
                            ? 'Arrêter le suivi'
                            : 'Suivre la trajectoire'
                        }
                        aria-label={`Suivre le vol ${flight.callsign}`}
                        className={`flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors ${
                          isFollowing
                            ? 'border-sky-600 bg-sky-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-blue-300'
                        }`}
                      >
                        <Crosshair className="h-3 w-3" aria-hidden="true" />
                        <span>{isFollowing ? 'Suivi' : 'Suivre'}</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Trains section */}
      {showTrains && (
        <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Trains en circulation
            </span>
            <span className="text-slate-500 tabular-nums dark:text-slate-400">
              {trains.length} suivi{trains.length > 1 ? 's' : ''}
            </span>
          </div>

          {isLoading && trains.length === 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {[1, 2].map((n) => (
                <div key={n} className="space-y-2 py-3">
                  <div className="h-3.5 w-1/2 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-3 w-3/4 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                </div>
              ))}
            </div>
          ) : trains.length === 0 ? (
            <div className="py-4 text-xs text-slate-500 dark:text-slate-400">
              Aucun train en direct détecté dans ce secteur (données temps réel
              SNCF en France et réseau ferré Finlande).
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {trains.slice(0, 40).map((train) => {
                const dist = haversineDistanceMeters(center, {
                  lat: train.lat,
                  lng: train.lng,
                });
                const key = `train:${train.id}`;
                const isSelected = activeKey === key;
                const isFollowing = followingVehicleKey === key;
                return (
                  <li
                    key={train.id}
                    className={`py-2.5 ${
                      isSelected
                        ? '-mx-2 rounded-lg bg-emerald-50/60 px-2 dark:bg-emerald-950/40'
                        : ''
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectTrain(train)}
                        className="group flex min-w-0 flex-1 items-start gap-2.5 text-left"
                      >
                        <TrainFront
                          className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-semibold text-slate-900 group-hover:text-emerald-700 dark:text-slate-100 dark:group-hover:text-emerald-400">
                              {train.categoryLabel} · {train.lineName}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
                              {train.speedKmh !== null
                                ? `${train.speedKmh} km/h`
                                : '—'}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-300">
                            {train.origin && train.destination
                              ? `${train.origin} → ${train.destination}`
                              : `Train n° ${train.trainNumber}`}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            <span>{formatDistance(dist)}</span>
                            {train.nextStop && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="max-w-[140px] truncate">
                                  Prochain : {train.nextStop}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                train.delayMinutes >= 5
                                  ? 'font-medium text-amber-700 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }
                            >
                              {train.delayMinutes > 0
                                ? `+${train.delayMinutes} min`
                                : 'À l’heure'}
                            </span>
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleFollowVehicle(key)}
                        title={
                          isFollowing
                            ? 'Arrêter le suivi'
                            : 'Suivre le trajet en direct'
                        }
                        aria-label={`Suivre le train ${train.lineName}`}
                        className={`flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors ${
                          isFollowing
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-emerald-300'
                        }`}
                      >
                        <Crosshair className="h-3 w-3" aria-hidden="true" />
                        <span>{isFollowing ? 'Suivi' : 'Suivre'}</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Live Cameras section (Airports, Trains, Roads) */}
      {showCameras && (
        <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Caméras en direct (Avions · Trains · Routes)
            </span>
            <span className="text-slate-500 tabular-nums dark:text-slate-400">
              {filteredCameras.length} caméra{filteredCameras.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="mb-2.5 grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                { id: 'all', label: `Toutes (${cameras.length})` },
                { id: 'airport', label: `Avions (${airportCamCount})` },
                { id: 'train', label: `Trains (${trainCamCount})` },
                { id: 'road', label: `Routes (${roadCamCount})` },
              ] as const
            ).map((tab) => {
              const active = cameraFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCameraFilter(tab.id)}
                  className={`h-7 rounded-md px-1 text-[10px] font-medium transition-colors tabular-nums whitespace-nowrap ${
                    active
                      ? 'bg-white font-semibold text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {cameraRegions.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {cameraRegions.map((reg) => (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => onJumpToRegion(reg)}
                  className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-blue-400 whitespace-nowrap"
                >
                  {reg.label}
                </button>
              ))}
            </div>
          )}

          {isLoading && cameras.length === 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {[1, 2].map((n) => (
                <div key={n} className="space-y-2 py-3">
                  <div className="h-3.5 w-1/2 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-3 w-3/4 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                </div>
              ))}
            </div>
          ) : filteredCameras.length === 0 ? (
            <div className="py-3 text-xs text-slate-500 dark:text-slate-400">
              Aucune caméra dans cette catégorie pour le secteur affiché. Essayez un autre filtre ou une zone ci-dessus.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredCameras.slice(0, 40).map((cam) => {
                const dist = haversineDistanceMeters(center, {
                  lat: cam.lat,
                  lng: cam.lng,
                });
                const isSelected = selectedVehicleKey === `cam:${cam.id}`;
                const camType = cam.cameraType ?? 'road';
                const CamIcon =
                  camType === 'airport'
                    ? Plane
                    : camType === 'train'
                      ? TrainFront
                      : Camera;
                const iconColor =
                  camType === 'airport'
                    ? 'text-sky-600 dark:text-sky-400'
                    : camType === 'train'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-violet-700 dark:text-violet-400';
                const selectedBg =
                  camType === 'airport'
                    ? 'bg-sky-50/70 dark:bg-sky-950/40'
                    : camType === 'train'
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/40'
                      : 'bg-violet-50/60 dark:bg-violet-950/40';

                return (
                  <li
                    key={cam.id}
                    className={`py-2.5 ${
                      isSelected ? `-mx-2 rounded-lg px-2 ${selectedBg}` : ''
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectCamera(cam)}
                        className="group flex min-w-0 flex-1 items-start gap-2.5 text-left"
                      >
                        <CamIcon
                          className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-semibold text-slate-900 group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-sky-400">
                              {cam.name}
                            </span>
                            <span className="shrink-0 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                              {formatDistance(dist)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {cam.embedUrl && (
                              <span className="font-semibold text-rose-600 dark:text-rose-400">
                                Direct vidéo ·
                              </span>
                            )}
                            <span className="truncate">
                              {cam.roadInfo || cam.region} · {cam.source}
                            </span>
                          </div>
                        </div>
                      </button>
                      {onExpandCamera && (
                        <button
                          type="button"
                          onClick={() => onExpandCamera(cam)}
                          aria-label={`Regarder ${cam.name} en grand`}
                          title="Regarder en grand"
                          className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-sky-400"
                        >
                          <Video className="h-3 w-3" aria-hidden="true" />
                          <span>Voir</span>
                        </button>
                      )}
                    </div>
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
