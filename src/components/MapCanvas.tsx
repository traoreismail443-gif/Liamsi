import React, { useCallback, useState } from 'react';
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
  Layers,
  LocateFixed,
  Minus,
  Moon,
  Plane,
  Plus,
  Radar,
  Sun,
  TrafficCone,
} from 'lucide-react';
import type {
  FlightRadarItem,
  LatLngPoint,
  MapLayerType,
  PlaceSummary,
  RoadAlertItem,
  RoadCameraItem,
  SavedLocation,
  TrainRadarItem,
} from '../types/location';
import {
  formatPriceLevelFr,
  formatRelativeTimeFr,
  ROAD_ALERT_CATEGORIES,
} from '../utils/geo';
import { AccuracyCircle } from './AccuracyCircle';
import {
  MapViewportController,
  type CameraTarget,
} from './MapViewportController';
import { TrafficLayerOverlay } from './TrafficLayerOverlay';

interface MapCanvasProps {
  initialCenter: LatLngPoint;
  userLocation: LatLngPoint | null;
  userAccuracy: number;
  userHeading: number | null;
  isWatchingGps: boolean;
  inspectedPoint: LatLngPoint | null;
  inspectedTitle?: string;
  selectedPlace: PlaceSummary | null;
  nearbyPlaces: PlaceSummary[];
  roadAlerts: RoadAlertItem[];
  selectedAlertId: string | null;
  flights: FlightRadarItem[];
  trains: TrainRadarItem[];
  cameras: RoadCameraItem[];
  selectedVehicleKey: string | null;
  savedLocations: SavedLocation[];
  showSavedOnMap: boolean;
  routeOrigin: LatLngPoint | null;
  routeDestination: LatLngPoint | null;
  focusedStepLocation: LatLngPoint | null;
  pickingEndpoint: 'origin' | 'destination' | null;
  cameraTarget: CameraTarget | null;
  mapLayer: MapLayerType;
  isDarkMap: boolean;
  showTraffic: boolean;
  radarEnabled: boolean;
  onMapLayerChange: (layer: MapLayerType) => void;
  onToggleDarkMap: () => void;
  onToggleTraffic: () => void;
  onToggleRadar: () => void;
  onSwitchTo3D: () => void;
  onMapClick: (coords: LatLngPoint, placeId?: string | null) => void;
  onSelectNearbyPlace: (place: PlaceSummary) => void;
  onSelectAlert: (alert: RoadAlertItem) => void;
  onSelectFlight: (flight: FlightRadarItem) => void;
  onSelectTrain: (train: TrainRadarItem) => void;
  onSelectCamera: (camera: RoadCameraItem) => void;
  onSelectSavedLocation: (saved: SavedLocation) => void;
  onLocateUser: () => void;
  isLocating: boolean;
  children?: React.ReactNode;
}

function CustomMapControls({
  mapLayer,
  isDarkMap,
  showTraffic,
  radarEnabled,
  onMapLayerChange,
  onToggleDarkMap,
  onToggleTraffic,
  onToggleRadar,
  onSwitchTo3D,
  onLocateUser,
  isLocating,
  isWatchingGps,
}: {
  mapLayer: MapLayerType;
  isDarkMap: boolean;
  showTraffic: boolean;
  radarEnabled: boolean;
  onMapLayerChange: (layer: MapLayerType) => void;
  onToggleDarkMap: () => void;
  onToggleTraffic: () => void;
  onToggleRadar: () => void;
  onSwitchTo3D: () => void;
  onLocateUser: () => void;
  isLocating: boolean;
  isWatchingGps: boolean;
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
        <div className="flex max-w-full items-center overflow-x-auto rounded-lg border border-slate-200 bg-white/95 shadow-sm backdrop-blur-sm">
          <button
            type="button"
            onClick={() => setLayersOpen((o) => !o)}
            aria-label="Changer le fond de carte"
            aria-expanded={layersOpen}
            className="flex h-10 items-center gap-1.5 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 whitespace-nowrap"
          >
            <Layers className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <span>
              {layerLabels.find((l) => l.id === mapLayer)?.label ?? 'Plan'}
            </span>
          </button>
          <div className="h-5 w-px bg-slate-200" aria-hidden="true" />
          <button
            type="button"
            onClick={onToggleTraffic}
            aria-label="Afficher le trafic routier en direct"
            aria-pressed={showTraffic}
            className={`flex h-10 items-center gap-1.5 px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 whitespace-nowrap ${
              showTraffic
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            <TrafficCone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Trafic</span>
          </button>
          <div className="h-5 w-px bg-slate-200" aria-hidden="true" />
          <button
            type="button"
            onClick={onToggleRadar}
            aria-label="Afficher le radar avions et trains en direct"
            aria-pressed={radarEnabled}
            className={`flex h-10 items-center gap-1.5 px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 whitespace-nowrap ${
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
            onClick={onSwitchTo3D}
            aria-label="Passer en vue 3D photoréaliste"
            className="flex h-10 items-center gap-1.5 px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 whitespace-nowrap"
          >
            <Box className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Vue 3D</span>
          </button>
          <div className="h-5 w-px bg-slate-200" aria-hidden="true" />
          <button
            type="button"
            onClick={onToggleDarkMap}
            aria-label={
              isDarkMap
                ? 'Passer la carte en mode clair'
                : 'Passer la carte en mode sombre'
            }
            title={isDarkMap ? 'Carte claire' : 'Carte sombre'}
            className="flex h-10 w-10 items-center justify-center text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
          >
            {isDarkMap ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {layersOpen && (
          <div className="w-40 rounded-lg border border-slate-200 bg-white p-1 shadow-md">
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
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-700 hover:bg-slate-50'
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
          title={isWatchingGps ? 'Suivi GPS actif — recentrer' : 'Ma position'}
          className={`flex h-11 w-11 items-center justify-center rounded-lg border shadow-sm backdrop-blur-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-60 ${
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

        <div className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white/95 shadow-sm backdrop-blur-sm">
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Zoomer"
            className="flex h-10 w-11 items-center justify-center text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
          >
            <Plus className="h-4 w-4" />
          </button>
          <div className="h-px w-full bg-slate-200" aria-hidden="true" />
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Dézoomer"
            className="flex h-10 w-11 items-center justify-center text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
          >
            <Minus className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function SelectedPlaceMarker({
  place,
}: {
  place: PlaceSummary;
}) {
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
          <div className="space-y-1.5 p-0.5 text-slate-900">
            {place.photoUrl && (
              <img
                src={place.photoUrl}
                alt={place.displayName}
                referrerPolicy="no-referrer"
                className="h-24 w-60 rounded border border-slate-200 bg-slate-100 object-cover"
              />
            )}
            <div className="text-sm font-semibold leading-snug">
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
          <div className="p-0.5 text-slate-900">
            <div className="text-xs font-semibold">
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

function FlightRadarMarker({
  flight,
  isSelected,
  onSelect,
}: {
  flight: FlightRadarItem;
  isSelected: boolean;
  onSelect: (flight: FlightRadarItem) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const rotation = flight.heading ?? 0;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: flight.lat, lng: flight.lng }}
        title={`Vol ${flight.callsign}`}
        onClick={() => onSelect(flight)}
        zIndex={isSelected ? 54 : 38}
      >
        <div
          className={`flex h-7 w-7 items-center justify-center rounded-full shadow-sm transition-transform ${
            isSelected
              ? 'bg-blue-700 text-white ring-2 ring-white scale-110'
              : flight.onGround
                ? 'bg-slate-600/90 text-white ring-1 ring-white'
                : 'bg-blue-600/90 text-white ring-1 ring-white'
          }`}
          style={{ transform: `rotate(${rotation}deg)` }}
        >
          <Plane className="h-3.5 w-3.5 -rotate-45" aria-hidden="true" />
        </div>
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={250}>
          <div className="p-0.5 text-slate-900 space-y-1">
            <div className="text-xs font-semibold">
              {flight.callsign}
              {flight.aircraftType ? ` · ${flight.aircraftType}` : ''}
            </div>
            <div className="text-xs text-slate-600 tabular-nums">
              {flight.onGround
                ? 'Au sol'
                : flight.altitudeMeters !== null
                  ? `Alt. ${flight.altitudeMeters.toLocaleString('fr-FR')} m`
                  : 'En vol'}
              {flight.speedKmh !== null ? ` · ${flight.speedKmh} km/h` : ''}
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {flight.heading !== null ? `Cap ${flight.heading}°` : ''}
              {flight.registration ? ` · ${flight.registration}` : ''}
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
  onSelect,
}: {
  train: TrainRadarItem;
  isSelected: boolean;
  onSelect: (train: TrainRadarItem) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const isDelayed = train.delayMinutes >= 5;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: train.lat, lng: train.lng }}
        title={`${train.categoryLabel} ${train.lineName}`}
        onClick={() => onSelect(train)}
        zIndex={isSelected ? 53 : 36}
      >
        <Pin
          background={isDelayed ? '#d97706' : '#047857'}
          borderColor={isDelayed ? '#92400e' : '#064e3b'}
          glyphColor="#ffffff"
          glyphText="T"
          scale={isSelected ? 1.15 : 0.85}
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={260}>
          <div className="p-0.5 text-slate-900 space-y-1">
            <div className="text-xs font-semibold">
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
}: {
  camera: RoadCameraItem;
  isSelected: boolean;
  onSelect: (camera: RoadCameraItem) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: camera.lat, lng: camera.lng }}
        title={`Caméra routière · ${camera.name}`}
        onClick={() => onSelect(camera)}
        zIndex={isSelected ? 53 : 37}
      >
        <div
          className={`flex h-7 w-7 items-center justify-center rounded-full shadow-sm transition-transform ${
            isSelected
              ? 'bg-violet-700 text-white ring-2 ring-white scale-110'
              : 'bg-violet-600/95 text-white ring-1 ring-white'
          }`}
        >
          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
        </div>
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={260}>
          <div className="space-y-1.5 p-0.5 text-slate-900">
            <div className="text-xs font-semibold leading-snug">
              {camera.name}
            </div>
            {(camera.roadInfo || camera.region) && (
              <div className="text-[11px] text-slate-600">
                {camera.roadInfo || camera.region}
                {camera.direction ? ` · ${camera.direction}` : ''}
              </div>
            )}
            {!imgFailed ? (
              <img
                src={camera.imageUrl}
                alt={`Aperçu ${camera.name}`}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-28 w-56 rounded border border-slate-200 bg-slate-900 object-cover"
              />
            ) : (
              <div className="flex h-20 w-56 items-center justify-center rounded border border-slate-200 bg-slate-100 text-[11px] text-slate-500">
                Aperçu indisponible dans cette fenêtre
              </div>
            )}
            <div className="text-[10px] text-slate-500">{camera.source}</div>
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
  isWatchingGps,
  inspectedPoint,
  inspectedTitle,
  selectedPlace,
  nearbyPlaces,
  roadAlerts,
  selectedAlertId,
  flights,
  trains,
  cameras,
  selectedVehicleKey,
  savedLocations,
  showSavedOnMap,
  routeOrigin,
  routeDestination,
  focusedStepLocation,
  pickingEndpoint,
  cameraTarget,
  mapLayer,
  isDarkMap,
  showTraffic,
  radarEnabled,
  onMapLayerChange,
  onToggleDarkMap,
  onToggleTraffic,
  onToggleRadar,
  onSwitchTo3D,
  onMapClick,
  onSelectNearbyPlace,
  onSelectAlert,
  onSelectFlight,
  onSelectTrain,
  onSelectCamera,
  onSelectSavedLocation,
  onLocateUser,
  isLocating,
  children,
}: MapCanvasProps) {
  return (
    <div className="relative h-full w-full min-h-[360px] bg-slate-100">
      <GoogleMap
        defaultCenter={initialCenter}
        defaultZoom={13}
        mapId="DEMO_MAP_ID"
        mapTypeId={mapLayer}
        colorScheme={isDarkMap ? 'DARK' : 'LIGHT'}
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
        <TrafficLayerOverlay visible={showTraffic} />

        <AccuracyCircle
          center={userLocation}
          radiusMeters={userAccuracy}
          visible={userLocation !== null}
        />

        {/* User live GPS marker with optional directional cone */}
        {userLocation && (
          <AdvancedMarker
            position={userLocation}
            title={`Ma position GPS (± ${Math.round(userAccuracy)} m)`}
            zIndex={60}
          >
            <div
              className="relative flex h-9 w-9 items-center justify-center"
              aria-label="Ma position GPS"
            >
              {userHeading !== null && (
                <div
                  className="pointer-events-none absolute inset-0 flex items-start justify-center"
                  style={{ transform: `rotate(${userHeading}deg)` }}
                >
                  <div className="h-0 w-0 border-x-[6px] border-b-[10px] border-x-transparent border-b-blue-600/80" />
                </div>
              )}
              <div className="relative flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-blue-600 shadow-md">
                <div className="h-1.5 w-1.5 rounded-full bg-white" />
              </div>
            </div>
          </AdvancedMarker>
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
              onSelect={onSelectTrain}
            />
          ))}

        {radarEnabled &&
          flights.map((flight) => (
            <FlightRadarMarker
              key={flight.id}
              flight={flight}
              isSelected={selectedVehicleKey === `flight:${flight.id}`}
              onSelect={onSelectFlight}
            />
          ))}

        {radarEnabled &&
          cameras.map((camera) => (
            <CameraRadarMarker
              key={camera.id}
              camera={camera}
              isSelected={selectedVehicleKey === `cam:${camera.id}`}
              onSelect={onSelectCamera}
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

        {/* Route origin / destination markers */}
        {routeOrigin && (
          <AdvancedMarker
            position={routeOrigin}
            title="Départ"
            zIndex={55}
          >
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
        <div className="pointer-events-none absolute left-4 top-4 z-10 rounded-lg border border-blue-200 bg-white/95 px-3 py-2 text-xs font-medium text-blue-900 shadow-sm backdrop-blur-sm">
          Cliquez sur la carte pour placer{' '}
          {pickingEndpoint === 'origin' ? 'le départ (A)' : 'la destination (B)'}
        </div>
      )}

      <CustomMapControls
        mapLayer={mapLayer}
        isDarkMap={isDarkMap}
        showTraffic={showTraffic}
        radarEnabled={radarEnabled}
        onMapLayerChange={onMapLayerChange}
        onToggleDarkMap={onToggleDarkMap}
        onToggleTraffic={onToggleTraffic}
        onToggleRadar={onToggleRadar}
        onSwitchTo3D={onSwitchTo3D}
        onLocateUser={onLocateUser}
        isLocating={isLocating}
        isWatchingGps={isWatchingGps}
      />
    </div>
  );
}
