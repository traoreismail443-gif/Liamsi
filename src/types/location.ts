export interface LatLngPoint {
  lat: number;
  lng: number;
}

export type ActiveTab =
  | 'explorer'
  | 'radar'
  | 'nearby'
  | 'alerts'
  | 'route';

export type RadarMode = 'all' | 'flights' | 'trains' | 'cameras';

export type RadarRadiusOption = 'auto' | number;

export interface FlightRadarItem {
  id: string;
  callsign: string;
  registration: string;
  aircraftType: string;
  lat: number;
  lng: number;
  altitudeMeters: number | null;
  speedKmh: number | null;
  heading: number | null;
  verticalRateFpm: number | null;
  onGround: boolean;
  source: string;
  fetchedAtMs?: number;
}

export interface FlightAirportInfo {
  iataCode: string;
  icaoCode: string;
  name: string;
  municipality: string;
  countryName: string;
  lat: number;
  lng: number;
  elevationFeet: number | null;
}

export interface FlightRouteDetails {
  id: string;
  callsign: string;
  callsignIata: string | null;
  airlineName: string | null;
  airlineIata: string | null;
  manufacturer: string | null;
  aircraftModel: string | null;
  aircraftTypeCode: string | null;
  registration: string | null;
  registeredOwner: string | null;
  countryName: string | null;
  photoUrl: string | null;
  origin: FlightAirportInfo | null;
  destination: FlightAirportInfo | null;
  routeMatchesTrack: boolean;
  estimatedDepartureMs: number | null;
  estimatedArrivalMs: number | null;
  totalDurationMinutes: number | null;
  distanceTotalKm: number | null;
  distanceFlownKm: number | null;
  distanceRemainingKm: number | null;
  progressPercent: number | null;
  flightPhaseLabel: string;
  source: string;
}

export interface TrainRoutePoint {
  name: string;
  lat: number;
  lng: number;
  arrMs: number | null;
  depMs: number | null;
}

export interface TrainRadarItem {
  id: string;
  trainNumber: string;
  lineName: string;
  categoryLabel: string;
  origin: string;
  destination: string;
  prevStop?: string;
  nextStop: string;
  lat: number;
  lng: number;
  speedKmh: number | null;
  heading: number | null;
  delayMinutes: number;
  isInterpolated: boolean;
  source: string;
  segmentStartLat?: number | null;
  segmentStartLng?: number | null;
  segmentEndLat?: number | null;
  segmentEndLng?: number | null;
  segmentStartMs?: number | null;
  segmentEndMs?: number | null;
  routePoints?: TrainRoutePoint[];
  fetchedAtMs?: number;
}

export type CameraCategoryType = 'road' | 'airport' | 'train';

export interface RoadCameraItem {
  id: string;
  name: string;
  roadInfo: string;
  direction: string;
  lat: number;
  lng: number;
  imageUrl: string;
  videoUrl: string | null;
  embedUrl?: string | null;
  watchUrl?: string | null;
  streamKind?: 'live_video' | 'live_snapshot';
  cameraType?: CameraCategoryType;
  airportCode?: string | null;
  updatedAt: string | null;
  region: string;
  source: string;
}

export type MapLayerType = 'roadmap' | 'satellite' | 'hybrid' | 'terrain';

export type NearbyCategoryId =
  | 'store'
  | 'lodging'
  | 'restaurant'
  | 'cafe'
  | 'supermarket'
  | 'transit_station'
  | 'pharmacy'
  | 'park'
  | 'police'
  | 'local_government_office';

export interface NearbyCategory {
  id: NearbyCategoryId;
  label: string;
  types: string[];
}

export type RoadAlertCategory = 'accident' | 'roadworks' | 'traffic' | 'hazard';

export type RoadAlertStatus = 'active' | 'resolved';

export interface RoadAlertItem {
  id: string;
  authorId: string;
  category: RoadAlertCategory;
  description: string;
  lat: number;
  lng: number;
  status: RoadAlertStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PlaceReviewItem {
  authorName: string;
  rating: number | null;
  relativeTime: string | null;
  text: string | null;
}

export interface PlaceSummary {
  id: string;
  displayName: string;
  formattedAddress: string;
  location: LatLngPoint;
  rating?: number | null;
  userRatingCount?: number | null;
  priceLevel?: string | null;
  businessStatus?: string | null;
  googleMapsURI?: string | null;
  websiteURI?: string | null;
  nationalPhoneNumber?: string | null;
  isOpenNow?: boolean | null;
  weekdayDescriptions?: string[] | null;
  editorialSummary?: string | null;
  primaryTypeDisplayName?: string | null;
  photoUrl?: string | null;
  photoAttributions?: Array<{
    displayName: string;
    uri: string | null;
  }>;
  photos?: Array<{
    url: string;
    authorName: string;
    authorUri: string | null;
  }>;
  reviews?: PlaceReviewItem[];
  parkingSummary?: string | null;
  wheelchairAccessible?: boolean | null;
  placeInstance?: google.maps.places.Place;
}

export interface SavedLocation {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  placeId?: string;
  category?: string;
  savedAt: number;
}

export interface RouteEndpoint {
  label: string;
  location: LatLngPoint | string;
  coords?: LatLngPoint;
}

export type TransitScheduleMode = 'now' | 'depart_at' | 'arrive_by';

export type TransitPreferenceMode =
  | 'DEFAULT'
  | 'LESS_WALKING'
  | 'FEWER_TRANSFERS';

export type TransitFilterMode = 'BUS' | 'SUBWAY' | 'TRAIN' | 'TRAM' | 'RAIL';

export interface RouteOptions {
  avoidTolls: boolean;
  avoidHighways: boolean;
  transitScheduleMode: TransitScheduleMode;
  transitDateTime: string;
  transitPreferenceMode: TransitPreferenceMode;
  transitAllowedModes: TransitFilterMode[];
}

export interface TransitSegmentDetails {
  lineShortName: string;
  lineName: string;
  lineColor: string;
  lineTextColor: string;
  vehicleType: string;
  vehicleName: string;
  headsign: string | null;
  departureStopName: string;
  departureStopLocation: LatLngPoint | null;
  arrivalStopName: string;
  arrivalStopLocation: LatLngPoint | null;
  departureTimeMs: number | null;
  departureTimeText: string | null;
  arrivalTimeMs: number | null;
  arrivalTimeText: string | null;
  stopCount: number;
  headwayMinutes: number | null;
  agencyName: string | null;
}

export interface TransitBadgeItem {
  kind: 'WALK' | 'TRANSIT';
  label: string;
  bgColor?: string;
  textColor?: string;
  vehicleType?: string;
}

export interface TransitStopPin {
  id: string;
  name: string;
  location: LatLngPoint;
  kind: 'board' | 'transfer' | 'alight';
  lineShortName: string;
  lineColor: string;
  lineTextColor: string;
  headsign: string | null;
  timeText: string | null;
  vehicleName: string;
}

export interface RouteStepSummary {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  travelMode?: google.maps.TravelModeString | null;
  startLocation?: LatLngPoint | null;
  endLocation?: LatLngPoint | null;
  transitDetails?: TransitSegmentDetails | null;
}

export interface RouteAlternativeSummary {
  index: number;
  distanceMeters: number;
  durationMillis: number;
  description: string;
  departureTimeText?: string | null;
  arrivalTimeText?: string | null;
  transitFareText?: string | null;
  walkingSeconds?: number;
  transitBadges?: TransitBadgeItem[];
}

export interface RouteResultSummary {
  distanceMeters: number;
  durationMillis: number;
  selectedIndex: number;
  alternatives: RouteAlternativeSummary[];
  pathPoints: LatLngPoint[];
  steps: RouteStepSummary[];
  departureTimeText?: string | null;
  arrivalTimeText?: string | null;
  transitFareText?: string | null;
  walkingSeconds?: number;
  transitBadges?: TransitBadgeItem[];
  transitStopPins?: TransitStopPin[];
  warnings?: string[];
}

export type ModeComparisonStatus = 'idle' | 'loading' | 'ready' | 'unavailable';

export interface RouteModeMetric {
  mode: 'DRIVING' | 'TRANSIT';
  label: string;
  status: ModeComparisonStatus;
  durationMillis: number | null;
  durationMinutes: number | null;
  distanceMeters: number | null;
}

export interface RouteModeComparisonState {
  driving: RouteModeMetric;
  transit: RouteModeMetric;
  isAnyLoading: boolean;
  onRetryComparison: () => void;
}

