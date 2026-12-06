import { useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import type { LatLngPoint } from '../types/location';
import { notifyGmpQuotaIfNeeded } from '../utils/geo';

function formatConciseAddress(raw: string): string {
  return raw.replace(/,\s*France$/i, '').trim();
}

export function useReverseGeocode(coords: LatLngPoint | null) {
  const geocodingLib = useMapsLibrary('geocoding');
  const placesLib = useMapsLibrary('places');

  const cacheRef = useRef(new globalThis.Map<string, string>());
  const attemptedKeyRef = useRef<string | null>(null);

  const [address, setAddress] = useState<string | null>(null);
  const [isResolving, setIsResolving] = useState(false);

  const lat = coords?.lat ?? null;
  const lng = coords?.lng ?? null;
  const gridKey =
    lat !== null && lng !== null ? `${lat.toFixed(4)},${lng.toFixed(4)}` : null;

  useEffect(() => {
    if (lat === null || lng === null || !gridKey) {
      setAddress(null);
      setIsResolving(false);
      return;
    }

    const cached = cacheRef.current.get(gridKey);
    if (cached) {
      setAddress(cached);
      setIsResolving(false);
      return;
    }

    if (!geocodingLib && !placesLib) {
      return;
    }

    if (attemptedKeyRef.current === gridKey) {
      return;
    }
    attemptedKeyRef.current = gridKey;

    let cancelled = false;
    setIsResolving(true);

    const resolveAddress = async () => {
      try {
        if (geocodingLib) {
          const geocoder = new geocodingLib.Geocoder();
          const response = await geocoder.geocode({
            location: { lat, lng },
          });
          if (cancelled) return;
          const first = response.results?.[0];
          if (first?.formatted_address) {
            const clean = formatConciseAddress(first.formatted_address);
            cacheRef.current.set(gridKey, clean);
            setAddress(clean);
            setIsResolving(false);
            return;
          }
        }
      } catch (err: unknown) {
        notifyGmpQuotaIfNeeded(err);
      }

      if (cancelled) return;

      try {
        if (placesLib) {
          const { places } = await placesLib.Place.searchNearby({
            fields: ['displayName', 'formattedAddress'],
            locationRestriction: {
              center: { lat, lng },
              radius: 90,
            },
            maxResultCount: 1,
            rankPreference: placesLib.SearchNearbyRankPreference.DISTANCE,
            language: 'fr',
          });
          if (cancelled) return;
          const match = places?.[0];
          const fallback = match?.formattedAddress || match?.displayName;
          if (fallback) {
            const clean = formatConciseAddress(fallback);
            cacheRef.current.set(gridKey, clean);
            setAddress(clean);
            setIsResolving(false);
            return;
          }
        }
      } catch (err: unknown) {
        notifyGmpQuotaIfNeeded(err);
      }

      if (!cancelled) {
        setIsResolving(false);
      }
    };

    void resolveAddress();

    return () => {
      cancelled = true;
    };
  }, [geocodingLib, gridKey, lat, lng, placesLib]);

  return { address, isResolving };
}
