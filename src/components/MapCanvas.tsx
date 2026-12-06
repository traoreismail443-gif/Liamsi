import React, { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Box,
  Camera,
  Compass,
  Crosshair,
  Layers,
  LocateFixed,
  Maximize2,
  Minus,
  Moon,
  Navigation,
  Plane,
  Plus,
  Radar,
  Route,
  Sun,
  TrafficCone,
  TrainFront,
  Video,
  X,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import type {
  FlightRadarItem,
  FlightRouteDetails,
  LatLngPoint,
  MapLayerType,
  PlaceSummary,
  RoadAlertItem,
  RoadCameraItem,
  SavedLocation,
  TrainRadarItem,
  TransitStopPin,
} from '../types/location';
import {
  describeGpsAccuracyFr,
  formatCoordDecimal,
  formatPriceLevelFr,
  formatRelativeTimeFr,
  haversineDistanceMeters,
  ROAD_ALERT_CATEGORIES,
} from '../utils/geo';
import { AccuracyCircle } from './AccuracyCircle';
import { Aircraft2DSprite } from './Aircraft2DSprite';
import { CameraMediaPlayer } from './CameraStreamViewer';
import {
  MapViewportController,
  type CameraTarget,
} from './MapViewportController';
import { RadarTrajectoryOverlay } from './RadarTrajectoryOverlay';
import { TrafficLayerOverlay } from './TrafficLayerOverlay';
import { TransitLayerOverlay } from './TransitLayerOverlay';

interface MapCanvasProps {
  initialCenter: LatLngPoint;
  userLocation: LatLngPoint | null;
  userAccuracy: number;
  userHeading: number | null;
  userSpeedKmh?: number | null;
  userAddress?: string | null;
  isWatchingGps: boolean;
  followUserGps?: boolean;
  inspectedPoint: LatLngPoint | null;
  inspectedTitle?: string;
  selectedPlace: PlaceSummary | null;
  nearbyPlaces: PlaceSummary[];
  roadAlerts: RoadAlertItem[];
  selectedAlertId: string | null;
  flights: FlightRadarItem[];
  trains: TrainRadarItem[];
  cameras: RoadCameraItem[];
  flightTrails: Record<string, LatLngPoint[]>;
  selectedVehicleKey: string | null;
  followingVehicleKey: string | null;
  selectedFlightDetails?: FlightRouteDetails | null;
  isLoadingFlightDetails?: boolean;
  savedLocations: SavedLocation[];
  showSavedOnMap: boolean;
  routeOrigin: LatLngPoint | null;
  routeDestination: LatLngPoint | null;
  transitStopPins?: TransitStopPin[];
  focusedStepLocation: LatLngPoint | null;
  pickingEndpoint: 'origin' | 'destination' | null;
  cameraTarget: CameraTarget | null;
  mapLayer: MapLayerType;
  showTraffic: boolean;
  showTransitLayer: boolean;
  radarEnabled: boolean;
  onMapLayerChange: (layer: MapLayerType) => void;
  onToggleTraffic: () => void;
  onToggleTransitLayer: () => void;
  onToggleRadar: () => void;
  onSwitchTo3D: () => void;
  onMapClick: (coords: LatLngPoint, placeId?: string | null) => void;
  onSelectNearbyPlace: (place: PlaceSummary) => void;
  onSelectAlert: (alert: RoadAlertItem) => void;
  onSelectFlight: (flight: FlightRadarItem) => void;
  onSelectTrain: (train: TrainRadarItem) => void;
  onSelectCamera: (camera: RoadCameraItem) => void;
  onSelectSavedLocation: (saved: SavedLocation) => void;
  onToggleFollowVehicle: (vehicleKey: string) => void;
  onZoomToFlight2D?: (flight: FlightRadarItem) => void;
  onFitFlightRoute?: (details: FlightRouteDetails) => void;
  onExpandCamera?: (camera: RoadCameraItem) => void;
  onOpenAirportCameraForFlight?: (
    flight: FlightRadarItem,
    details: FlightRouteDetails | null
  ) => void;
  onOpenTrainCamera?: (train: TrainRadarItem) => void;
  onStopFollow: () => void;
  onPauseGpsFollow?: () => void;
  onRouteFromGps?: () => void;
  onExploreTransitNearby?: () => void;
  onViewportChange?: (viewport: {
    center: LatLngPoint;
    radiusKm: number;
  }) => void;
  onLocateUser: () => void;
  isLocating: boolean;
  children?: React.ReactNode;
}

function MapViewportWatcher({
  onViewportChange,
  onZoomChange,
  onUserDragStart,
}: {
  onViewportChange?: (viewport: {
    center: LatLngPoint;
    radiusKm: number;
  }) => void;
  onZoomChange?: (zoom: number) => void;
  onUserDragStart?: () => void;
}) {
  const map = useMap();
  const lastReportRef = useRef<string>('');
  const lastZoomRef = useRef<number>(11);

  useEffect(() => {
    if (!map) return;

    const emitZoom = () => {
      if (!onZoomChange) return;
      const rawZoom = map.getZoom();
      if (typeof rawZoom !== 'number') return;
      const quantized = Math.round(rawZoom * 2) / 2;
      if (lastZoomRef.current === quantized) return;
      lastZoomRef.current = quantized;
      onZoomChange(quantized);
    };

    const emitViewport = () => {
      if (!onViewportChange) return;
      const center = map.getCenter();
      if (!center) return;
      const centerPt: LatLngPoint = {
        lat: center.lat(),
        lng: center.lng(),
      };
      let radiusKm = 160;
      const bounds = map.getBounds();
      if (bounds) {
        const ne = bounds.getNorthEast();
        const halfDiagMeters = haversineDistanceMeters(centerPt, {
          lat: ne.lat(),
          lng: ne.lng(),
        });
        radiusKm = Math.min(Math.max(Math.round(halfDiagMeters / 1000), 30), 450);
      }
      const key = `${centerPt.lat.toFixed(2)},${centerPt.lng.toFixed(2)},${Math.round(radiusKm / 10)}`;
      if (lastReportRef.current === key) return;
      lastReportRef.current = key;
      onViewportChange({ center: centerPt, radiusKm });
    };

    emitZoom();
    emitViewport();
    const idleListener = map.addListener('idle', emitViewport);
    const zoomListener = map.addListener('zoom_changed', emitZoom);
    const dragListener = map.addListener('dragstart', () => {
      onUserDragStart?.();
    });

    return () => {
      idleListener.remove();
      zoomListener.remove();
      dragListener.remove();
    };
  }, [map, onUserDragStart, onViewportChange, onZoomChange]);

  return null;
}

function CustomMapControls({
  mapLayer,
  isDark,
  showTraffic,
  showTransitLayer,
  radarEnabled,
  onMapLayerChange,
  onToggleTheme,
  onToggleTraffic,
  onToggleTransitLayer,
  onToggleRadar,
  onSwitchTo3D,
  onLocateUser,
  isLocating,
  isWatchingGps,
  followUserGps,
}: {
  mapLayer: MapLayerType;
  isDark: boolean;
  showTraffic: boolean;
  showTransitLayer: boolean;
  radarEnabled: boolean;
  onMapLayerChange: (layer: MapLayerType) => void;
  onToggleTheme: () => void;
  onToggleTraffic: () => void;
  onToggleTransitLayer: () => void;
  onToggleRadar: () => void;
  onSwitchTo3D: () => void;
  onLocateUser: () => void;
  isLocating: boolean;
  isWatchingGps: boolean;
  followUserGps?: boolean;
}) {
  const map = useMap();
  const [layersOpen, setLayersOpen] = useState(false);

  const handleZoomIn = useCallback(() => {
    if (!map) return;
    const z = map.getZoom() ?? 12;
    map.setZoom(Math.min(z + 1, 21));
  }, [map]);

  const handleZoomOut = useCallback(() => {
    if (!map) return;
    const z = map.getZoom() ?? 12;
    map.setZoom(Math.max(z - 1, 2));
  }, [map]);

  const layerLabels: Array<{ id: MapLayerType; label: string }> = [
    { id: 'roadmap', label: 'Plan' },
    { id: 'satellite', label: 'Satellite' },
    { id: 'hybrid', label: 'Hybride' },
    { id: 'terrain', label: 'Relief' },
  ];

  return (
    <div className="pointer-events-none absolute right-4 top-4 bottom-6 z-10 flex flex-col items-end justify-between">
      {/* Top-right layer and map theme controls */}
      <div className="pointer-events-auto relative flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2">
        <div className="flex max-w-full items-center overflow-x-auto rounded-lg border border-slate-200 bg-white/95 shadow-sm backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95">
          <button
            type="button"
            onClick={() => setLayersOpen((o) => !o)}
            aria-label="Changer le fond de carte"
            aria-expanded={layersOpen}
            className="flex h-10 items-center gap-1.5 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Layers
              className="h-4 w-4 text-slate-500 dark:text-slate-400"
              aria-hidden="true"
            />
            <span>
              {layerLabels.find((l) => l.id === mapLayer)?.label ?? 'Plan'}
            </span>
          </button>
          <div
            className="h-5 w-px bg-slate-200 dark:bg-slate-700"
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={onToggleTransitLayer}
            aria-label="Afficher le réseau de transports en commun"
            aria-pressed={showTransitLayer}
            className={`flex h-10 items-center gap-1.5 px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 whitespace-nowrap ${
              showTransitLayer
                ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <TrainFront className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Transports</span>
          </button>
          <div
            className="h-5 w-px bg-slate-200 dark:bg-slate-700"
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={onToggleTraffic}
            aria-label="Afficher le trafic routier en direct"
            aria-pressed={showTraffic}
            className={`flex h-10 items-center gap-1.5 px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 whitespace-nowrap ${
              showTraffic
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <TrafficCone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Trafic</span>
          </button>
          <div
            className="h-5 w-px bg-slate-200 dark:bg-slate-700"
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={onToggleRadar}
            aria-label="Afficher le radar avions et trains en direct"
            aria-pressed={radarEnabled}
            className={`flex h-10 items-center gap-1.5 px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 whitespace-nowrap ${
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
            onClick={onSwitchTo3D}
            aria-label="Passer en vue 3D photoréaliste"
            className="flex h-10 items-center gap-1.5 px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 dark:text-blue-400 dark:hover:bg-blue-950/50 whitespace-nowrap"
          >
            <Box className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Vue 3D</span>
          </button>
          <div
            className="h-5 w-px bg-slate-200 dark:bg-slate-700"
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              isDark ? 'Passer en mode clair' : 'Passer en mode sombre'
            }
            title={isDark ? 'Mode clair' : 'Mode sombre'}
            className="flex h-10 w-10 items-center justify-center text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            {isDark ? (
              <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {layersOpen && (
          <div className="w-40 rounded-lg border border-slate-200 bg-white p-1 shadow-md dark:border-slate-700 dark:bg-slate-900">
            {layerLabels.map((layer) => (
              <button
                key={layer.id}
                type="button"
                onClick={() => {
                  onMapLayerChange(layer.id);
                  setLayersOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs font-medium transition-colors ${
                  mapLayer === layer.id
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                    : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <span>{layer.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bottom-right GPS recenter and zoom controls */}
      <div className="pointer-events-auto flex flex-col items-end gap-2">
        <button
          type="button"
          onClick={onLocateUser}
          disabled={isLocating}
          aria-label="Recentrer sur ma position GPS"
          title={
            isWatchingGps
              ? followUserGps
                ? 'Suivi GPS actif — recentrer'
                : 'Suivi GPS en pause — cliquer pour recentrer'
              : 'Ma position'
          }
          className={`flex h-11 w-11 items-center justify-center rounded-lg border shadow-sm backdrop-blur-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-60 ${
            isWatchingGps && followUserGps !== false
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

        <div className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white/95 shadow-sm backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95">
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Zoomer"
            className="flex h-10 w-11 items-center justify-center text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
          </button>
          <div
            className="h-px w-full bg-slate-200 dark:bg-slate-700"
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Dézoomer"
            className="flex h-10 w-11 items-center justify-center text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Minus className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function UserLocationMarker({
  location,
  accuracy,
  heading,
  speedKmh,
  address,
  isWatching,
  isLocating,
  onRouteFromGps,
  onExploreTransitNearby,
}: {
  location: LatLngPoint;
  accuracy: number;
  heading: number | null;
  speedKmh?: number | null;
  address?: string | null;
  isWatching: boolean;
  isLocating: boolean;
  onRouteFromGps?: () => void;
  onExploreTransitNearby?: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);
  const accDesc = describeGpsAccuracyFr(accuracy);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={location}
        title={`Ma position GPS (± ${Math.round(accuracy)} m)`}
        onClick={() => setOpen((v) => !v)}
        zIndex={60}
      >
        <div
          className="relative flex h-10 w-10 items-center justify-center"
          aria-label="Ma position GPS"
        >
          {(isWatching || isLocating) && (
            <span className="pointer-events-none absolute h-8 w-8 rounded-full bg-blue-500/35 motion-safe:animate-ping" />
          )}
          {heading !== null && (
            <div
              className="pointer-events-none absolute inset-0 flex items-start justify-center"
              style={{ transform: `rotate(${heading}deg)` }}
            >
              <div className="h-0 w-0 border-x-[6px] border-b-[11px] border-x-transparent border-b-blue-600/90 drop-shadow-xs" />
            </div>
          )}
          <div className="relative flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-blue-600 shadow-md ring-2 ring-blue-600/25">
            <div className="h-1.5 w-1.5 rounded-full bg-white" />
          </div>
        </div>
      </AdvancedMarker>

      {open && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={270}
          onCloseClick={() => setOpen(false)}
        >
          <div className="space-y-2 bg-white p-0.5 text-slate-900">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">
                Ma position actuelle
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                ± {Math.round(accuracy)} m ({accDesc.label})
              </span>
            </div>
            {address && (
              <div className="text-xs font-medium leading-snug text-slate-700">
                {address}
              </div>
            )}
            <div className="font-mono text-[11px] text-slate-500 tabular-nums">
              {formatCoordDecimal(location.lat)}, {formatCoordDecimal(location.lng)}
              {speedKmh != null && speedKmh > 0 ? ` · ${speedKmh} km/h` : ''}
            </div>
            {(onRouteFromGps || onExploreTransitNearby) && (
              <div className="flex items-center gap-1.5 pt-0.5">
                {onRouteFromGps && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onRouteFromGps();
                    }}
                    className="flex h-7 flex-1 items-center justify-center gap-1 rounded bg-blue-700 px-2 text-[11px] font-semibold text-white hover:bg-blue-800"
                  >
                    <Navigation className="h-3 w-3" aria-hidden="true" />
                    <span>Partir d’ici</span>
                  </button>
                )}
                {onExploreTransitNearby && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onExploreTransitNearby();
                    }}
                    className="flex h-7 flex-1 items-center justify-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <TrainFront className="h-3 w-3 text-blue-700" aria-hidden="true" />
                    <span>Transports</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function TransitStopMarker({ pin }: { pin: TransitStopPin }) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  const actionLabel =
    pin.kind === 'board'
      ? 'Montée'
      : pin.kind === 'transfer'
        ? 'Correspondance'
        : 'Descente';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={pin.location}
        title={`${pin.name} · ${pin.lineShortName}`}
        onClick={() => setOpen((v) => !v)}
        zIndex={54}
      >
        <div className="flex flex-col items-center">
          <div
            className="flex h-6 min-w-6 items-center justify-center rounded-md border-2 border-white px-1.5 text-[10px] font-bold shadow-md"
            style={{
              backgroundColor: pin.lineColor,
              color: pin.lineTextColor,
            }}
          >
            {pin.lineShortName}
          </div>
          <div
            className="h-2 w-2 -mt-1 rotate-45 border-r-2 border-b-2 border-white"
            style={{ backgroundColor: pin.lineColor }}
          />
        </div>
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={250}
          onCloseClick={() => setOpen(false)}
        >
          <div className="space-y-1.5 bg-white p-0.5 text-slate-900">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-500">
                {actionLabel}
              </span>
              {pin.timeText && (
                <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                  {pin.timeText}
                </span>
              )}
            </div>
            <div className="text-xs font-bold leading-snug text-slate-900">
              {pin.name}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
              <span
                className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold leading-none"
                style={{
                  backgroundColor: pin.lineColor,
                  color: pin.lineTextColor,
                }}
              >
                {pin.lineShortName}
              </span>
              <span>{pin.vehicleName}</span>
              {pin.headsign && <span>→ {pin.headsign}</span>}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function SelectedPlaceMarker({ place }: { place: PlaceSummary }) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(true);
  const priceLabel = formatPriceLevelFr(place.priceLevel);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={place.location}
        title={place.displayName}
        onClick={() => setOpen((v) => !v)}
        zIndex={50}
      >
        <Pin
          background="#1d4ed8"
          borderColor="#1e3a8a"
          glyphColor="#ffffff"
          scale={1.15}
        />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={270}
          onCloseClick={() => setOpen(false)}
        >
          <div className="space-y-1.5 bg-white p-0.5 text-slate-900">
            {place.photoUrl && (
              <img
                src={place.photoUrl}
                alt={place.displayName}
                referrerPolicy="no-referrer"
                className="h-24 w-60 rounded border border-slate-200 bg-slate-100 object-cover"
              />
            )}
            <div className="text-sm font-semibold leading-snug text-slate-900">
              {place.displayName}
            </div>
            {(place.primaryTypeDisplayName ||
              place.rating != null ||
              place.isOpenNow != null ||
              priceLabel) && (
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-600 tabular-nums">
                {place.primaryTypeDisplayName && (
                  <span>{place.primaryTypeDisplayName}</span>
                )}
                {place.rating != null && (
                  <span>
                    · {place.rating.toFixed(1).replace('.', ',')} ★
                    {place.userRatingCount ? ` (${place.userRatingCount})` : ''}
                  </span>
                )}
                {priceLabel && <span>· {priceLabel}</span>}
                {place.isOpenNow != null && (
                  <span
                    className={
                      place.isOpenNow
                        ? 'font-medium text-emerald-700'
                        : 'font-medium text-red-700'
                    }
                  >
                    · {place.isOpenNow ? 'Ouvert' : 'Fermé'}
                  </span>
                )}
              </div>
            )}
            {place.formattedAddress && (
              <div className="text-xs text-slate-600">
                {place.formattedAddress}
              </div>
            )}
            {place.nationalPhoneNumber && (
              <div className="text-[11px] font-medium text-blue-700 tabular-nums">
                {place.nationalPhoneNumber}
              </div>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function RoadAlertMarker({
  alert,
  isSelected,
  onSelect,
}: {
  alert: RoadAlertItem;
  isSelected: boolean;
  onSelect: (alert: RoadAlertItem) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const cat =
    ROAD_ALERT_CATEGORIES.find((c) => c.id === alert.category) ??
    ROAD_ALERT_CATEGORIES[0];

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: alert.lat, lng: alert.lng }}
        title={`${cat.label} — ${alert.description}`}
        onClick={() => onSelect(alert)}
        zIndex={isSelected ? 52 : 35}
      >
        <Pin
          background={cat.markerBg}
          borderColor={cat.markerBorder}
          glyphColor="#ffffff"
          glyphText={cat.shortLabel}
          scale={isSelected ? 1.15 : 0.95}
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={250}>
          <div className="bg-white p-0.5 text-slate-900">
            <div className="text-xs font-semibold text-slate-900">
              {cat.label} · {formatRelativeTimeFr(alert.createdAtMs)}
            </div>
            <div className="mt-1 text-xs leading-snug text-slate-600">
              {alert.description}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function formatClockTimeFr(ms: number | null | undefined): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatFlightDurationFr(totalMinutes: number | null | undefined): string {
  if (!totalMinutes || totalMinutes <= 0) return '—';
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

function FlightRadarMarker({
  flight,
  mapZoom,
  isDarkSurface,
  isSelected,
  isFollowing,
  details,
  isLoadingDetails,
  onSelect,
  onToggleFollow,
  onZoomToFlight2D,
  onFitFlightRoute,
  onOpenCamera,
}: {
  flight: FlightRadarItem;
  mapZoom: number;
  isDarkSurface: boolean;
  isSelected: boolean;
  isFollowing: boolean;
  details: FlightRouteDetails | null;
  isLoadingDetails: boolean;
  onSelect: (flight: FlightRadarItem) => void;
  onToggleFollow: (vehicleKey: string) => void;
  onZoomToFlight2D?: (flight: FlightRadarItem) => void;
  onFitFlightRoute?: (details: FlightRouteDetails) => void;
  onOpenCamera?: (
    flight: FlightRadarItem,
    details: FlightRouteDetails | null
  ) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [photoFailed, setPhotoFailed] = useState(false);
  const vehicleKey = `flight:${flight.id}`;

  useEffect(() => {
    setPhotoFailed(false);
  }, [flight.id, details?.photoUrl]);

  const activeDetails =
    details && details.id === flight.id ? details : null;
  const hasRoute = Boolean(
    activeDetails?.routeMatchesTrack &&
      activeDetails.origin &&
      activeDetails.destination
  );

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: flight.lat, lng: flight.lng }}
        title={`Vol ${flight.callsign}${flight.aircraftType ? ` (${flight.aircraftType})` : ''}`}
        onClick={() => onSelect(flight)}
        zIndex={isFollowing ? 58 : isSelected ? 54 : 38}
      >
        <div className="relative flex translate-y-1/2 items-center justify-center">
          <Aircraft2DSprite
            aircraftType={flight.aircraftType}
            heading={flight.heading}
            altitudeMeters={flight.altitudeMeters}
            onGround={flight.onGround}
            zoom={mapZoom}
            isSelected={isSelected}
            isFollowing={isFollowing}
            isDarkSurface={isDarkSurface}
          />
          {(isSelected || isFollowing || mapZoom >= 12) && (
            <div className="pointer-events-none absolute top-full left-1/2 mt-1 -translate-x-1/2 rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white shadow-sm whitespace-nowrap tabular-nums">
              <span>{flight.callsign}</span>
              {mapZoom >= 13 && flight.aircraftType && (
                <span className="ml-1 text-sky-300">{flight.aircraftType}</span>
              )}
            </div>
          )}
        </div>
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={315}>
          <div className="space-y-2.5 bg-white p-0.5 text-slate-900">
            {/* Header */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <span>{flight.callsign}</span>
                  {activeDetails?.callsignIata &&
                    activeDetails.callsignIata !== flight.callsign && (
                      <span className="font-mono text-[11px] font-semibold text-blue-700">
                        ({activeDetails.callsignIata})
                      </span>
                    )}
                </div>
                <div className="truncate text-[11px] text-slate-600">
                  {activeDetails?.airlineName
                    ? `${activeDetails.airlineName} · `
                    : ''}
                  {activeDetails?.aircraftModel ||
                    flight.aircraftType ||
                    'Aéronef ADS-B'}
                  {activeDetails?.registration || flight.registration
                    ? ` · ${activeDetails?.registration || flight.registration}`
                    : ''}
                </div>
              </div>
              {activeDetails?.flightPhaseLabel && (
                <span className="shrink-0 text-[10px] font-semibold text-blue-700">
                  {activeDetails.flightPhaseLabel}
                </span>
              )}
            </div>

            {/* Aircraft Photo */}
            {activeDetails?.photoUrl && !photoFailed && (
              <img
                src={activeDetails.photoUrl}
                alt={`Appareil ${flight.callsign}`}
                referrerPolicy="no-referrer"
                onError={() => setPhotoFailed(true)}
                className="h-24 w-full rounded border border-slate-200 bg-slate-100 object-cover"
              />
            )}

            {/* Departure -> Arrival & Exact Estimated Times */}
            {isLoadingDetails && !activeDetails ? (
              <div className="space-y-1.5 rounded-md border border-slate-200 bg-slate-50 p-2">
                <div className="h-3 w-1/2 animate-pulse rounded bg-slate-200" />
                <div className="h-2.5 w-4/5 animate-pulse rounded bg-slate-200" />
              </div>
            ) : hasRoute &&
              activeDetails?.origin &&
              activeDetails?.destination ? (
              <div className="space-y-1.5 rounded-md border border-slate-200 bg-slate-50 p-2">
                <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                      Départ
                    </div>
                    <div className="font-mono text-xs font-bold text-slate-900">
                      {activeDetails.origin.iataCode ||
                        activeDetails.origin.icaoCode}
                    </div>
                    <div className="truncate text-[10px] text-slate-600">
                      {activeDetails.origin.municipality ||
                        activeDetails.origin.name}
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-bold text-blue-700 tabular-nums">
                      {formatClockTimeFr(activeDetails.estimatedDepartureMs)}
                    </div>
                  </div>

                  <div className="flex flex-col items-center pt-1 text-center">
                    <span className="font-mono text-[10px] font-semibold text-slate-700 tabular-nums">
                      {formatFlightDurationFr(activeDetails.totalDurationMinutes)}
                    </span>
                    <span className="text-xs text-slate-400">→</span>
                    {activeDetails.distanceTotalKm !== null && (
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                        {activeDetails.distanceTotalKm.toLocaleString('fr-FR')} km
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 text-right">
                    <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                      Arrivée
                    </div>
                    <div className="font-mono text-xs font-bold text-slate-900">
                      {activeDetails.destination.iataCode ||
                        activeDetails.destination.icaoCode}
                    </div>
                    <div className="truncate text-[10px] text-slate-600">
                      {activeDetails.destination.municipality ||
                        activeDetails.destination.name}
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-bold text-rose-700 tabular-nums">
                      {formatClockTimeFr(activeDetails.estimatedArrivalMs)}
                    </div>
                  </div>
                </div>

                {activeDetails.progressPercent !== null && (
                  <div className="space-y-1 pt-0.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-blue-600 transition-all"
                        style={{ width: `${activeDetails.progressPercent}%` }}
                      />
                    </div>
                    <div className="flex justify-between font-mono text-[10px] text-slate-500 tabular-nums">
                      <span>
                        {activeDetails.distanceFlownKm ?? 0} km parcourus
                      </span>
                      <span>
                        {activeDetails.distanceRemainingKm ?? 0} km restants
                      </span>
                    </div>
                  </div>
                )}
              </div>
            ) : activeDetails ? (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-600">
                <div>Plan de vol départ/arrivée non publié pour cet indicatif.</div>
                {(activeDetails.registeredOwner || activeDetails.countryName) && (
                  <div className="mt-0.5 truncate text-[10px] text-slate-500">
                    {[activeDetails.registeredOwner, activeDetails.countryName]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
              </div>
            ) : null}

            {/* Live ADS-B telemetry */}
            <div className="flex items-center justify-between border-t border-slate-100 pt-1.5 font-mono text-[11px] text-slate-600 tabular-nums">
              <span>
                {flight.onGround
                  ? 'Au sol'
                  : flight.altitudeMeters !== null
                    ? `Alt. ${flight.altitudeMeters.toLocaleString('fr-FR')} m`
                    : 'En vol'}
              </span>
              <span>
                {flight.speedKmh !== null ? `${flight.speedKmh} km/h` : '—'}
              </span>
              <span>
                {flight.heading !== null ? `Cap ${flight.heading}°` : '—'}
              </span>
            </div>

            {/* Action buttons */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {onZoomToFlight2D && (
                <button
                  type="button"
                  onClick={() => onZoomToFlight2D(flight)}
                  className="flex h-7 flex-1 items-center justify-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap"
                >
                  <Maximize2 className="h-3 w-3 text-blue-700" aria-hidden="true" />
                  <span>Vue 2D proche</span>
                </button>
              )}
              {hasRoute && onFitFlightRoute && activeDetails && (
                <button
                  type="button"
                  onClick={() => onFitFlightRoute(activeDetails)}
                  className="flex h-7 items-center justify-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap"
                >
                  <Route className="h-3 w-3 text-blue-700" aria-hidden="true" />
                  <span>Trajet</span>
                </button>
              )}
              {onOpenCamera && (
                <button
                  type="button"
                  onClick={() => onOpenCamera(flight, activeDetails)}
                  className="flex h-7 items-center justify-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 text-[11px] font-semibold text-sky-800 transition-colors hover:bg-sky-100 whitespace-nowrap"
                >
                  <Video className="h-3 w-3 text-sky-700" aria-hidden="true" />
                  <span>Caméra direct</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onToggleFollow(vehicleKey)}
                className={`flex h-7 flex-1 items-center justify-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  isFollowing
                    ? 'bg-sky-600 text-white hover:bg-sky-700'
                    : 'bg-blue-700 text-white hover:bg-blue-800'
                }`}
              >
                <Crosshair className="h-3 w-3" aria-hidden="true" />
                <span>{isFollowing ? 'Suivi actif' : 'Suivre'}</span>
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function TrainRadarMarker({
  train,
  isSelected,
  isFollowing,
  onSelect,
  onToggleFollow,
  onOpenCamera,
}: {
  train: TrainRadarItem;
  isSelected: boolean;
  isFollowing: boolean;
  onSelect: (train: TrainRadarItem) => void;
  onToggleFollow: (vehicleKey: string) => void;
  onOpenCamera?: (train: TrainRadarItem) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const isDelayed = train.delayMinutes >= 5;
  const vehicleKey = `train:${train.id}`;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: train.lat, lng: train.lng }}
        title={`${train.categoryLabel} ${train.lineName}`}
        onClick={() => onSelect(train)}
        zIndex={isFollowing ? 57 : isSelected ? 53 : 36}
      >
        <div className="relative flex flex-col items-center">
          <div
            className={`relative flex h-7 w-7 items-center justify-center rounded-md shadow-sm transition-transform ${
              isFollowing
                ? 'scale-115 bg-emerald-500 text-white ring-2 ring-white'
                : isSelected
                  ? 'scale-110 bg-emerald-700 text-white ring-2 ring-white'
                  : isDelayed
                    ? 'bg-amber-600/95 text-white ring-1 ring-white'
                    : 'bg-emerald-700/95 text-white ring-1 ring-white'
            }`}
          >
            <TrainFront className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          {(isSelected || isFollowing) && (
            <span className="mt-0.5 rounded bg-emerald-950/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white shadow-sm whitespace-nowrap">
              {train.categoryLabel} {train.trainNumber}
            </span>
          )}
        </div>
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={275}>
          <div className="space-y-1.5 bg-white p-0.5 text-slate-900">
            <div className="text-xs font-semibold text-slate-900">
              {train.categoryLabel} · {train.lineName}
            </div>
            {(train.origin || train.destination) && (
              <div className="text-xs text-slate-700">
                {train.origin} → {train.destination}
              </div>
            )}
            <div className="text-[11px] text-slate-500 tabular-nums">
              {train.speedKmh !== null ? `${train.speedKmh} km/h · ` : ''}
              {train.delayMinutes > 0
                ? `Retard +${train.delayMinutes} min`
                : 'À l’heure'}
              {train.nextStop ? ` · Prochain : ${train.nextStop}` : ''}
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              {onOpenCamera && (
                <button
                  type="button"
                  onClick={() => onOpenCamera(train)}
                  className="flex h-7 items-center justify-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 whitespace-nowrap"
                >
                  <Video className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                  <span>Caméra direct</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onToggleFollow(vehicleKey)}
                className={`flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  isFollowing
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-emerald-700 text-white hover:bg-emerald-800'
                }`}
              >
                <Crosshair className="h-3 w-3" aria-hidden="true" />
                <span>
                  {isFollowing ? 'Suivi actif' : 'Suivre'}
                </span>
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function CameraRadarMarker({
  camera,
  isSelected,
  onSelect,
  onExpand,
}: {
  camera: RoadCameraItem;
  isSelected: boolean;
  onSelect: (camera: RoadCameraItem) => void;
  onExpand?: (camera: RoadCameraItem) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const camType = camera.cameraType ?? 'road';
  const isLiveStream = Boolean(camera.embedUrl || camera.videoUrl);

  const markerStyle =
    camType === 'airport'
      ? isSelected
        ? 'scale-115 bg-sky-700 text-white ring-2 ring-white'
        : 'bg-sky-600/95 text-white ring-2 ring-white'
      : camType === 'train'
        ? isSelected
          ? 'scale-115 bg-emerald-700 text-white ring-2 ring-white'
          : 'bg-emerald-600/95 text-white ring-2 ring-white'
        : isSelected
          ? 'scale-110 bg-violet-700 text-white ring-2 ring-white'
          : 'bg-violet-600/95 text-white ring-1 ring-white';

  const MarkerIcon =
    camType === 'airport'
      ? Plane
      : camType === 'train'
        ? TrainFront
        : Camera;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: camera.lat, lng: camera.lng }}
        title={`${
          camType === 'airport'
            ? 'Caméra aéroport'
            : camType === 'train'
              ? 'Caméra ferroviaire'
              : 'Caméra routière'
        } · ${camera.name}`}
        onClick={() => onSelect(camera)}
        zIndex={isSelected ? 55 : camType !== 'road' ? 42 : 37}
      >
        <div className="relative flex flex-col items-center">
          <div
            className={`relative flex h-7 w-7 items-center justify-center rounded-full shadow-md transition-transform ${markerStyle}`}
          >
            <MarkerIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {isLiveStream && (
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-white bg-rose-500" />
            )}
          </div>
          {(camType === 'airport' || camType === 'train') && (
            <span className="mt-0.5 rounded bg-slate-900/85 px-1 py-0.5 text-[9px] font-semibold text-white shadow-xs whitespace-nowrap">
              {camera.airportCode ||
                (camType === 'train' ? 'Railcam' : 'Caméra')}
            </span>
          )}
        </div>
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={340}>
          <div className="w-[300px] space-y-2 bg-white p-0.5 text-slate-900">
            <div>
              <div className="text-xs font-bold leading-snug text-slate-900">
                {camera.name}
              </div>
              {(camera.roadInfo || camera.region) && (
                <div className="text-[11px] text-slate-600">
                  {camera.roadInfo || camera.region}
                  {camera.direction ? ` · ${camera.direction}` : ''}
                </div>
              )}
            </div>
            <CameraMediaPlayer
              camera={camera}
              variant="compact"
              onExpand={onExpand}
            />
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function MapCanvas({
  initialCenter,
  userLocation,
  userAccuracy,
  userHeading,
  userSpeedKmh,
  userAddress,
  isWatchingGps,
  followUserGps,
  inspectedPoint,
  inspectedTitle,
  selectedPlace,
  nearbyPlaces,
  roadAlerts,
  selectedAlertId,
  flights,
  trains,
  cameras,
  flightTrails,
  selectedVehicleKey,
  followingVehicleKey,
  selectedFlightDetails = null,
  isLoadingFlightDetails = false,
  savedLocations,
  showSavedOnMap,
  routeOrigin,
  routeDestination,
  transitStopPins = [],
  focusedStepLocation,
  pickingEndpoint,
  cameraTarget,
  mapLayer,
  showTraffic,
  showTransitLayer,
  radarEnabled,
  onMapLayerChange,
  onToggleTraffic,
  onToggleTransitLayer,
  onToggleRadar,
  onSwitchTo3D,
  onMapClick,
  onSelectNearbyPlace,
  onSelectAlert,
  onSelectFlight,
  onSelectTrain,
  onSelectCamera,
  onSelectSavedLocation,
  onToggleFollowVehicle,
  onZoomToFlight2D,
  onFitFlightRoute,
  onExpandCamera,
  onOpenAirportCameraForFlight,
  onOpenTrainCamera,
  onStopFollow,
  onPauseGpsFollow,
  onRouteFromGps,
  onExploreTransitNearby,
  onViewportChange,
  onLocateUser,
  isLocating,
  children,
}: MapCanvasProps) {
  const { isDark, toggleTheme } = useTheme();
  const [mapZoom, setMapZoom] = useState<number>(11);
  const isDarkSurface =
    isDark || mapLayer === 'satellite' || mapLayer === 'hybrid';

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

  const handleUserDragStart = useCallback(() => {
    onStopFollow();
    onPauseGpsFollow?.();
  }, [onPauseGpsFollow, onStopFollow]);

  return (
    <div className="relative h-full w-full min-h-[360px] bg-slate-100 dark:bg-slate-950">
      <GoogleMap
        defaultCenter={initialCenter}
        defaultZoom={11}
        mapId="DEMO_MAP_ID"
        mapTypeId={mapLayer}
        colorScheme={isDark ? 'DARK' : 'LIGHT'}
        gestureHandling="greedy"
        disableDefaultUI={true}
        clickableIcons={true}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        onClick={(ev) => {
          if (ev.detail.placeId) {
            ev.stop();
          }
          if (ev.detail.latLng) {
            onMapClick(
              {
                lat: ev.detail.latLng.lat,
                lng: ev.detail.latLng.lng,
              },
              ev.detail.placeId
            );
          }
        }}
        style={{ width: '100%', height: '100%' }}
      >
        <MapViewportController target={cameraTarget} />
        <MapViewportWatcher
          onViewportChange={onViewportChange}
          onZoomChange={setMapZoom}
          onUserDragStart={handleUserDragStart}
        />
        <TrafficLayerOverlay visible={showTraffic} />
        <TransitLayerOverlay visible={showTransitLayer} />

        <RadarTrajectoryOverlay
          enabled={radarEnabled}
          flights={flights}
          trains={trains}
          flightTrails={flightTrails}
          selectedVehicleKey={followingVehicleKey ?? selectedVehicleKey}
          selectedFlightDetails={selectedFlightDetails}
          isDark={isDark}
        />

        <AccuracyCircle
          center={userLocation}
          radiusMeters={userAccuracy}
          visible={userLocation !== null}
          isDark={isDark}
        />

        {/* User live GPS marker with interactive info & directional cone */}
        {userLocation && (
          <UserLocationMarker
            location={userLocation}
            accuracy={userAccuracy}
            heading={userHeading}
            speedKmh={userSpeedKmh}
            address={userAddress}
            isWatching={isWatchingGps}
            isLocating={isLocating}
            onRouteFromGps={onRouteFromGps}
            onExploreTransitNearby={onExploreTransitNearby}
          />
        )}

        {/* Inspected map click marker */}
        {inspectedPoint && (
          <AdvancedMarker
            position={inspectedPoint}
            title={inspectedTitle ?? 'Point sélectionné'}
            zIndex={45}
          >
            <Pin
              background="#0f172a"
              borderColor="#020617"
              glyphColor="#ffffff"
              scale={1.05}
            />
          </AdvancedMarker>
        )}

        {/* Selected searched place */}
        {selectedPlace && (
          <SelectedPlaceMarker key={selectedPlace.id} place={selectedPlace} />
        )}

        {/* Nearby search markers */}
        {nearbyPlaces.map((place, index) => {
          const isSelected = selectedPlace?.id === place.id;
          if (isSelected) return null;
          return (
            <AdvancedMarker
              key={place.id}
              position={place.location}
              title={place.displayName}
              onClick={() => onSelectNearbyPlace(place)}
              zIndex={30}
            >
              <Pin
                background="#ffffff"
                borderColor="#1d4ed8"
                glyphColor="#1d4ed8"
                glyphText={String(index + 1)}
                scale={0.95}
              />
            </AdvancedMarker>
          );
        })}

        {/* Active community road alerts */}
        {roadAlerts.map((alert) => (
          <RoadAlertMarker
            key={alert.id}
            alert={alert}
            isSelected={selectedAlertId === alert.id}
            onSelect={onSelectAlert}
          />
        ))}

        {/* Live radar flights & trains */}
        {radarEnabled &&
          trains.map((train) => (
            <TrainRadarMarker
              key={train.id}
              train={train}
              isSelected={selectedVehicleKey === `train:${train.id}`}
              isFollowing={followingVehicleKey === `train:${train.id}`}
              onSelect={onSelectTrain}
              onToggleFollow={onToggleFollowVehicle}
              onOpenCamera={onOpenTrainCamera}
            />
          ))}

        {radarEnabled &&
          flights.map((flight) => {
            const key = `flight:${flight.id}`;
            const isSel = selectedVehicleKey === key;
            const isFol = followingVehicleKey === key;
            return (
              <FlightRadarMarker
                key={flight.id}
                flight={flight}
                mapZoom={mapZoom}
                isDarkSurface={isDarkSurface}
                isSelected={isSel}
                isFollowing={isFol}
                details={isSel || isFol ? selectedFlightDetails : null}
                isLoadingDetails={isSel || isFol ? isLoadingFlightDetails : false}
                onSelect={onSelectFlight}
                onToggleFollow={onToggleFollowVehicle}
                onZoomToFlight2D={onZoomToFlight2D}
                onFitFlightRoute={onFitFlightRoute}
                onOpenCamera={onOpenAirportCameraForFlight}
              />
            );
          })}

        {radarEnabled &&
          cameras.map((camera) => (
            <CameraRadarMarker
              key={camera.id}
              camera={camera}
              isSelected={selectedVehicleKey === `cam:${camera.id}`}
              onSelect={onSelectCamera}
              onExpand={onExpandCamera}
            />
          ))}

        {/* Saved locations markers */}
        {showSavedOnMap &&
          savedLocations.map((saved) => (
            <AdvancedMarker
              key={saved.id}
              position={{ lat: saved.lat, lng: saved.lng }}
              title={saved.name}
              onClick={() => onSelectSavedLocation(saved)}
              zIndex={25}
            >
              <Pin
                background="#b45309"
                borderColor="#78350f"
                glyphColor="#ffffff"
                scale={0.9}
              />
            </AdvancedMarker>
          ))}

        {/* Transit boarding / transfer / alighting stop markers */}
        {transitStopPins.map((pin) => (
          <TransitStopMarker key={pin.id} pin={pin} />
        ))}

        {/* Route origin / destination markers */}
        {routeOrigin && (
          <AdvancedMarker position={routeOrigin} title="Départ" zIndex={55}>
            <Pin
              background="#0f766e"
              borderColor="#115e59"
              glyphColor="#ffffff"
              glyphText="A"
            />
          </AdvancedMarker>
        )}

        {routeDestination && (
          <AdvancedMarker
            position={routeDestination}
            title="Arrivée"
            zIndex={55}
          >
            <Pin
              background="#be123c"
              borderColor="#881337"
              glyphColor="#ffffff"
              glyphText="B"
            />
          </AdvancedMarker>
        )}

        {focusedStepLocation && (
          <AdvancedMarker
            position={focusedStepLocation}
            title="Étape sélectionnée"
            zIndex={58}
          >
            <Pin
              background="#0284c7"
              borderColor="#0369a1"
              glyphColor="#ffffff"
              scale={0.9}
            />
          </AdvancedMarker>
        )}

        {children}
      </GoogleMap>

      {pickingEndpoint && (
        <div className="pointer-events-none absolute left-4 top-4 z-10 rounded-lg border border-blue-200 bg-white/95 px-3 py-2 text-xs font-medium text-blue-900 shadow-sm backdrop-blur-sm dark:border-blue-800 dark:bg-slate-900/95 dark:text-blue-200">
          Cliquez sur la carte pour placer{' '}
          {pickingEndpoint === 'origin' ? 'le départ (A)' : 'la destination (B)'}
        </div>
      )}

      {/* Live Vehicle Follow HUD */}
      {(followedFlight || followedTrain) && (
        <div
          className={`pointer-events-auto absolute left-4 z-10 flex max-w-[min(340px,calc(100vw-2rem))] items-center gap-3 rounded-lg border border-slate-200 bg-white/95 px-3 py-2 shadow-md backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95 ${
            pickingEndpoint ? 'top-16' : 'top-4'
          }`}
        >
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
                  ? `Suivi vol ${followedFlight.callsign}`
                  : `Suivi ${followedTrain!.categoryLabel} ${followedTrain!.lineName}`}
              </span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
              {followedFlight
                ? selectedFlightDetails?.id === followedFlight.id &&
                  selectedFlightDetails.routeMatchesTrack &&
                  selectedFlightDetails.origin &&
                  selectedFlightDetails.destination
                  ? `${selectedFlightDetails.origin.iataCode || selectedFlightDetails.origin.icaoCode} ${formatClockTimeFr(selectedFlightDetails.estimatedDepartureMs)} → ${selectedFlightDetails.destination.iataCode || selectedFlightDetails.destination.icaoCode} ${formatClockTimeFr(selectedFlightDetails.estimatedArrivalMs)} · ${followedFlight.speedKmh ?? '—'} km/h`
                  : `${followedFlight.speedKmh ?? '—'} km/h · ${
                      followedFlight.altitudeMeters != null
                        ? `${followedFlight.altitudeMeters.toLocaleString('fr-FR')} m`
                        : 'En vol'
                    } · ${formatCoordDecimal(followedFlight.lat)}, ${formatCoordDecimal(followedFlight.lng)}`
                : `${followedTrain!.speedKmh ?? '—'} km/h${
                    followedTrain!.nextStop
                      ? ` · Prochain : ${followedTrain!.nextStop}`
                      : ''
                  }`}
            </div>
          </div>
          <button
            type="button"
            onClick={onStopFollow}
            aria-label="Arrêter le suivi en direct"
            title="Arrêter le suivi"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <CustomMapControls
        mapLayer={mapLayer}
        isDark={isDark}
        showTraffic={showTraffic}
        showTransitLayer={showTransitLayer}
        radarEnabled={radarEnabled}
        onMapLayerChange={onMapLayerChange}
        onToggleTheme={toggleTheme}
        onToggleTraffic={onToggleTraffic}
        onToggleTransitLayer={onToggleTransitLayer}
        onToggleRadar={onToggleRadar}
        onSwitchTo3D={onSwitchTo3D}
        onLocateUser={onLocateUser}
        isLocating={isLocating}
        isWatchingGps={isWatchingGps}
        followUserGps={followUserGps}
      />
    </div>
  );
}
