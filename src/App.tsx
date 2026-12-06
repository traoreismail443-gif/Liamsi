import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  LocateFixed,
  Moon,
  Sun,
} from 'lucide-react';
import { AlertsPanel } from './components/AlertsPanel';
import { CameraTheaterModal } from './components/CameraStreamViewer';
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
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { haversineDistanceMeters } from './utils/geo';
import { useAuth } from './hooks/useAuth';
import { useFlightDetails } from './hooks/useFlightDetails';
import { useGeolocation } from './hooks/useGeolocation';
import {
  type CameraRegionPreset,
  useAnimatedRadarVehicles,
  useLiveRadar,
} from './hooks/useLiveRadar';
import { useNearbySearch } from './hooks/useNearbySearch';
import { usePointInspector } from './hooks/usePointInspector';
import { useReverseGeocode } from './hooks/useReverseGeocode';
import { useRoadAlerts } from './hooks/useRoadAlerts';
import { useRouteModeComparison } from './hooks/useRouteModeComparison';
import { useSavedLocations } from './hooks/useSavedLocations';
import type {
  ActiveTab,
  FlightRadarItem,
  FlightRouteDetails,
  LatLngPoint,
  MapLayerType,
  NearbyCategoryId,
  PlaceSummary,
  RadarMode,
  RadarRadiusOption,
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
  const { isDark, toggleTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<ActiveTab>('explorer');
  const [explorerSubTab, setExplorerSubTab] = useState<'explore' | 'saved'>(
    'explore'
  );
  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(true);
  const [mapLayer, setMapLayer] = useState<MapLayerType>('roadmap');
  const [showTraffic, setShowTraffic] = useState<boolean>(false);
  const [transitOverlayOn, setTransitOverlayOn] = useState<boolean>(false);
  const [radarOverlayOn, setRadarOverlayOn] = useState<boolean>(true);
  const [radarMode, setRadarMode] = useState<RadarMode>('all');
  const [radarRadiusKm, setRadarRadiusKm] = useState<RadarRadiusOption>('auto');
  const [selectedVehicleKey, setSelectedVehicleKey] = useState<string | null>(
    null
  );
  const [followingVehicleKey, setFollowingVehicleKey] = useState<string | null>(
    null
  );
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');
  const [theaterCamera, setTheaterCamera] = useState<RoadCameraItem | null>(null);
  const [mapViewport, setMapViewport] = useState<{
    center: LatLngPoint;
    radiusKm: number;
  } | null>(null);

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

  const { address: userAddress, isResolving: isResolvingUserAddress } =
    useReverseGeocode(geoLocation?.coords ?? null);

  // Auto-pan camera smoothly during continuous GPS tracking when followUser is active
  useEffect(() => {
    if (isWatching && followUser && geoLocation && !followingVehicleKey) {
      moveCamera(geoLocation.coords);
    }
  }, [isWatching, followUser, geoLocation, followingVehicleKey, moveCamera]);

  // Auto-locate on mount only if permission was already granted
  useEffect(() => {
    if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((res) => {
          if (res.state === 'granted') {
            void locateOnce().then((data) => {
              if (data) {
                moveCamera(data.coords, 14);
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
    setFollowingVehicleKey(null);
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

  // Live Flight, Train & Road Camera Radar across the entire map viewport
  const radarEnabled = activeTab === 'radar' || radarOverlayOn;
  const effectiveRadarCenter = useMemo(() => {
    if (radarRadiusKm === 'auto' && mapViewport) {
      return mapViewport.center;
    }
    return activeReferencePoint;
  }, [activeReferencePoint, mapViewport, radarRadiusKm]);

  const effectiveRadarRadiusKm = useMemo(() => {
    if (radarRadiusKm === 'auto') {
      return mapViewport?.radiusKm ?? 180;
    }
    return radarRadiusKm;
  }, [mapViewport, radarRadiusKm]);

  const {
    flights: radarFlights,
    trains: radarTrains,
    cameras: radarCameras,
    transportCameras,
    cameraRegions,
    flightTrails,
    isLoading: isLoadingRadar,
    error: radarError,
    lastUpdatedAt: radarUpdatedAt,
    refresh: refreshRadar,
  } = useLiveRadar(
    effectiveRadarCenter,
    effectiveRadarRadiusKm,
    radarMode,
    radarEnabled
  );

  const allTransportCameras = useMemo(() => {
    const byId = new Map<string, RoadCameraItem>();
    for (const c of transportCameras) byId.set(c.id, c);
    for (const c of radarCameras) {
      if (c.cameraType === 'airport' || c.cameraType === 'train') {
        if (!byId.has(c.id)) byId.set(c.id, c);
      }
    }
    return Array.from(byId.values());
  }, [radarCameras, transportCameras]);

  const { animatedFlights, animatedTrains } = useAnimatedRadarVehicles(
    radarFlights,
    radarTrains,
    radarEnabled
  );

  const visibleRadarFlights =
    radarMode === 'all' || radarMode === 'flights' ? animatedFlights : [];
  const visibleRadarTrains =
    radarMode === 'all' || radarMode === 'trains' ? animatedTrains : [];
  const visibleRadarCameras =
    radarMode === 'all' || radarMode === 'cameras' ? radarCameras : [];

  const activeRadarVehicleKey = followingVehicleKey ?? selectedVehicleKey;
  const activeSelectedFlight = useMemo(() => {
    if (!radarEnabled || !activeRadarVehicleKey?.startsWith('flight:')) {
      return null;
    }
    const id = activeRadarVehicleKey.slice('flight:'.length);
    return animatedFlights.find((f) => f.id === id) ?? null;
  }, [activeRadarVehicleKey, animatedFlights, radarEnabled]);

  const {
    details: selectedFlightDetails,
    isLoading: isLoadingFlightDetails,
  } = useFlightDetails(activeSelectedFlight);

  // Smooth 2D live camera follow when tracking a flight or train
  const lastFollowPanAtRef = useRef<number>(0);
  useEffect(() => {
    if (!followingVehicleKey || viewMode !== '2d') return;
    const now = Date.now();
    if (now - lastFollowPanAtRef.current < 850) return;

    let coords: LatLngPoint | null = null;
    if (followingVehicleKey.startsWith('flight:')) {
      const id = followingVehicleKey.slice('flight:'.length);
      const flight = animatedFlights.find((f) => f.id === id);
      if (flight) coords = { lat: flight.lat, lng: flight.lng };
    } else if (followingVehicleKey.startsWith('train:')) {
      const id = followingVehicleKey.slice('train:'.length);
      const train = animatedTrains.find((t) => t.id === id);
      if (train) coords = { lat: train.lat, lng: train.lng };
    }

    if (coords) {
      lastFollowPanAtRef.current = now;
      moveCamera(coords);
    }
  }, [
    animatedFlights,
    animatedTrains,
    followingVehicleKey,
    moveCamera,
    viewMode,
  ]);

  // Route state
  const [routeOrigin, setRouteOrigin] = useState<RouteEndpoint | null>(null);
  const [routeDestination, setRouteDestination] =
    useState<RouteEndpoint | null>(null);
  const [travelMode, setTravelMode] =
    useState<google.maps.TravelModeString>('DRIVING');
  const [routeOptions, setRouteOptions] = useState<RouteOptions>({
    avoidTolls: false,
    avoidHighways: false,
    transitScheduleMode: 'now',
    transitDateTime: '',
    transitPreferenceMode: 'DEFAULT',
    transitAllowedModes: [],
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
      setFollowingVehicleKey(null);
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
      setFollowingVehicleKey(null);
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
      setFollowingVehicleKey(null);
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
      setFollowingVehicleKey(null);
      setSelectedVehicleKey(`flight:${flight.id}`);
      setRadarOverlayOn(true);
      moveCamera({ lat: flight.lat, lng: flight.lng }, 10);
    },
    [moveCamera]
  );

  const handleSelectTrain = useCallback(
    (train: TrainRadarItem) => {
      setSelectedAlertId(null);
      setFollowingVehicleKey(null);
      setSelectedVehicleKey(`train:${train.id}`);
      setRadarOverlayOn(true);
      moveCamera({ lat: train.lat, lng: train.lng }, 11);
    },
    [moveCamera]
  );

  const handleSelectCamera = useCallback(
    (camera: RoadCameraItem) => {
      setSelectedAlertId(null);
      setFollowingVehicleKey(null);
      setSelectedVehicleKey(`cam:${camera.id}`);
      setRadarOverlayOn(true);
      moveCamera({ lat: camera.lat, lng: camera.lng }, 14);
    },
    [moveCamera]
  );

  const handleToggleFollowVehicle = useCallback(
    (vehicleKey: string) => {
      setSelectedAlertId(null);
      setRadarOverlayOn(true);
      setSelectedVehicleKey(vehicleKey);

      setFollowingVehicleKey((prev) => {
        if (prev === vehicleKey) return null;

        if (vehicleKey.startsWith('flight:')) {
          const id = vehicleKey.slice('flight:'.length);
          const flight = animatedFlights.find((f) => f.id === id);
          if (flight) {
            lastFollowPanAtRef.current = Date.now();
            moveCamera({ lat: flight.lat, lng: flight.lng }, 10);
          }
        } else if (vehicleKey.startsWith('train:')) {
          const id = vehicleKey.slice('train:'.length);
          const train = animatedTrains.find((t) => t.id === id);
          if (train) {
            lastFollowPanAtRef.current = Date.now();
            moveCamera({ lat: train.lat, lng: train.lng }, 12);
          }
        }
        return vehicleKey;
      });
    },
    [animatedFlights, animatedTrains, moveCamera]
  );

  const handleStopFollow = useCallback(() => {
    setFollowingVehicleKey(null);
  }, []);

  const handleZoomToFlight2D = useCallback(
    (flight: FlightRadarItem) => {
      setViewMode('2d');
      setSelectedAlertId(null);
      setFollowingVehicleKey(null);
      setFollowUser(false);
      setSelectedVehicleKey(`flight:${flight.id}`);
      setRadarOverlayOn(true);
      moveCamera({ lat: flight.lat, lng: flight.lng }, 15);
    },
    [moveCamera, setFollowUser]
  );

  const handleFitFlightRoute = useCallback(
    (details: FlightRouteDetails) => {
      if (
        !details.origin ||
        !details.destination ||
        typeof google === 'undefined'
      ) {
        return;
      }
      setViewMode('2d');
      setFollowingVehicleKey(null);
      setFollowUser(false);
      const bounds = new google.maps.LatLngBounds();
      bounds.extend({ lat: details.origin.lat, lng: details.origin.lng });
      bounds.extend({
        lat: details.destination.lat,
        lng: details.destination.lng,
      });
      if (activeSelectedFlight && activeSelectedFlight.id === details.id) {
        bounds.extend({
          lat: activeSelectedFlight.lat,
          lng: activeSelectedFlight.lng,
        });
      }
      moveCamera(
        { lat: details.origin.lat, lng: details.origin.lng },
        undefined,
        bounds
      );
    },
    [activeSelectedFlight, moveCamera, setFollowUser]
  );

  const handleJumpToCameraRegion = useCallback(
    (region: CameraRegionPreset) => {
      const target = { lat: region.lat, lng: region.lng };
      setSelectedAlertId(null);
      setFollowingVehicleKey(null);
      setNearbyOverrideCenter(target);
      setRadarMode('cameras');
      setRadarOverlayOn(true);
      moveCamera(target, 12);
      const nearestTransport = allTransportCameras.find(
        (c) => haversineDistanceMeters(target, { lat: c.lat, lng: c.lng }) < 30_000
      );
      setSelectedVehicleKey(nearestTransport ? `cam:${nearestTransport.id}` : null);
    },
    [allTransportCameras, moveCamera]
  );

  const handleOpenAirportCameraForFlight = useCallback(
    (flight: FlightRadarItem, details: FlightRouteDetails | null) => {
      const airportCams = allTransportCameras.filter(
        (c) => c.cameraType === 'airport'
      );
      if (airportCams.length === 0) {
        setRadarMode('cameras');
        setRadarOverlayOn(true);
        setActiveTab('radar');
        setMobileSheetOpen(true);
        return;
      }

      const targetCodes = [
        details?.origin?.iataCode,
        details?.destination?.iataCode,
      ]
        .filter((v): v is string => Boolean(v))
        .map((v) => v.toUpperCase());

      let matched: RoadCameraItem | undefined;
      if (targetCodes.length > 0) {
        matched =
          airportCams.find(
            (c) =>
              c.airportCode &&
              targetCodes.includes(c.airportCode.toUpperCase()) &&
              Boolean(c.embedUrl)
          ) ??
          airportCams.find(
            (c) =>
              c.airportCode && targetCodes.includes(c.airportCode.toUpperCase())
          );
      }

      if (!matched) {
        const sorted = [...airportCams].sort((a, b) => {
          const da = haversineDistanceMeters(flight, a);
          const db = haversineDistanceMeters(flight, b);
          return da - db;
        });
        matched = sorted.find((c) => Boolean(c.embedUrl)) ?? sorted[0];
      }

      if (matched) {
        setTheaterCamera(matched);
      }
    },
    [allTransportCameras]
  );

  const handleOpenTrainCamera = useCallback(
    (train: TrainRadarItem) => {
      const trainCams = allTransportCameras.filter(
        (c) => c.cameraType === 'train'
      );
      if (trainCams.length === 0) {
        setRadarMode('cameras');
        setRadarOverlayOn(true);
        setActiveTab('radar');
        setMobileSheetOpen(true);
        return;
      }

      const sorted = [...trainCams].sort(
        (a, b) =>
          haversineDistanceMeters(train, a) - haversineDistanceMeters(train, b)
      );
      setTheaterCamera(sorted[0]);
    },
    [allTransportCameras]
  );

  const handleToggleRadar = useCallback(() => {
    setRadarOverlayOn((prev) => {
      const next = !prev;
      if (!next) {
        setFollowingVehicleKey(null);
        if (activeTab === 'radar') {
          setActiveTab('explorer');
        }
      }
      return next;
    });
  }, [activeTab]);

  const handleSelectPlaceFromList = useCallback(
    (place: PlaceSummary) => {
      setFollowingVehicleKey(null);
      void loadPlaceDetails(place);
      moveCamera(place.location, 16);
      setActiveTab('explorer');
      setMobileSheetOpen(true);
    },
    [loadPlaceDetails, moveCamera]
  );

  const handleRouteTo = useCallback(
    (label: string, coords: LatLngPoint) => {
      setFollowingVehicleKey(null);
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
      setFollowingVehicleKey(null);
      setNearbyOverrideCenter(coords);
      setActiveTab('nearby');
      setMobileSheetOpen(true);
      moveCamera(coords, 15);
    },
    [moveCamera]
  );

  const handleSelectSaved = useCallback(
    (item: SavedLocation) => {
      setFollowingVehicleKey(null);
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
      label: userAddress || 'Ma position GPS',
      location: data.coords,
      coords: data.coords,
    });
    setSelectedRouteIndex(0);
    setFocusedStep(null);
  }, [geoLocation, locateOnce, userAddress]);

  const handleRouteFromGps = useCallback(async () => {
    const data = geoLocation ? geoLocation : await locateOnce();
    if (!data) {
      setActiveTab('explorer');
      setMobileSheetOpen(true);
      return;
    }
    setFollowingVehicleKey(null);
    setRouteOrigin({
      label: userAddress || 'Ma position GPS',
      location: data.coords,
      coords: data.coords,
    });
    setSelectedRouteIndex(0);
    setFocusedStep(null);
    setActiveTab('route');
    setMobileSheetOpen(true);
  }, [geoLocation, locateOnce, userAddress]);

  const handleExploreTransitNearby = useCallback(() => {
    setFollowingVehicleKey(null);
    setNearbyCategory('transit_station');
    if (geoLocation) {
      setNearbyOverrideCenter(geoLocation.coords);
      moveCamera(geoLocation.coords, 15);
    } else {
      setNearbyOverrideCenter(null);
    }
    setTransitOverlayOn(true);
    setActiveTab('nearby');
    setMobileSheetOpen(true);
  }, [geoLocation, moveCamera]);

  const handleClearRoute = useCallback(() => {
    setRouteOrigin(null);
    setRouteDestination(null);
    setSelectedRouteIndex(0);
    setFocusedStep(null);
    setPickingEndpoint(null);
    setRouteState({ summary: null, isLoading: false, error: null });
  }, []);

  const handleFocusStep = useCallback(
    (
      step: RouteStepSummary,
      index: number,
      customLoc?: LatLngPoint | null
    ) => {
      const target = customLoc ?? step.startLocation;
      if (!target) return;
      setFocusedStep({ index, location: target });
      moveCamera(target, 17);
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
  const effectiveTransitLayer =
    transitOverlayOn || (activeTab === 'route' && travelMode === 'TRANSIT');

  const routeModeComparison = useRouteModeComparison(
    routeOrigin?.location ?? null,
    routeDestination?.location ?? null,
    travelMode,
    routeOptions,
    routeState.summary,
    routeState.isLoading,
    routeState.error,
    viewMode === '2d',
    routeActive
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar Contract: strictly 3 zones separated by gap-8 */}
      <header className="z-20 flex h-14 shrink-0 items-center justify-between gap-8 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900 lg:px-6">
        {/* Zone 1: Single wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('explorer');
          }}
          className="shrink-0 whitespace-nowrap text-lg font-bold tracking-tight text-slate-900 dark:text-white"
        >
          Repère
        </a>

        {/* Zone 2: Concise single-line nav links */}
        <nav
          aria-label="Navigation principale"
          className="hidden items-center gap-6 text-sm font-medium md:flex"
        >
          {NAV_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative shrink-0 whitespace-nowrap rounded py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  isActive
                    ? 'font-semibold text-blue-700 dark:text-blue-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {tab.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-blue-700 dark:bg-blue-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={() => void handleLocateButton()}
            disabled={geoStatus === 'locating'}
            className="flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:opacity-60 dark:ring-offset-slate-900"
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
        <aside className="hidden shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:flex lg:w-[400px] xl:w-[420px]">
          <div className="flex-1 overflow-y-auto p-5">
            {activeTab === 'explorer' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setExplorerSubTab('explore')}
                    className={`h-8 whitespace-nowrap rounded-md text-xs font-medium transition-colors ${
                      explorerSubTab === 'explore'
                        ? 'bg-white font-semibold text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    Position &amp; Recherche
                  </button>
                  <button
                    type="button"
                    onClick={() => setExplorerSubTab('saved')}
                    className={`h-8 whitespace-nowrap rounded-md text-xs font-medium transition-colors tabular-nums ${
                      explorerSubTab === 'saved'
                        ? 'bg-white font-semibold text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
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
                    userAddress={userAddress}
                    isResolvingUserAddress={isResolvingUserAddress}
                    onLocateOnce={() => void handleLocateButton()}
                    onToggleWatch={toggleWatch}
                    onRouteFromGps={() => void handleRouteFromGps()}
                    onExploreTransitNearby={handleExploreTransitNearby}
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
                center={effectiveRadarCenter}
                mode={radarMode}
                radiusKm={radarRadiusKm}
                effectiveRadiusKm={effectiveRadarRadiusKm}
                flights={animatedFlights}
                trains={animatedTrains}
                cameras={radarCameras}
                cameraRegions={cameraRegions}
                isLoading={isLoadingRadar}
                error={radarError}
                lastUpdatedAt={radarUpdatedAt}
                selectedVehicleKey={selectedVehicleKey}
                followingVehicleKey={followingVehicleKey}
                selectedFlightDetails={selectedFlightDetails}
                isLoadingFlightDetails={isLoadingFlightDetails}
                onModeChange={setRadarMode}
                onRadiusChange={setRadarRadiusKm}
                onRefresh={refreshRadar}
                onSelectFlight={handleSelectFlight}
                onSelectTrain={handleSelectTrain}
                onSelectCamera={handleSelectCamera}
                onToggleFollowVehicle={handleToggleFollowVehicle}
                onZoomToFlight2D={handleZoomToFlight2D}
                onFitFlightRoute={handleFitFlightRoute}
                onExpandCamera={setTheaterCamera}
                onOpenAirportCameraForFlight={handleOpenAirportCameraForFlight}
                onOpenTrainCamera={handleOpenTrainCamera}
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
                modeComparison={routeModeComparison}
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

          {/* Sidebar Footer: Global Theme Switcher */}
          <div className="flex shrink-0 items-center justify-between border-t border-slate-200 px-5 py-3 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Apparence
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                isDark ? 'Passer en mode clair' : 'Passer en mode sombre'
              }
              className="flex h-8 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {isDark ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span>Mode clair</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                  <span>Mode sombre</span>
                </>
              )}
            </button>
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
              flightTrails={flightTrails}
              selectedVehicleKey={selectedVehicleKey}
              followingVehicleKey={followingVehicleKey}
              selectedFlightDetails={selectedFlightDetails}
              routeOrigin={routeActive ? routeOrigin?.coords ?? null : null}
              routeDestination={
                routeActive ? routeDestination?.coords ?? null : null
              }
              routePath={routeActive ? routeState.summary?.pathPoints ?? [] : []}
              transitStopPins={
                routeActive ? routeState.summary?.transitStopPins ?? [] : []
              }
              radarEnabled={radarEnabled}
              isWatchingGps={isWatching}
              onToggleRadar={handleToggleRadar}
              onMapClick={handleMapClick}
              onSelectFlight={handleSelectFlight}
              onSelectTrain={handleSelectTrain}
              onSelectCamera={(cam) => {
                handleSelectCamera(cam);
                setTheaterCamera(cam);
              }}
              onStopFollow={handleStopFollow}
              onViewportChange={setMapViewport}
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
              userSpeedKmh={
                geoLocation?.speed != null
                  ? Math.round(geoLocation.speed * 3.6)
                  : null
              }
              userAddress={userAddress}
              isWatchingGps={isWatching}
              followUserGps={followUser}
              inspectedPoint={inspectedPoint?.coords ?? null}
              inspectedTitle={inspectedPoint?.title}
              selectedPlace={selectedPlace}
              nearbyPlaces={activeTab === 'nearby' ? nearbyPlaces : []}
              roadAlerts={roadAlerts}
              selectedAlertId={selectedAlertId}
              flights={visibleRadarFlights}
              trains={visibleRadarTrains}
              cameras={visibleRadarCameras}
              flightTrails={flightTrails}
              selectedVehicleKey={selectedVehicleKey}
              followingVehicleKey={followingVehicleKey}
              selectedFlightDetails={selectedFlightDetails}
              isLoadingFlightDetails={isLoadingFlightDetails}
              savedLocations={savedLocations}
              showSavedOnMap={
                activeTab === 'explorer' && explorerSubTab === 'saved'
              }
              routeOrigin={routeActive ? routeOrigin?.coords ?? null : null}
              routeDestination={
                routeActive ? routeDestination?.coords ?? null : null
              }
              transitStopPins={
                routeActive ? routeState.summary?.transitStopPins ?? [] : []
              }
              focusedStepLocation={routeActive ? focusedStep?.location ?? null : null}
              pickingEndpoint={activeTab === 'route' ? pickingEndpoint : null}
              cameraTarget={cameraTarget}
              mapLayer={mapLayer}
              showTraffic={showTraffic}
              showTransitLayer={effectiveTransitLayer}
              radarEnabled={radarEnabled}
              onMapLayerChange={setMapLayer}
              onToggleTraffic={() => setShowTraffic((t) => !t)}
              onToggleTransitLayer={() => setTransitOverlayOn((t) => !t)}
              onToggleRadar={handleToggleRadar}
              onSwitchTo3D={() => setViewMode('3d')}
              onMapClick={handleMapClick}
              onSelectNearbyPlace={handleSelectPlaceFromList}
              onSelectAlert={handleSelectAlert}
              onSelectFlight={handleSelectFlight}
              onSelectTrain={handleSelectTrain}
              onSelectCamera={handleSelectCamera}
              onSelectSavedLocation={handleSelectSaved}
              onToggleFollowVehicle={handleToggleFollowVehicle}
              onZoomToFlight2D={handleZoomToFlight2D}
              onFitFlightRoute={handleFitFlightRoute}
              onExpandCamera={setTheaterCamera}
              onOpenAirportCameraForFlight={handleOpenAirportCameraForFlight}
              onOpenTrainCamera={handleOpenTrainCamera}
              onStopFollow={handleStopFollow}
              onPauseGpsFollow={() => setFollowUser(false)}
              onRouteFromGps={() => void handleRouteFromGps()}
              onExploreTransitNearby={handleExploreTransitNearby}
              onViewportChange={setMapViewport}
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
                className="absolute bottom-5 left-4 z-20 flex h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white/95 px-4 text-xs font-semibold text-slate-900 shadow-md backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100"
              >
                <ChevronUp
                  className="h-4 w-4 text-blue-700 dark:text-blue-400"
                  aria-hidden="true"
                />
                <span>
                  {NAV_TABS.find((t) => t.id === activeTab)?.label ?? 'Menu'}
                </span>
              </button>
            )}

            {mobileSheetOpen && (
              <div className="absolute inset-x-0 bottom-0 z-20 flex max-h-[62vh] flex-col rounded-t-2xl border-t border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                  <div className="flex items-center gap-1 overflow-x-auto">
                    {NAV_TABS.map((tab) => {
                      const active = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveTab(tab.id)}
                          className={`h-8 shrink-0 whitespace-nowrap rounded-md px-2.5 text-xs font-medium ${
                            active
                              ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={toggleTheme}
                      aria-label={
                        isDark ? 'Passer en mode clair' : 'Passer en mode sombre'
                      }
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {isDark ? (
                        <Sun className="h-4 w-4 text-amber-400" />
                      ) : (
                        <Moon className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMobileSheetOpen(false)}
                      aria-label="Réduire le panneau"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4">
                  {activeTab === 'explorer' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                        <button
                          type="button"
                          onClick={() => setExplorerSubTab('explore')}
                          className={`h-8 whitespace-nowrap rounded-md text-xs font-medium transition-colors ${
                            explorerSubTab === 'explore'
                              ? 'bg-white font-semibold text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                          }`}
                        >
                          Position &amp; Recherche
                        </button>
                        <button
                          type="button"
                          onClick={() => setExplorerSubTab('saved')}
                          className={`h-8 whitespace-nowrap rounded-md text-xs font-medium transition-colors tabular-nums ${
                            explorerSubTab === 'saved'
                              ? 'bg-white font-semibold text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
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
                          userAddress={userAddress}
                          isResolvingUserAddress={isResolvingUserAddress}
                          onLocateOnce={() => void handleLocateButton()}
                          onToggleWatch={toggleWatch}
                          onRouteFromGps={() => void handleRouteFromGps()}
                          onExploreTransitNearby={handleExploreTransitNearby}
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
                      center={effectiveRadarCenter}
                      mode={radarMode}
                      radiusKm={radarRadiusKm}
                      effectiveRadiusKm={effectiveRadarRadiusKm}
                      flights={animatedFlights}
                      trains={animatedTrains}
                      cameras={radarCameras}
                      cameraRegions={cameraRegions}
                      isLoading={isLoadingRadar}
                      error={radarError}
                      lastUpdatedAt={radarUpdatedAt}
                      selectedVehicleKey={selectedVehicleKey}
                      followingVehicleKey={followingVehicleKey}
                      selectedFlightDetails={selectedFlightDetails}
                      isLoadingFlightDetails={isLoadingFlightDetails}
                      onModeChange={setRadarMode}
                      onRadiusChange={setRadarRadiusKm}
                      onRefresh={refreshRadar}
                      onSelectFlight={handleSelectFlight}
                      onSelectTrain={handleSelectTrain}
                      onSelectCamera={handleSelectCamera}
                      onToggleFollowVehicle={handleToggleFollowVehicle}
                      onZoomToFlight2D={handleZoomToFlight2D}
                      onFitFlightRoute={handleFitFlightRoute}
                      onExpandCamera={setTheaterCamera}
                      onOpenAirportCameraForFlight={handleOpenAirportCameraForFlight}
                      onOpenTrainCamera={handleOpenTrainCamera}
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
                      modeComparison={routeModeComparison}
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

      <CameraTheaterModal
        camera={theaterCamera}
        allTransportCameras={allTransportCameras}
        onClose={() => setTheaterCamera(null)}
        onSelectCamera={(cam) => {
          setTheaterCamera(cam);
          setSelectedVehicleKey(`cam:${cam.id}`);
        }}
        onCenterOnMap={(cam) => {
          setRadarMode('cameras');
          setRadarOverlayOn(true);
          handleSelectCamera(cam);
        }}
      />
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
    <ThemeProvider>
      <div className="flex h-screen w-full flex-col overflow-hidden bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        {quotaExceeded && (
          <div className="sticky top-0 z-50 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs text-amber-900 shadow-sm dark:border-amber-900/60 dark:bg-amber-950/80 dark:text-amber-200 md:text-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-amber-950 underline hover:text-amber-800 dark:text-amber-100"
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
              libraries={['places', 'marker', 'routes', 'maps3d', 'geocoding']}
              language="fr"
              region="FR"
            >
              <LocationWorkspace />
            </APIProvider>
          </ErrorBoundary>
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-center">
            <div className="max-w-md space-y-2">
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Clé Google Maps Platform requise
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Veuillez configurer la variable d’environnement{' '}
                <code className="font-mono text-xs">
                  VITE_GOOGLE_MAPS_API_KEY
                </code>{' '}
                pour activer la carte interactive et les services de
                localisation.
              </p>
            </div>
          </div>
        )}
      </div>
    </ThemeProvider>
  );
}
