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
}

export interface TrainRadarItem {
  id: string;
  trainNumber: string;
  lineName: string;
  categoryLabel: string;
  origin: string;
  destination: string;
  nextStop: string;
  lat: number;
  lng: number;
  speedKmh: number | null;
  heading: number | null;
  delayMinutes: number;
  isInterpolated: boolean;
  source: string;
}

export interface RoadCameraItem {
  id: string;
  name: string;
  roadInfo: string;
  direction: string;
  lat: number;
  lng: number;
  imageUrl: string;
  videoUrl: string | null;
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

export interface RouteOptions {
  avoidTolls: boolean;
  avoidHighways: boolean;
}

export interface RouteStepSummary {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  startLocation?: LatLngPoint | null;
}

export interface RouteAlternativeSummary {
  index: number;
  distanceMeters: number;
  durationMillis: number;
  description: string;
}

export interface RouteResultSummary {
  distanceMeters: number;
  durationMillis: number;
  selectedIndex: number;
  alternatives: RouteAlternativeSummary[];
  pathPoints: LatLngPoint[];
  steps: RouteStepSummary[];
}
