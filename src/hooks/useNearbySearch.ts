import { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import type { LatLngPoint, NearbyCategoryId, PlaceSummary } from '../types/location';
import { NEARBY_CATEGORIES, notifyGmpQuotaIfNeeded } from '../utils/geo';

function mapPlaceToSummary(place: google.maps.places.Place): PlaceSummary | null {
  if (!place.location) return null;
  const lat =
    typeof place.location.lat === 'function'
      ? place.location.lat()
      : Number(place.location.lat);
  const lng =
    typeof place.location.lng === 'function'
      ? place.location.lng()
      : Number(place.location.lng);

  return {
    id: place.id,
    displayName: place.displayName ?? 'Lieu sans nom',
    formattedAddress: place.formattedAddress ?? '',
    location: { lat, lng },
    rating: place.rating ?? null,
    userRatingCount: place.userRatingCount ?? null,
    priceLevel: place.priceLevel ?? null,
    businessStatus: place.businessStatus ?? null,
    googleMapsURI: place.googleMapsURI ?? null,
    primaryTypeDisplayName: place.primaryTypeDisplayName ?? null,
    placeInstance: place,
  };
}

export function useNearbySearch(
  center: LatLngPoint | null,
  category: NearbyCategoryId,
  radiusMeters: number,
  enabled: boolean
) {
  const placesLib = useMapsLibrary('places');
  const [places, setPlaces] = useState<PlaceSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: Promise<{ places: google.maps.places.Place[] }>;
  } | null>(null);

  const centerLat = center ? Number(center.lat.toFixed(5)) : null;
  const centerLng = center ? Number(center.lng.toFixed(5)) : null;

  useEffect(() => {
    if (!enabled || !placesLib || centerLat === null || centerLng === null) {
      return;
    }

    const requestKey = `${centerLat},${centerLng}::${category}::${radiusMeters}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    const categoryDef = NEARBY_CATEGORIES.find((c) => c.id === category);
    const includedTypes = categoryDef?.types ?? ['restaurant'];
    const clampedRadius = Math.min(Math.max(radiusMeters, 100), 50000);

    let cancelled = false;
    let activePromise: Promise<{ places: google.maps.places.Place[] }>;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      const request: google.maps.places.SearchNearbyRequest = {
        fields: [
          'id',
          'displayName',
          'location',
          'formattedAddress',
          'rating',
          'userRatingCount',
          'priceLevel',
          'businessStatus',
          'googleMapsURI',
          'primaryTypeDisplayName',
        ],
        locationRestriction: {
          center: { lat: centerLat, lng: centerLng },
          radius: clampedRadius,
        },
        includedPrimaryTypes: includedTypes,
        maxResultCount: 15,
        rankPreference: placesLib.SearchNearbyRankPreference.DISTANCE,
        language: 'fr',
      };

      activePromise = placesLib.Place.searchNearby(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    setIsLoading(true);
    setError(null);

    activePromise
      .then((response) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        const mapped = (response.places ?? [])
          .map(mapPlaceToSummary)
          .filter((p): p is PlaceSummary => p !== null);
        setPlaces(mapped);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        setIsLoading(false);
        setPlaces([]);
        notifyGmpQuotaIfNeeded(err);
        setError(
          'Impossible de charger les lieux à proximité. Veuillez réessayer.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, placesLib, centerLat, centerLng, category, radiusMeters, retryCount]);

  const retry = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setRetryCount((c) => c + 1);
  }, []);

  return {
    places,
    isLoading,
    error,
    retry,
  };
}
