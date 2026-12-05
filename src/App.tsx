import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  LocateFixed,
} from 'lucide-react';
import { AlertsPanel } from './components/AlertsPanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExplorerPanel } from './components/ExplorerPanel';
import { Map3DCanvas } from './components/Map3DCanvas';
import { MapCanvas } from './components/MapCanvas';
import type { CameraTarget } from './components/MapViewportController';
import { NearbyPanel } from './components/NearbyPanel';
import { RadarPanel } from './components/RadarPanel';
import { RouteLayer } from './components/RouteLayer';
import { RoutePanel } from './components/RoutePanel';
import { SavedPanel } from './components/SavedPanel';
import { useAuth } from './hooks/useAuth';
import { useGeolocation } from './hooks/useGeolocation';
import { type CameraRegionPreset, useLiveRadar } from './hooks/useLiveRadar';
import { useNearbySearch } from './hooks/useNearbySearch';
import { usePointInspector } from './hooks/usePointInspector';
import { useRoadAlerts } from './hooks/useRoadAlerts';
import { useSavedLocations } from './hooks/useSavedLocations';
import type {
  ActiveTab,
  FlightRadarItem,
  LatLngPoint,
  MapLayerType,
  NearbyCategoryId,
  PlaceSummary,
  RadarMode,
  RoadAlertItem,
  RoadCameraItem,
  RouteEndpoint,
  RouteOptions,
  RouteResultSummary,
  RouteStepSummary,
  SavedLocation,
  TrainRadarItem,
} from './types/location';

const DEFAULT_CENTER: LatLngPoint = { lat: 48.8566, lng: 2.3522 };
const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';

const NAV_TABS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'explorer', label: 'Explorer' },
  { id: 'radar', label: 'Radar' },
  { id: 'nearby', label: 'À proximité' },
  { id: 'alerts', label: 'Alertes' },
  { id: 'route', label: 'Itinéraire' },
];

function LocationWorkspace() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('explorer');
  const [explorerSubTab, setExplorerSubTab] = useState<'explore' | 'saved'>(
    'explore'
  );
  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(true);
  const [mapLayer, setMapLayer] = useState<MapLayerType>('roadmap');
  const [isDarkMap, setIsDarkMap] = useState<boolean>(false);
  const [showTraffic, setShowTraffic] = useState<boolean>(false);
  const [radarOverlayOn, setRadarOverlayOn] = useState<boolean>(false);
  const [radarMode, setRadarMode] = useState<RadarMode>('all');
  const [radarRadiusKm, setRadarRadiusKm] = useState<number>(120);
  const [selectedVehicleKey, setSelectedVehicleKey] = useState<string | null>(
    null
  );
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');

  const [cameraTarget, setCameraTarget] = useState<CameraTarget | null>(null);
  const cameraNonceRef = useRef(0);

  const moveCamera = useCallback(
    (
      center: LatLngPoint,
      zoom?: number,
      bounds?: google.maps.LatLngBounds | null
    ) => {
      cameraNonceRef.current += 1;
      setCameraTarget({
        center,
        zoom,
        bounds,
        nonce: cameraNonceRef.current,
      });
    },
    []
  );

  // Geolocation
  const {
    location: geoLocation,
    status: geoStatus,
    errorMessage: geoError,
    isWatching,
    followUser,
    setFollowUser,
    locateOnce,
    toggleWatch,
  } = useGeolocation();

  // Auto-pan camera smoothly during continuous GPS tracking when followUser is active
  useEffect(() => {
    if (isWatching && followUser && geoLocation) {
      moveCamera(geoLocation.coords);
    }
  }, [isWatching, followUser, geoLocation, moveCamera]);

  // Auto-locate on mount only if permission was already granted
  useEffect(() => {
    if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((res) => {
          if (res.state === 'granted') {
            void locateOnce().then((data) => {
              if (data) {
                moveCamera(data.coords, 15);
              }
            });
          }
        })
        .catch(() => {
          // Ignore permissions query issues
        });
    }
  }, [locateOnce, moveCamera]);

  const handleLocateButton = useCallback(async () => {
    if (isWatching && geoLocation) {
      setFollowUser(true);
      moveCamera(geoLocation.coords, 16);
      return;
    }
    const data = await locateOnce();
    if (data) {
      moveCamera(data.coords, 16);
    } else {
      setActiveTab('explorer');
      setMobileSheetOpen(true);
    }
  }, [geoLocation, isWatching, locateOnce, moveCamera, setFollowUser]);

  // Point inspector & place details
  const {
    selectedPlace,
    isLoadingDetails,
    detailsError,
    inspectedPoint,
    loadPlaceDetails,
    loadPlaceById,
    inspectCoordinates,
    clearSelection,
  } = usePointInspector();

  // Saved locations
  const { savedLocations, isSaved, removeLocation, toggleSaveLocation } =
    useSavedLocations();

  // Firebase Auth & Real-time Road Alerts
  const {
    user,
    authReady,
    isSigningIn,
    authError,
    signInWithGoogle,
    signOutUser,
  } = useAuth();
  const {
    alerts: roadAlerts,
    isLoading: isLoadingAlerts,
    confirmationsMap,
    createAlert,
    resolveAlert,
    deleteAlert,
    loadConfirmations,
    confirmAlert,
  } = useRoadAlerts(user, authReady);
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);

  // Nearby search
  const [nearbyCategory, setNearbyCategory] =
    useState<NearbyCategoryId>('store');
  const [nearbyRadius, setNearbyRadius] = useState<number>(1000);
  const [nearbyOverrideCenter, setNearbyOverrideCenter] =
    useState<LatLngPoint | null>(null);

  const activeReferencePoint: LatLngPoint = useMemo(() => {
    if (nearbyOverrideCenter) return nearbyOverrideCenter;
    if (selectedPlace) return selectedPlace.location;
    if (inspectedPoint) return inspectedPoint.coords;
    if (geoLocation) return geoLocation.coords;
    return DEFAULT_CENTER;
  }, [nearbyOverrideCenter, selectedPlace, inspectedPoint, geoLocation]);

  const nearbyCenterLabel = useMemo(() => {
    if (nearbyOverrideCenter) return 'Point choisi';
    if (selectedPlace) return selectedPlace.displayName;
    if (inspectedPoint) return inspectedPoint.title;
    if (geoLocation) return 'Ma position GPS';
    return 'Paris (par défaut)';
  }, [nearbyOverrideCenter, selectedPlace, inspectedPoint, geoLocation]);

  const {
    places: nearbyPlaces,
    isLoading: isLoadingNearby,
    error: nearbyError,
    retry: retryNearby,
  } = useNearbySearch(
    activeReferencePoint,
    nearbyCategory,
    nearbyRadius,
    activeTab === 'nearby'
  );

  // Live Flight, Train & Road Camera Radar
  const radarEnabled = activeTab === 'radar' || radarOverlayOn;
  const {
    flights: radarFlights,
    trains: radarTrains,
    cameras: radarCameras,
    cameraRegions,
    isLoading: isLoadingRadar,
    error: radarError,
    lastUpdatedAt: radarUpdatedAt,
    refresh: refreshRadar,
  } = useLiveRadar(
    activeReferencePoint,
    radarRadiusKm,
    radarMode,
    radarEnabled
  );

  const visibleRadarFlights =
    radarMode === 'all' || radarMode === 'flights' ? radarFlights : [];
  const visibleRadarTrains =
    radarMode === 'all' || radarMode === 'trains' ? radarTrains : [];
  const visibleRadarCameras =
    radarMode === 'all' || radarMode === 'cameras' ? radarCameras : [];

  // Route state
  const [routeOrigin, setRouteOrigin] = useState<RouteEndpoint | null>(null);
  const [routeDestination, setRouteDestination] =
    useState<RouteEndpoint | null>(null);
  const [travelMode, setTravelMode] =
    useState<google.maps.TravelModeString>('DRIVING');
  const [routeOptions, setRouteOptions] = useState<RouteOptions>({
    avoidTolls: false,
    avoidHighways: false,
  });
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  const [pickingEndpoint, setPickingEndpoint] = useState<
    'origin' | 'destination' | null
  >(null);
  const [focusedStep, setFocusedStep] = useState<{
    index: number;
    location: LatLngPoint;
  } | null>(null);
  const [routeRetrySignal, setRouteRetrySignal] = useState(0);
  const [routeRecenterSignal, setRouteRecenterSignal] = useState(0);
  const [routeState, setRouteState] = useState<{
    summary: RouteResultSummary | null;
    isLoading: boolean;
    error: string | null;
  }>({
    summary: null,
    isLoading: false,
    error: null,
  });

  const handleRouteStateChange = useCallback(
    (next: {
      summary: RouteResultSummary | null;
      isLoading: boolean;
      error: string | null;
    }) => {
      setRouteState(next);
    },
    []
  );

  const handleSearchSelect = useCallback(
    (place: PlaceSummary, viewport?: google.maps.LatLngBounds | null) => {
      setNearbyOverrideCenter(null);
      void loadPlaceDetails(place);
      setActiveTab('explorer');
      if (viewport) {
        moveCamera(place.location, undefined, viewport);
      } else {
        moveCamera(place.location, 16);
      }
    },
    [loadPlaceDetails, moveCamera]
  );

  const handleMapClick = useCallback(
    (coords: LatLngPoint, placeId?: string | null) => {
      if (pickingEndpoint) {
        const coordLabel = `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;
        const nextEndpoint: RouteEndpoint = {
          label: coordLabel,
          location: coords,
          coords,
        };
        if (pickingEndpoint === 'origin') {
          setRouteOrigin(nextEndpoint);
        } else {
          setRouteDestination(nextEndpoint);
        }
        setPickingEndpoint(null);
        setSelectedRouteIndex(0);
        setFocusedStep(null);
        setMobileSheetOpen(true);
        return;
      }

      setNearbyOverrideCenter(null);
      setSelectedAlertId(null);
      setSelectedVehicleKey(null);
      if (placeId) {
        void loadPlaceById(placeId, coords);
        setActiveTab('explorer');
        setExplorerSubTab('explore');
        setMobileSheetOpen(true);
        return;
      }
      void inspectCoordinates(coords);
      if (activeTab !== 'alerts' && activeTab !== 'radar') {
        setActiveTab('explorer');
        setExplorerSubTab('explore');
      }
      setMobileSheetOpen(true);
    },
    [activeTab, inspectCoordinates, loadPlaceById, pickingEndpoint]
  );

  const handleSelectAlert = useCallback(
    (alert: RoadAlertItem) => {
      setSelectedVehicleKey(null);
      setSelectedAlertId(alert.id);
      setActiveTab('alerts');
      setMobileSheetOpen(true);
      moveCamera({ lat: alert.lat, lng: alert.lng }, 16);
      void loadConfirmations(alert.id);
    },
    [loadConfirmations, moveCamera]
  );

  const handleSelectFlight = useCallback(
    (flight: FlightRadarItem) => {
      setSelectedAlertId(null);
      setSelectedVehicleKey(`flight:${flight.id}`);
      setRadarOverlayOn(true);
      moveCamera({ lat: flight.lat, lng: flight.lng }, 11);
    },
    [moveCamera]
  );

  const handleSelectTrain = useCallback(
    (train: TrainRadarItem) => {
      setSelectedAlertId(null);
      setSelectedVehicleKey(`train:${train.id}`);
      setRadarOverlayOn(true);
      moveCamera({ lat: train.lat, lng: train.lng }, 13);
    },
    [moveCamera]
  );

  const handleSelectCamera = useCallback(
    (camera: RoadCameraItem) => {
      setSelectedAlertId(null);
      setSelectedVehicleKey(`cam:${camera.id}`);
      setRadarOverlayOn(true);
      moveCamera({ lat: camera.lat, lng: camera.lng }, 14);
    },
    [moveCamera]
  );

  const handleJumpToCameraRegion = useCallback(
    (region: CameraRegionPreset) => {
      const target = { lat: region.lat, lng: region.lng };
      setSelectedAlertId(null);
      setSelectedVehicleKey(null);
      setNearbyOverrideCenter(target);
      setRadarMode('cameras');
      setRadarOverlayOn(true);
      moveCamera(target, 11);
    },
    [moveCamera]
  );

  const handleToggleRadar = useCallback(() => {
    setRadarOverlayOn((prev) => {
      const next = !prev;
      if (!next && activeTab === 'radar') {
        setActiveTab('explorer');
      }
      return next;
    });
  }, [activeTab]);

  const handleSelectPlaceFromList = useCallback(
    (place: PlaceSummary) => {
      void loadPlaceDetails(place);
      moveCamera(place.location, 16);
      setActiveTab('explorer');
      setMobileSheetOpen(true);
    },
    [loadPlaceDetails, moveCamera]
  );

  const handleRouteTo = useCallback(
    (label: string, coords: LatLngPoint) => {
      if (!routeOrigin && geoLocation) {
        setRouteOrigin({
          label: 'Ma position GPS',
          location: geoLocation.coords,
          coords: geoLocation.coords,
        });
      }
      setRouteDestination({
        label,
        location: coords,
        coords,
      });
      setSelectedRouteIndex(0);
      setFocusedStep(null);
      setPickingEndpoint(null);
      setActiveTab('route');
      setMobileSheetOpen(true);
    },
    [geoLocation, routeOrigin]
  );

  const handleExploreNearbyAt = useCallback(
    (coords: LatLngPoint) => {
      setNearbyOverrideCenter(coords);
      setActiveTab('nearby');
      setMobileSheetOpen(true);
      moveCamera(coords, 15);
    },
    [moveCamera]
  );

  const handleSelectSaved = useCallback(
    (item: SavedLocation) => {
      setNearbyOverrideCenter(null);
      const coords = { lat: item.lat, lng: item.lng };
      if (item.placeId) {
        void loadPlaceDetails({
          id: item.placeId,
          displayName: item.name,
          formattedAddress: item.address,
          location: coords,
          primaryTypeDisplayName: item.category ?? null,
        });
      } else {
        void inspectCoordinates(coords, item.name);
      }
      moveCamera(coords, 16);
      setActiveTab('explorer');
      setExplorerSubTab('explore');
    },
    [inspectCoordinates, loadPlaceDetails, moveCamera]
  );

  const handleSwapRoute = useCallback(() => {
    setRouteOrigin(routeDestination);
    setRouteDestination(routeOrigin);
    setSelectedRouteIndex(0);
    setFocusedStep(null);
  }, [routeDestination, routeOrigin]);

  const handleUseGpsOrigin = useCallback(async () => {
    const data = geoLocation ? geoLocation : await locateOnce();
    if (!data) {
      setActiveTab('explorer');
      setMobileSheetOpen(true);
      return;
    }
    setRouteOrigin({
      label: 'Ma position GPS',
      location: data.coords,
      coords: data.coords,
    });
    setSelectedRouteIndex(0);
    setFocusedStep(null);
  }, [geoLocation, locateOnce]);

  const handleClearRoute = useCallback(() => {
    setRouteOrigin(null);
    setRouteDestination(null);
    setSelectedRouteIndex(0);
    setFocusedStep(null);
    setPickingEndpoint(null);
    setRouteState({ summary: null, isLoading: false, error: null });
  }, []);

  const handleFocusStep = useCallback(
    (step: RouteStepSummary, index: number) => {
      if (!step.startLocation) return;
      setFocusedStep({ index, location: step.startLocation });
      moveCamera(step.startLocation, 17);
    },
    [moveCamera]
  );

  const handleSelectRouteIndex = useCallback((index: number) => {
    setSelectedRouteIndex(index);
    setFocusedStep(null);
  }, []);

  const routeActive = Boolean(
    activeTab === 'route' && routeOrigin && routeDestination
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* Top Bar Contract: strictly 3 zones separated by gap-8 */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-8 border-b border-slate-200 bg-white px-4 lg:px-6 z-20">
        {/* Zone 1: Single wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('explorer');
          }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          Repère
        </a>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav
          aria-label="Navigation principale"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {NAV_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative py-1 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
                  isActive
                    ? 'text-blue-700 font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-blue-700"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => void handleLocateButton()}
            disabled={geoStatus === 'locating'}
            className="flex h-9 items-center gap-2 rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            {geoStatus === 'locating' ? (
              <Compass className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {geoStatus === 'locating' ? 'Localisation…' : 'Ma position'}
            </span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-[400px] xl:w-[420px] shrink-0 flex-col border-r border-slate-200 bg-white">
          <div className="flex-1 overflow-y-auto p-5">
            {activeTab === 'explorer' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setExplorerSubTab('explore')}
                    className={`h-8 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      explorerSubTab === 'explore'
                        ? 'bg-white text-slate-900 shadow-sm font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Position & Recherche
                  </button>
                  <button
                    type="button"
                    onClick={() => setExplorerSubTab('saved')}
                    className={`h-8 rounded-md text-xs font-medium transition-colors tabular-nums whitespace-nowrap ${
                      explorerSubTab === 'saved'
                        ? 'bg-white text-slate-900 shadow-sm font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Enregistrés ({savedLocations.length})
                  </button>
                </div>

                {explorerSubTab === 'explore' ? (
                  <ExplorerPanel
                    geoLocation={geoLocation}
                    geoStatus={geoStatus}
                    geoError={geoError}
                    isWatching={isWatching}
                    onLocateOnce={() => void handleLocateButton()}
                    onToggleWatch={toggleWatch}
                    activeCenter={activeReferencePoint}
                    selectedPlace={selectedPlace}
                    isLoadingDetails={isLoadingDetails}
                    detailsError={detailsError}
                    inspectedPoint={inspectedPoint}
                    onSearchSelect={handleSearchSelect}
                    onSelectPlaceSummary={handleSelectPlaceFromList}
                    onRouteTo={handleRouteTo}
                    onExploreNearbyAt={handleExploreNearbyAt}
                    isSaved={isSaved}
                    onToggleSave={toggleSaveLocation}
                    onClearSelection={clearSelection}
                  />
                ) : (
                  <SavedPanel
                    savedLocations={savedLocations}
                    userGps={geoLocation?.coords ?? null}
                    onSelectSaved={handleSelectSaved}
                    onRouteTo={handleRouteTo}
                    onRemoveSaved={removeLocation}
                  />
                )}
              </div>
            )}

            {activeTab === 'radar' && (
              <RadarPanel
                center={activeReferencePoint}
                mode={radarMode}
                radiusKm={radarRadiusKm}
                flights={radarFlights}
                trains={radarTrains}
                cameras={radarCameras}
                cameraRegions={cameraRegions}
                isLoading={isLoadingRadar}
                error={radarError}
                lastUpdatedAt={radarUpdatedAt}
                selectedVehicleKey={selectedVehicleKey}
                onModeChange={setRadarMode}
                onRadiusChange={setRadarRadiusKm}
                onRefresh={refreshRadar}
                onSelectFlight={handleSelectFlight}
                onSelectTrain={handleSelectTrain}
                onSelectCamera={handleSelectCamera}
                onJumpToRegion={handleJumpToCameraRegion}
              />
            )}

            {activeTab === 'nearby' && (
              <NearbyPanel
                searchCenter={activeReferencePoint}
                centerLabel={nearbyCenterLabel}
                category={nearbyCategory}
                radiusMeters={nearbyRadius}
                places={nearbyPlaces}
                isLoading={isLoadingNearby}
                error={nearbyError}
                onCategoryChange={setNearbyCategory}
                onRadiusChange={setNearbyRadius}
                onRetry={retryNearby}
                onSelectPlace={handleSelectPlaceFromList}
                onRouteTo={handleRouteTo}
                isSaved={isSaved}
                onToggleSave={toggleSaveLocation}
              />
            )}

            {activeTab === 'alerts' && (
              <AlertsPanel
                user={user}
                authReady={authReady}
                isSigningIn={isSigningIn}
                authError={authError}
                onSignIn={signInWithGoogle}
                onSignOut={signOutUser}
                alerts={roadAlerts}
                isLoadingAlerts={isLoadingAlerts}
                confirmationsMap={confirmationsMap}
                selectedAlertId={selectedAlertId}
                activeCenter={activeReferencePoint}
                userGps={geoLocation?.coords ?? null}
                onCreateAlert={createAlert}
                onResolveAlert={resolveAlert}
                onDeleteAlert={deleteAlert}
                onConfirmAlert={confirmAlert}
                onSelectAlert={handleSelectAlert}
              />
            )}

            {activeTab === 'route' && (
              <RoutePanel
                origin={routeOrigin}
                destination={routeDestination}
                travelMode={travelMode}
                routeOptions={routeOptions}
                pickingEndpoint={pickingEndpoint}
                focusedStepIndex={focusedStep?.index ?? null}
                isLocatingGps={geoStatus === 'locating'}
                userGps={geoLocation?.coords ?? null}
                biasCenter={activeReferencePoint}
                routeSummary={routeState.summary}
                isLoading={routeState.isLoading}
                error={routeState.error}
                onOriginChange={(ep) => {
                  setRouteOrigin(ep);
                  setSelectedRouteIndex(0);
                  setFocusedStep(null);
                }}
                onDestinationChange={(ep) => {
                  setRouteDestination(ep);
                  setSelectedRouteIndex(0);
                  setFocusedStep(null);
                }}
                onTogglePickEndpoint={(target) =>
                  setPickingEndpoint((prev) => (prev === target ? null : target))
                }
                onSwapEndpoints={handleSwapRoute}
                onTravelModeChange={(m) => {
                  setTravelMode(m);
                  setSelectedRouteIndex(0);
                  setFocusedStep(null);
                }}
                onRouteOptionsChange={(opts) => {
                  setRouteOptions(opts);
                  setSelectedRouteIndex(0);
                  setFocusedStep(null);
                }}
                onSelectRouteIndex={handleSelectRouteIndex}
                onFocusStep={handleFocusStep}
                onRecenterRoute={() => setRouteRecenterSignal((s) => s + 1)}
                onUseGpsOrigin={() => void handleUseGpsOrigin()}
                onClearRoute={handleClearRoute}
                onRetry={() => setRouteRetrySignal((s) => s + 1)}
              />
            )}
          </div>
        </aside>

        {/* Map Canvas Viewport */}
        <main className="relative min-h-0 flex-1">
          {viewMode === '3d' ? (
            <Map3DCanvas
              center={activeReferencePoint}
              userLocation={geoLocation?.coords ?? null}
              inspectedPoint={inspectedPoint?.coords ?? null}
              inspectedTitle={inspectedPoint?.title}
              selectedPlace={selectedPlace}
              roadAlerts={roadAlerts}
              flights={visibleRadarFlights}
              trains={visibleRadarTrains}
              cameras={visibleRadarCameras}
              routeOrigin={routeActive ? routeOrigin?.coords ?? null : null}
              routeDestination={
                routeActive ? routeDestination?.coords ?? null : null
              }
              routePath={routeActive ? routeState.summary?.pathPoints ?? [] : []}
              radarEnabled={radarEnabled}
              isWatchingGps={isWatching}
              onToggleRadar={handleToggleRadar}
              onMapClick={handleMapClick}
              onSwitchTo2D={() => setViewMode('2d')}
              onLocateUser={() => void handleLocateButton()}
              isLocating={geoStatus === 'locating'}
            />
          ) : (
            <MapCanvas
              initialCenter={DEFAULT_CENTER}
              userLocation={geoLocation?.coords ?? null}
              userAccuracy={geoLocation?.accuracy ?? 30}
              userHeading={geoLocation?.heading ?? null}
              isWatchingGps={isWatching}
              inspectedPoint={inspectedPoint?.coords ?? null}
              inspectedTitle={inspectedPoint?.title}
              selectedPlace={selectedPlace}
              nearbyPlaces={activeTab === 'nearby' ? nearbyPlaces : []}
              roadAlerts={roadAlerts}
              selectedAlertId={selectedAlertId}
              flights={visibleRadarFlights}
              trains={visibleRadarTrains}
              cameras={visibleRadarCameras}
              selectedVehicleKey={selectedVehicleKey}
              savedLocations={savedLocations}
              showSavedOnMap={
                activeTab === 'explorer' && explorerSubTab === 'saved'
              }
              routeOrigin={routeActive ? routeOrigin?.coords ?? null : null}
              routeDestination={
                routeActive ? routeDestination?.coords ?? null : null
              }
              focusedStepLocation={routeActive ? focusedStep?.location ?? null : null}
              pickingEndpoint={activeTab === 'route' ? pickingEndpoint : null}
              cameraTarget={cameraTarget}
              mapLayer={mapLayer}
              isDarkMap={isDarkMap}
              showTraffic={showTraffic}
              radarEnabled={radarEnabled}
              onMapLayerChange={setMapLayer}
              onToggleDarkMap={() => setIsDarkMap((d) => !d)}
              onToggleTraffic={() => setShowTraffic((t) => !t)}
              onToggleRadar={handleToggleRadar}
              onSwitchTo3D={() => setViewMode('3d')}
              onMapClick={handleMapClick}
              onSelectNearbyPlace={handleSelectPlaceFromList}
              onSelectAlert={handleSelectAlert}
              onSelectFlight={handleSelectFlight}
              onSelectTrain={handleSelectTrain}
              onSelectCamera={handleSelectCamera}
              onSelectSavedLocation={handleSelectSaved}
              onLocateUser={() => void handleLocateButton()}
              isLocating={geoStatus === 'locating'}
            >
              <RouteLayer
                origin={routeOrigin?.location ?? null}
                destination={routeDestination?.location ?? null}
                travelMode={travelMode}
                options={routeOptions}
                selectedIndex={selectedRouteIndex}
                onSelectRouteIndex={handleSelectRouteIndex}
                enabled={routeActive}
                retrySignal={routeRetrySignal}
                recenterSignal={routeRecenterSignal}
                onStateChange={handleRouteStateChange}
              />
            </MapCanvas>
          )}

          {/* Mobile Drawer Trigger & Expandable Sheet */}
          <div className="lg:hidden">
            {!mobileSheetOpen && (
              <button
                type="button"
                onClick={() => setMobileSheetOpen(true)}
                className="absolute bottom-5 left-4 z-20 flex h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white/95 px-4 text-xs font-semibold text-slate-900 shadow-md backdrop-blur-sm"
              >
                <ChevronUp className="h-4 w-4 text-blue-700" aria-hidden="true" />
                <span>
                  {NAV_TABS.find((t) => t.id === activeTab)?.label ?? 'Menu'}
                </span>
              </button>
            )}

            {mobileSheetOpen && (
              <div className="absolute inset-x-0 bottom-0 z-20 flex max-h-[62vh] flex-col rounded-t-2xl border-t border-slate-200 bg-white shadow-xl">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
                  <div className="flex items-center gap-1 overflow-x-auto">
                    {NAV_TABS.map((tab) => {
                      const active = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveTab(tab.id)}
                          className={`h-8 rounded-md px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-blue-50 text-blue-700 font-semibold'
                              : 'text-slate-600'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileSheetOpen(false)}
                    aria-label="Réduire le panneau"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4">
                  {activeTab === 'explorer' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                        <button
                          type="button"
                          onClick={() => setExplorerSubTab('explore')}
                          className={`h-8 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                            explorerSubTab === 'explore'
                              ? 'bg-white text-slate-900 shadow-sm font-semibold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Position & Recherche
                        </button>
                        <button
                          type="button"
                          onClick={() => setExplorerSubTab('saved')}
                          className={`h-8 rounded-md text-xs font-medium transition-colors tabular-nums whitespace-nowrap ${
                            explorerSubTab === 'saved'
                              ? 'bg-white text-slate-900 shadow-sm font-semibold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Enregistrés ({savedLocations.length})
                        </button>
                      </div>

                      {explorerSubTab === 'explore' ? (
                        <ExplorerPanel
                          geoLocation={geoLocation}
                          geoStatus={geoStatus}
                          geoError={geoError}
                          isWatching={isWatching}
                          onLocateOnce={() => void handleLocateButton()}
                          onToggleWatch={toggleWatch}
                          activeCenter={activeReferencePoint}
                          selectedPlace={selectedPlace}
                          isLoadingDetails={isLoadingDetails}
                          detailsError={detailsError}
                          inspectedPoint={inspectedPoint}
                          onSearchSelect={handleSearchSelect}
                          onSelectPlaceSummary={handleSelectPlaceFromList}
                          onRouteTo={handleRouteTo}
                          onExploreNearbyAt={handleExploreNearbyAt}
                          isSaved={isSaved}
                          onToggleSave={toggleSaveLocation}
                          onClearSelection={clearSelection}
                        />
                      ) : (
                        <SavedPanel
                          savedLocations={savedLocations}
                          userGps={geoLocation?.coords ?? null}
                          onSelectSaved={handleSelectSaved}
                          onRouteTo={handleRouteTo}
                          onRemoveSaved={removeLocation}
                        />
                      )}
                    </div>
                  )}

                  {activeTab === 'radar' && (
                    <RadarPanel
                      center={activeReferencePoint}
                      mode={radarMode}
                      radiusKm={radarRadiusKm}
                      flights={radarFlights}
                      trains={radarTrains}
                      cameras={radarCameras}
                      cameraRegions={cameraRegions}
                      isLoading={isLoadingRadar}
                      error={radarError}
                      lastUpdatedAt={radarUpdatedAt}
                      selectedVehicleKey={selectedVehicleKey}
                      onModeChange={setRadarMode}
                      onRadiusChange={setRadarRadiusKm}
                      onRefresh={refreshRadar}
                      onSelectFlight={handleSelectFlight}
                      onSelectTrain={handleSelectTrain}
                      onSelectCamera={handleSelectCamera}
                      onJumpToRegion={handleJumpToCameraRegion}
                    />
                  )}

                  {activeTab === 'nearby' && (
                    <NearbyPanel
                      searchCenter={activeReferencePoint}
                      centerLabel={nearbyCenterLabel}
                      category={nearbyCategory}
                      radiusMeters={nearbyRadius}
                      places={nearbyPlaces}
                      isLoading={isLoadingNearby}
                      error={nearbyError}
                      onCategoryChange={setNearbyCategory}
                      onRadiusChange={setNearbyRadius}
                      onRetry={retryNearby}
                      onSelectPlace={handleSelectPlaceFromList}
                      onRouteTo={handleRouteTo}
                      isSaved={isSaved}
                      onToggleSave={toggleSaveLocation}
                    />
                  )}

                  {activeTab === 'alerts' && (
                    <AlertsPanel
                      user={user}
                      authReady={authReady}
                      isSigningIn={isSigningIn}
                      authError={authError}
                      onSignIn={signInWithGoogle}
                      onSignOut={signOutUser}
                      alerts={roadAlerts}
                      isLoadingAlerts={isLoadingAlerts}
                      confirmationsMap={confirmationsMap}
                      selectedAlertId={selectedAlertId}
                      activeCenter={activeReferencePoint}
                      userGps={geoLocation?.coords ?? null}
                      onCreateAlert={createAlert}
                      onResolveAlert={resolveAlert}
                      onDeleteAlert={deleteAlert}
                      onConfirmAlert={confirmAlert}
                      onSelectAlert={handleSelectAlert}
                    />
                  )}

                  {activeTab === 'route' && (
                    <RoutePanel
                      origin={routeOrigin}
                      destination={routeDestination}
                      travelMode={travelMode}
                      routeOptions={routeOptions}
                      pickingEndpoint={pickingEndpoint}
                      focusedStepIndex={focusedStep?.index ?? null}
                      isLocatingGps={geoStatus === 'locating'}
                      userGps={geoLocation?.coords ?? null}
                      biasCenter={activeReferencePoint}
                      routeSummary={routeState.summary}
                      isLoading={routeState.isLoading}
                      error={routeState.error}
                      onOriginChange={(ep) => {
                        setRouteOrigin(ep);
                        setSelectedRouteIndex(0);
                        setFocusedStep(null);
                      }}
                      onDestinationChange={(ep) => {
                        setRouteDestination(ep);
                        setSelectedRouteIndex(0);
                        setFocusedStep(null);
                      }}
                      onTogglePickEndpoint={(target) =>
                        setPickingEndpoint((prev) =>
                          prev === target ? null : target
                        )
                      }
                      onSwapEndpoints={handleSwapRoute}
                      onTravelModeChange={(m) => {
                        setTravelMode(m);
                        setSelectedRouteIndex(0);
                        setFocusedStep(null);
                      }}
                      onRouteOptionsChange={(opts) => {
                        setRouteOptions(opts);
                        setSelectedRouteIndex(0);
                        setFocusedStep(null);
                      }}
                      onSelectRouteIndex={handleSelectRouteIndex}
                      onFocusStep={handleFocusStep}
                      onRecenterRoute={() => setRouteRecenterSignal((s) => s + 1)}
                      onUseGpsOrigin={() => void handleUseGpsOrigin()}
                      onClearRoute={handleClearRoute}
                      onRetry={() => setRouteRetrySignal((s) => s + 1)}
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-white text-slate-900">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {MAPS_API_KEY ? (
        <ErrorBoundary>
          <APIProvider
            apiKey={MAPS_API_KEY}
            libraries={['places', 'marker', 'routes', 'maps3d']}
            language="fr"
            region="FR"
          >
            <LocationWorkspace />
          </APIProvider>
        </ErrorBoundary>
      ) : (
        <div className="flex flex-1 items-center justify-center p-6 text-center">
          <div className="max-w-md space-y-2">
            <h1 className="text-lg font-semibold text-slate-900">
              Clé Google Maps Platform requise
            </h1>
            <p className="text-sm text-slate-600">
              Veuillez configurer la variable d’environnement{' '}
              <code className="font-mono text-xs">VITE_GOOGLE_MAPS_API_KEY</code>{' '}
              pour activer la carte interactive et les services de localisation.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
