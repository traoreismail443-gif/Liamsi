import type {
  LatLngPoint,
  NearbyCategory,
  RoadAlertCategory,
} from '../types/location';

export const NEARBY_CATEGORIES: NearbyCategory[] = [
  { id: 'store', label: 'Magasins', types: ['store', 'shopping_mall', 'department_store', 'clothing_store', 'electronics_store'] },
  { id: 'lodging', label: 'Hôtels', types: ['lodging', 'hotel', 'bed_and_breakfast'] },
  { id: 'restaurant', label: 'Restaurants', types: ['restaurant'] },
  { id: 'cafe', label: 'Cafés', types: ['cafe'] },
  { id: 'supermarket', label: 'Courses', types: ['supermarket', 'grocery_store'] },
  { id: 'transit_station', label: 'Transports', types: ['transit_station', 'subway_station', 'train_station'] },
  { id: 'pharmacy', label: 'Santé', types: ['pharmacy', 'hospital'] },
  { id: 'park', label: 'Parcs', types: ['park'] },
  { id: 'police', label: 'Commissariats', types: ['police'] },
  { id: 'local_government_office', label: 'Services publics', types: ['local_government_office', 'city_hall'] },
];

export const ROAD_ALERT_CATEGORIES: Array<{
  id: RoadAlertCategory;
  label: string;
  shortLabel: string;
  markerBg: string;
  markerBorder: string;
}> = [
  {
    id: 'accident',
    label: 'Accident',
    shortLabel: 'A',
    markerBg: '#dc2626',
    markerBorder: '#991b1b',
  },
  {
    id: 'roadworks',
    label: 'Travaux',
    shortLabel: 'T',
    markerBg: '#d97706',
    markerBorder: '#92400e',
  },
  {
    id: 'traffic',
    label: 'Ralentissement',
    shortLabel: 'R',
    markerBg: '#ea580c',
    markerBorder: '#9a3412',
  },
  {
    id: 'hazard',
    label: 'Danger sur la voie',
    shortLabel: '!',
    markerBg: '#b91c1c',
    markerBorder: '#7f1d1d',
  },
];

export function formatRelativeTimeFr(timestampMs: number): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return 'À l’instant';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return 'À l’instant';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `Il y a ${diffHour} h`;
  const diffDay = Math.floor(diffHour / 24);
  return `Il y a ${diffDay} j`;
}

export const SEARCH_RADII = [
  { value: 500, label: '500 m' },
  { value: 1000, label: '1 km' },
  { value: 3000, label: '3 km' },
  { value: 5000, label: '5 km' },
];

export function formatCoordDecimal(value: number): string {
  return value.toFixed(6);
}

export function formatDMS(coord: number, isLat: boolean): string {
  const absolute = Math.abs(coord);
  const degrees = Math.floor(absolute);
  const minutesNotTruncated = (absolute - degrees) * 60;
  const minutes = Math.floor(minutesNotTruncated);
  const seconds = ((minutesNotTruncated - minutes) * 60).toFixed(1);
  const direction = isLat ? (coord >= 0 ? 'N' : 'S') : coord >= 0 ? 'E' : 'O';
  return `${degrees}°${String(minutes).padStart(2, '0')}′${String(seconds).padStart(4, '0')}″ ${direction}`;
}

export function haversineDistanceMeters(a: LatLngPoint, b: LatLngPoint): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      sinDLng *
      sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '—';
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  const km = meters / 1000;
  return km < 10 ? `${km.toFixed(1).replace('.', ',')} km` : `${Math.round(km)} km`;
}

export function formatDurationMillis(millis: number): string {
  if (!Number.isFinite(millis) || millis <= 0) return '—';
  const totalMinutes = Math.max(1, Math.round(millis / 60000));
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours} h ${String(mins).padStart(2, '0')}` : `${hours} h`;
}

export function formatEtaFromMillis(durationMillis: number): string {
  if (!Number.isFinite(durationMillis) || durationMillis <= 0) return '—';
  const arrival = new Date(Date.now() + durationMillis);
  return arrival.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function computeBearingDeg(a: LatLngPoint, b: LatLngPoint): number {
  const phi1 = (a.lat * Math.PI) / 180;
  const phi2 = (b.lat * Math.PI) / 180;
  const dLambda = ((b.lng - a.lng) * Math.PI) / 180;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export function isGmpQuotaError(err: unknown): boolean {
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes('resource_exhausted') ||
    lower.includes('over_query_limit') ||
    lower.includes('quota') ||
    lower.includes('429')
  );
}

export function notifyGmpQuotaIfNeeded(err: unknown): void {
  if (isGmpQuotaError(err)) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

export function buildGoogleMapsShareUrl(point: LatLngPoint, placeId?: string): string {
  const base = `https://www.google.com/maps/search/?api=1&query=${point.lat},${point.lng}`;
  return placeId ? `${base}&query_place_id=${encodeURIComponent(placeId)}` : base;
}

export function formatPriceLevelFr(priceLevel?: string | null): string | null {
  switch (priceLevel) {
    case 'FREE':
      return 'Gratuit';
    case 'INEXPENSIVE':
      return '€ · Abordable';
    case 'MODERATE':
      return '€€ · Modéré';
    case 'EXPENSIVE':
      return '€€€ · Élevé';
    case 'VERY_EXPENSIVE':
      return '€€€€ · Luxe';
    default:
      return null;
  }
}

export function formatBusinessStatusFr(status?: string | null): string | null {
  switch (status) {
    case 'CLOSED_TEMPORARILY':
      return 'Fermé temporairement';
    case 'CLOSED_PERMANENTLY':
      return 'Fermé définitivement';
    default:
      return null;
  }
}

export function sanitizeExternalUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://') && !trimmed.startsWith('http://')) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}
