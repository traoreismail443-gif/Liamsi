import { useCallback, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import type {
  LatLngPoint,
  PlaceReviewItem,
  PlaceSummary,
} from '../types/location';
import { notifyGmpQuotaIfNeeded } from '../utils/geo';

export interface InspectedPoint {
  coords: LatLngPoint;
  title: string;
  address: string;
  placeId?: string;
  nearbyMatches: PlaceSummary[];
  isLoading: boolean;
}

function summarizeParking(
  parking: google.maps.places.ParkingOptions | null | undefined
): string | null {
  if (!parking) return null;
  const labels: string[] = [];
  if (parking.hasFreeParkingLot || parking.hasFreeGarageParking) {
    labels.push('Parking gratuit');
  } else if (parking.hasPaidParkingLot || parking.hasPaidGarageParking) {
    labels.push('Parking payant');
  }
  if (parking.hasFreeStreetParking) {
    labels.push('Stationnement gratuit dans la rue');
  } else if (parking.hasPaidStreetParking) {
    labels.push('Stationnement payant dans la rue');
  }
  if (parking.hasValetParking) {
    labels.push('Service voiturier');
  }
  return labels.length > 0 ? labels.join(' · ') : null;
}

export function usePointInspector() {
  const placesLib = useMapsLibrary('places');
  const geocodingLib = useMapsLibrary('geocoding');

  const [selectedPlace, setSelectedPlace] = useState<PlaceSummary | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  const [inspectedPoint, setInspectedPoint] = useState<InspectedPoint | null>(
    null
  );
  const inspectSeqRef = useRef(0);
  const detailSeqRef = useRef(0);

  const loadPlaceDetails = useCallback(
    async (summary: PlaceSummary) => {
      setInspectedPoint(null);
      setSelectedPlace(summary);
      setDetailsError(null);

      if (!placesLib) return;
      const seq = ++detailSeqRef.current;
      setIsLoadingDetails(true);

      try {
        const placeObj =
          summary.placeInstance ??
          new placesLib.Place({ id: summary.id, requestedLanguage: 'fr' });

        await placeObj.fetchFields({
          fields: [
            'displayName',
            'formattedAddress',
            'location',
            'rating',
            'userRatingCount',
            'priceLevel',
            'businessStatus',
            'regularOpeningHours',
            'nationalPhoneNumber',
            'websiteURI',
            'googleMapsURI',
            'editorialSummary',
            'primaryTypeDisplayName',
            'photos',
            'reviews',
            'parkingOptions',
            'accessibilityOptions',
          ],
        });

        if (seq !== detailSeqRef.current) return;

        const loc = placeObj.location
          ? {
              lat:
                typeof placeObj.location.lat === 'function'
                  ? placeObj.location.lat()
                  : Number(placeObj.location.lat),
              lng:
                typeof placeObj.location.lng === 'function'
                  ? placeObj.location.lng()
                  : Number(placeObj.location.lng),
            }
          : summary.location;

        const rawPhotos = (placeObj.photos ?? []).slice(0, 4);
        const photos = rawPhotos.map((p) => {
          const firstAttr = p.authorAttributions?.[0];
          return {
            url: p.getURI({ maxWidth: 640, maxHeight: 360 }),
            authorName: firstAttr?.displayName ?? 'Contributeur Google Maps',
            authorUri: firstAttr?.uri ?? null,
          };
        });

        const firstPhoto = rawPhotos[0] ?? null;
        const photoUrl = photos[0]?.url ?? null;
        const photoAttributions = firstPhoto?.authorAttributions?.map((a) => ({
          displayName: a.displayName ?? 'Contributeur Google Maps',
          uri: a.uri ?? null,
        }));

        const reviews: PlaceReviewItem[] = (placeObj.reviews ?? [])
          .filter((r) => Boolean(r.text || r.rating))
          .slice(0, 3)
          .map((r) => ({
            authorName: r.authorAttribution?.displayName ?? 'Visiteur',
            rating: r.rating ?? null,
            relativeTime: r.relativePublishTimeDescription ?? null,
            text: r.text ?? null,
          }));

        let isOpenNow: boolean | null = null;
        try {
          if (typeof placeObj.isOpen === 'function') {
            isOpenNow = (await placeObj.isOpen()) ?? null;
          }
        } catch {
          isOpenNow = null;
        }

        const parkingSummary = summarizeParking(placeObj.parkingOptions);
        const wheelchairAccessible =
          placeObj.accessibilityOptions?.hasWheelchairAccessibleEntrance ?? null;

        setSelectedPlace({
          id: placeObj.id || summary.id,
          displayName: placeObj.displayName ?? summary.displayName,
          formattedAddress:
            placeObj.formattedAddress ?? summary.formattedAddress,
          location: loc,
          rating: placeObj.rating ?? summary.rating ?? null,
          userRatingCount:
            placeObj.userRatingCount ?? summary.userRatingCount ?? null,
          priceLevel: placeObj.priceLevel ?? summary.priceLevel ?? null,
          businessStatus:
            placeObj.businessStatus ?? summary.businessStatus ?? null,
          googleMapsURI:
            placeObj.googleMapsURI ?? summary.googleMapsURI ?? null,
          websiteURI: placeObj.websiteURI ?? null,
          nationalPhoneNumber: placeObj.nationalPhoneNumber ?? null,
          isOpenNow,
          weekdayDescriptions:
            placeObj.regularOpeningHours?.weekdayDescriptions ?? null,
          editorialSummary: placeObj.editorialSummary ?? null,
          primaryTypeDisplayName:
            placeObj.primaryTypeDisplayName ??
            summary.primaryTypeDisplayName ??
            null,
          photoUrl,
          photoAttributions,
          photos,
          reviews,
          parkingSummary,
          wheelchairAccessible,
          placeInstance: placeObj,
        });
      } catch (err: unknown) {
        if (seq !== detailSeqRef.current) return;
        notifyGmpQuotaIfNeeded(err);
        setDetailsError(
          'Impossible de charger tous les détails de ce lieu.'
        );
      } finally {
        if (seq === detailSeqRef.current) {
          setIsLoadingDetails(false);
        }
      }
    },
    [placesLib]
  );

  const loadPlaceById = useCallback(
    async (placeId: string, coords: LatLngPoint) => {
      inspectSeqRef.current += 1;
      await loadPlaceDetails({
        id: placeId,
        displayName: 'Chargement du lieu…',
        formattedAddress: '',
        location: coords,
      });
    },
    [loadPlaceDetails]
  );

  const inspectCoordinates = useCallback(
    async (coords: LatLngPoint, presetLabel?: string) => {
      const seq = ++inspectSeqRef.current;
      detailSeqRef.current += 1;
      setSelectedPlace(null);
      setIsLoadingDetails(false);
      setDetailsError(null);
      setInspectedPoint({
        coords,
        title: presetLabel ?? 'Point sélectionné',
        address: `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`,
        nearbyMatches: [],
        isLoading: true,
      });

      let resolvedTitle = presetLabel ?? 'Point sélectionné';
      let resolvedAddress = `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`;
      let resolvedPlaceId: string | undefined;
      let matches: PlaceSummary[] = [];

      if (placesLib) {
        try {
          const { places } = await placesLib.Place.searchNearby({
            fields: [
              'id',
              'displayName',
              'formattedAddress',
              'location',
              'primaryTypeDisplayName',
              'googleMapsURI',
              'rating',
              'userRatingCount',
              'priceLevel',
              'businessStatus',
            ],
            locationRestriction: {
              center: coords,
              radius: 150,
            },
            maxResultCount: 8,
            rankPreference: placesLib.SearchNearbyRankPreference.DISTANCE,
            language: 'fr',
          });

          if (seq !== inspectSeqRef.current) return;

          matches = (places ?? [])
            .filter((p) => p.location != null)
            .map((p) => ({
              id: p.id,
              displayName: p.displayName ?? 'Lieu à proximité',
              formattedAddress: p.formattedAddress ?? '',
              location: {
                lat:
                  typeof p.location!.lat === 'function'
                    ? p.location!.lat()
                    : Number(p.location!.lat),
                lng:
                  typeof p.location!.lng === 'function'
                    ? p.location!.lng()
                    : Number(p.location!.lng),
              },
              rating: p.rating ?? null,
              userRatingCount: p.userRatingCount ?? null,
              priceLevel: p.priceLevel ?? null,
              businessStatus: p.businessStatus ?? null,
              googleMapsURI: p.googleMapsURI ?? null,
              primaryTypeDisplayName: p.primaryTypeDisplayName ?? null,
              placeInstance: p,
            }));

          if (matches.length > 0 && !presetLabel) {
            resolvedTitle = matches[0].displayName;
            resolvedAddress =
              matches[0].formattedAddress || resolvedAddress;
            resolvedPlaceId = matches[0].id;
          }
        } catch (err: unknown) {
          notifyGmpQuotaIfNeeded(err);
        }
      }

      if (seq !== inspectSeqRef.current) return;

      if (matches.length === 0 && !presetLabel && geocodingLib) {
        try {
          const geocoder = new geocodingLib.Geocoder();
          const geocodeRes = await geocoder.geocode({ location: coords });
          if (seq !== inspectSeqRef.current) return;
          const first = geocodeRes.results?.[0];
          if (first?.formatted_address) {
            const cleanAddr = first.formatted_address
              .replace(/,\s*France$/i, '')
              .trim();
            const firstPart = cleanAddr.split(',')[0]?.trim();
            if (firstPart) {
              resolvedTitle = firstPart;
            }
            resolvedAddress = cleanAddr;
          }
        } catch {
          // Silently keep coordinate fallback if Geocoding API is unavailable
        }
      }

      if (seq !== inspectSeqRef.current) return;

      setInspectedPoint({
        coords,
        title: resolvedTitle,
        address: resolvedAddress,
        placeId: resolvedPlaceId,
        nearbyMatches: matches,
        isLoading: false,
      });
    },
    [geocodingLib, placesLib]
  );

  const clearSelection = useCallback(() => {
    inspectSeqRef.current += 1;
    detailSeqRef.current += 1;
    setSelectedPlace(null);
    setInspectedPoint(null);
    setDetailsError(null);
    setIsLoadingDetails(false);
  }, []);

  return {
    selectedPlace,
    isLoadingDetails,
    detailsError,
    inspectedPoint,
    loadPlaceDetails,
    loadPlaceById,
    inspectCoordinates,
    clearSelection,
  };
}
