import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  Compass,
  Copy,
  ExternalLink,
  Globe,
  LocateFixed,
  Navigation,
  Phone,
  Radio,
  Search,
  Share2,
  Star,
  X,
} from 'lucide-react';
import type { GeolocationData, GeolocationStatus } from '../hooks/useGeolocation';
import type { InspectedPoint } from '../hooks/usePointInspector';
import type { LatLngPoint, PlaceSummary } from '../types/location';
import {
  buildGoogleMapsShareUrl,
  describeGpsAccuracyFr,
  formatBusinessStatusFr,
  formatCoordDecimal,
  formatDistance,
  formatDMS,
  formatPriceLevelFr,
  haversineDistanceMeters,
  sanitizeExternalUrl,
} from '../utils/geo';
import { SearchBox } from './SearchBox';

interface ExplorerPanelProps {
  geoLocation: GeolocationData | null;
  geoStatus: GeolocationStatus;
  geoError: string | null;
  isWatching: boolean;
  userAddress: string | null;
  isResolvingUserAddress?: boolean;
  onLocateOnce: () => void;
  onToggleWatch: () => void;
  onRouteFromGps?: () => void;
  onExploreTransitNearby?: () => void;
  activeCenter: LatLngPoint;
  selectedPlace: PlaceSummary | null;
  isLoadingDetails: boolean;
  detailsError: string | null;
  inspectedPoint: InspectedPoint | null;
  onSearchSelect: (
    place: PlaceSummary,
    viewport?: google.maps.LatLngBounds | null
  ) => void;
  onSelectPlaceSummary: (place: PlaceSummary) => void;
  onRouteTo: (label: string, coords: LatLngPoint) => void;
  onExploreNearbyAt: (coords: LatLngPoint) => void;
  isSaved: (lat: number, lng: number, placeId?: string) => boolean;
  onToggleSave: (item: {
    name: string;
    address: string;
    lat: number;
    lng: number;
    placeId?: string;
    category?: string;
  }) => void;
  onClearSelection: () => void;
}

export function ExplorerPanel({
  geoLocation,
  geoStatus,
  geoError,
  isWatching,
  userAddress,
  isResolvingUserAddress = false,
  onLocateOnce,
  onToggleWatch,
  onRouteFromGps,
  onExploreTransitNearby,
  activeCenter,
  selectedPlace,
  isLoadingDetails,
  detailsError,
  inspectedPoint,
  onSearchSelect,
  onSelectPlaceSummary,
  onRouteTo,
  onExploreNearbyAt,
  isSaved,
  onToggleSave,
  onClearSelection,
}: ExplorerPanelProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [hoursExpanded, setHoursExpanded] = useState(false);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);

  useEffect(() => {
    setActivePhotoIdx(0);
    setHoursExpanded(false);
  }, [selectedPlace?.id]);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const renderPlaceDetailCard = (place: PlaceSummary) => {
    const saved = isSaved(place.location.lat, place.location.lng, place.id);
    const distanceFromUser = geoLocation
      ? haversineDistanceMeters(geoLocation.coords, place.location)
      : null;
    const coordString = `${formatCoordDecimal(place.location.lat)}, ${formatCoordDecimal(place.location.lng)}`;
    const priceLabel = formatPriceLevelFr(place.priceLevel);
    const closedStatusLabel = formatBusinessStatusFr(place.businessStatus);
    const safeWebsite = sanitizeExternalUrl(place.websiteURI);
    const safeMapsUri =
      sanitizeExternalUrl(place.googleMapsURI) ||
      buildGoogleMapsShareUrl(place.location, place.id);
    const photosList =
      place.photos && place.photos.length > 0
        ? place.photos
        : place.photoUrl
          ? [
              {
                url: place.photoUrl,
                authorName:
                  place.photoAttributions?.[0]?.displayName ??
                  'Contributeur Google Maps',
                authorUri: place.photoAttributions?.[0]?.uri ?? null,
              },
            ]
          : [];
    const currentPhoto =
      photosList[Math.min(activePhotoIdx, Math.max(0, photosList.length - 1))] ??
      null;

    return (
      <section className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold leading-snug text-slate-900 dark:text-slate-100">
              {place.displayName}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              {place.primaryTypeDisplayName && (
                <span>{place.primaryTypeDisplayName}</span>
              )}
              {place.rating != null && (
                <>
                  {place.primaryTypeDisplayName && (
                    <span aria-hidden="true">·</span>
                  )}
                  <span className="font-medium text-slate-700 tabular-nums dark:text-slate-200">
                    {place.rating.toFixed(1).replace('.', ',')} ★
                    {place.userRatingCount
                      ? ` (${place.userRatingCount})`
                      : ''}
                  </span>
                </>
              )}
              {priceLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{priceLabel}</span>
                </>
              )}
              {(closedStatusLabel || place.isOpenNow != null) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      closedStatusLabel
                        ? 'font-medium text-red-700 dark:text-red-400'
                        : place.isOpenNow
                          ? 'font-medium text-emerald-700 dark:text-emerald-400'
                          : 'font-medium text-red-700 dark:text-red-400'
                    }
                  >
                    {closedStatusLabel ?? (place.isOpenNow ? 'Ouvert' : 'Fermé')}
                  </span>
                </>
              )}
              {distanceFromUser !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    à {formatDistance(distanceFromUser)}
                  </span>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClearSelection}
            aria-label="Fermer la fiche du lieu"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {currentPhoto && (
          <div className="space-y-1.5">
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
              <img
                src={currentPhoto.url}
                alt={place.displayName}
                referrerPolicy="no-referrer"
                className="h-40 w-full object-cover"
              />
            </div>
            {photosList.length > 1 && (
              <div className="grid grid-cols-4 gap-1.5">
                {photosList.map((photo, idx) => (
                  <button
                    key={photo.url}
                    type="button"
                    onClick={() => setActivePhotoIdx(idx)}
                    aria-label={`Photo ${idx + 1} sur ${photosList.length}`}
                    className={`overflow-hidden rounded border transition-opacity ${
                      idx === activePhotoIdx
                        ? 'border-blue-600 ring-1 ring-blue-600'
                        : 'border-slate-200 opacity-75 hover:opacity-100 dark:border-slate-700'
                    }`}
                  >
                    <img
                      src={photo.url}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-11 w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              Photo :{' '}
              {sanitizeExternalUrl(currentPhoto.authorUri) ? (
                <a
                  href={sanitizeExternalUrl(currentPhoto.authorUri)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-slate-600 dark:hover:text-slate-300"
                >
                  {currentPhoto.authorName}
                </a>
              ) : (
                currentPhoto.authorName
              )}
            </p>
          </div>
        )}

        {isLoadingDetails && (
          <div className="space-y-2 py-1">
            <div className="h-3.5 w-3/4 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            <div className="h-3.5 w-1/2 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
          </div>
        )}

        {detailsError && (
          <p className="text-xs text-amber-700 dark:text-amber-400">
            {detailsError}
          </p>
        )}

        {place.editorialSummary && (
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {place.editorialSummary}
          </p>
        )}

        {/* Action bar */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onRouteTo(place.displayName, place.location)}
            className="flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
          >
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Itinéraire</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onToggleSave({
                name: place.displayName,
                address: place.formattedAddress || coordString,
                lat: place.location.lat,
                lng: place.location.lng,
                placeId: place.id,
                category: place.primaryTypeDisplayName ?? undefined,
              })
            }
            className={`flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors ${
              saved
                ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Bookmark
              className={`h-3.5 w-3.5 ${
                saved ? 'fill-amber-600 text-amber-600 dark:fill-amber-400 dark:text-amber-400' : ''
              }`}
              aria-hidden="true"
            />
            <span>{saved ? 'Enregistré' : 'Enregistrer'}</span>
          </button>
        </div>

        {/* Structured details */}
        <dl className="divide-y divide-slate-100 border-y border-slate-100 text-xs dark:divide-slate-800 dark:border-slate-800">
          {place.formattedAddress && (
            <div className="py-2.5">
              <dt className="text-slate-400 dark:text-slate-500">Adresse</dt>
              <dd className="mt-0.5 text-sm text-slate-800 dark:text-slate-200">
                {place.formattedAddress}
              </dd>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 py-2.5">
            <div>
              <dt className="text-slate-400 dark:text-slate-500">
                Coordonnées GPS
              </dt>
              <dd className="mt-0.5 font-mono text-xs text-slate-800 tabular-nums dark:text-slate-200">
                {coordString}
              </dd>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(coordString, 'place-coords')}
              className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              {copiedKey === 'place-coords' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Copié</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copier</span>
                </>
              )}
            </button>
          </div>

          {place.nationalPhoneNumber && (
            <div className="flex items-center justify-between gap-2 py-2.5">
              <div>
                <dt className="text-slate-400 dark:text-slate-500">Téléphone</dt>
                <dd className="mt-0.5 text-sm text-slate-800 tabular-nums dark:text-slate-200">
                  <a
                    href={`tel:${place.nationalPhoneNumber}`}
                    className="hover:underline"
                  >
                    {place.nationalPhoneNumber}
                  </a>
                </dd>
              </div>
              <Phone className="h-4 w-4 text-slate-400" aria-hidden="true" />
            </div>
          )}

          {safeWebsite && (
            <div className="flex items-center justify-between gap-2 py-2.5">
              <div className="min-w-0 flex-1">
                <dt className="text-slate-400 dark:text-slate-500">Site web</dt>
                <dd className="mt-0.5 truncate text-sm text-blue-700 dark:text-blue-400">
                  <a
                    href={safeWebsite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline"
                  >
                    {safeWebsite.replace(/^https?:\/\//, '')}
                  </a>
                </dd>
              </div>
              <Globe className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            </div>
          )}

          {place.weekdayDescriptions && place.weekdayDescriptions.length > 0 && (
            <div className="py-2.5">
              <button
                type="button"
                onClick={() => setHoursExpanded((e) => !e)}
                className="flex w-full items-center justify-between text-left text-xs font-medium text-slate-700 hover:text-slate-950 dark:text-slate-200 dark:hover:text-white"
              >
                <span>Horaires d’ouverture</span>
                <span className="text-blue-700 dark:text-blue-400">
                  {hoursExpanded ? 'Masquer' : 'Afficher'}
                </span>
              </button>
              {hoursExpanded && (
                <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  {place.weekdayDescriptions.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {(place.parkingSummary ||
            (place.wheelchairAccessible !== null &&
              place.wheelchairAccessible !== undefined)) && (
            <div className="space-y-1 py-2.5">
              <dt className="text-slate-400 dark:text-slate-500">
                Services &amp; accès
              </dt>
              <dd className="text-xs text-slate-700 dark:text-slate-300">
                {[
                  place.parkingSummary,
                  place.wheelchairAccessible === true
                    ? 'Entrée accessible en fauteuil roulant'
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </dd>
            </div>
          )}
        </dl>

        {place.reviews && place.reviews.length > 0 && (
          <div className="space-y-2.5 pt-1">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Avis récents
            </h3>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/60 px-3 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-800/50">
              {place.reviews.map((rev, idx) => (
                <li key={`${rev.authorName}-${idx}`} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {rev.authorName}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      {rev.rating != null && (
                        <span className="inline-flex items-center gap-0.5 font-semibold text-slate-700 dark:text-slate-200">
                          <Star
                            className="h-3 w-3 fill-amber-400 text-amber-500"
                            aria-hidden="true"
                          />
                          {rev.rating.toFixed(1).replace('.', ',')}
                        </span>
                      )}
                      {rev.relativeTime && <span>· {rev.relativeTime}</span>}
                    </div>
                  </div>
                  {rev.text && (
                    <p className="mt-1 line-clamp-3 leading-relaxed text-slate-600 dark:text-slate-300">
                      {rev.text}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => onExploreNearbyAt(place.location)}
            className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
          >
            Voir les lieux autour de ce point
          </button>
          <a
            href={safeMapsUri}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline dark:text-slate-300 dark:hover:text-white"
          >
            <span>Google Maps</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
      </section>
    );
  };

  const renderInspectedPointCard = (point: InspectedPoint) => {
    const coordString = `${formatCoordDecimal(point.coords.lat)}, ${formatCoordDecimal(point.coords.lng)}`;
    const dmsString = `${formatDMS(point.coords.lat, true)}  ${formatDMS(point.coords.lng, false)}`;
    const saved = isSaved(point.coords.lat, point.coords.lng, point.placeId);
    const distanceFromUser = geoLocation
      ? haversineDistanceMeters(geoLocation.coords, point.coords)
      : null;

    return (
      <section className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold leading-snug text-slate-900 dark:text-slate-100">
              {point.title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {point.address}
              {distanceFromUser !== null && (
                <>
                  {' '}
                  <span aria-hidden="true">·</span>{' '}
                  <span className="tabular-nums">
                    à {formatDistance(distanceFromUser)}
                  </span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClearSelection}
            aria-label="Fermer le point sélectionné"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Décimal (WGS84)
              </div>
              <div className="mt-0.5 font-mono text-xs font-medium text-slate-900 tabular-nums dark:text-slate-100">
                {coordString}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(coordString, 'inspected-coords')}
              className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {copiedKey === 'inspected-coords' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Copié</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copier</span>
                </>
              )}
            </button>
          </div>
          <div className="mt-2 border-t border-slate-200/80 pt-2 dark:border-slate-700">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              DMS
            </div>
            <div className="mt-0.5 font-mono text-xs text-slate-700 tabular-nums dark:text-slate-300">
              {dmsString}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onRouteTo(point.title, point.coords)}
            className="flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
          >
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Itinéraire</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onToggleSave({
                name: point.title,
                address: point.address,
                lat: point.coords.lat,
                lng: point.coords.lng,
                placeId: point.placeId,
              })
            }
            className={`flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors ${
              saved
                ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Bookmark
              className={`h-3.5 w-3.5 ${
                saved ? 'fill-amber-600 text-amber-600 dark:fill-amber-400 dark:text-amber-400' : ''
              }`}
              aria-hidden="true"
            />
            <span>{saved ? 'Enregistré' : 'Enregistrer'}</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onExploreNearbyAt(point.coords)}
            className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
          >
            Lieux à proximité de ce point
          </button>
          <a
            href={buildGoogleMapsShareUrl(point.coords, point.placeId)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline dark:text-slate-300 dark:hover:text-white"
          >
            <span>Google Maps</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>

        {point.isLoading && (
          <div className="space-y-2 pt-2">
            <div className="h-3 w-36 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            <div className="h-10 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
          </div>
        )}

        {!point.isLoading && point.nearbyMatches.length > 0 && (
          <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Lieux détectés à cet endroit
            </h3>
            <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
              {point.nearbyMatches.map((match) => (
                <li key={match.id}>
                  <button
                    type="button"
                    onClick={() => onSelectPlaceSummary(match)}
                    className="flex w-full items-center justify-between gap-2 py-2 text-left transition-colors hover:text-blue-700 dark:hover:text-blue-400"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {match.displayName}
                      </div>
                      {(match.primaryTypeDisplayName || match.rating != null) && (
                        <div className="truncate text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          {match.primaryTypeDisplayName ?? ''}
                          {match.primaryTypeDisplayName && match.rating != null
                            ? ' · '
                            : ''}
                          {match.rating != null
                            ? `${match.rating.toFixed(1).replace('.', ',')} ★`
                            : ''}
                        </div>
                      )}
                    </div>
                    <span className="shrink-0 text-xs font-medium text-blue-700 dark:text-blue-400">
                      Fiche
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <SearchBox
          biasCenter={activeCenter}
          onPlaceSelected={onSearchSelect}
          placeholder="Rechercher un magasin, hôtel, lieu, adresse…"
        />
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Recherchez un commerce ou hôtel, ou touchez directement un lieu sur la carte pour voir sa fiche complète.
        </p>
      </div>

      {/* GPS Live Position Panel */}
      <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/60">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Position GPS
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            {geoStatus === 'watching' && (
              <span className="h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-400" />
            )}
            {geoStatus === 'watching' && 'Suivi actif'}
            {geoStatus === 'active' && 'Position acquise'}
            {geoStatus === 'locating' && 'Recherche…'}
            {geoStatus === 'idle' && 'En attente'}
            {(geoStatus === 'denied' ||
              geoStatus === 'unavailable' ||
              geoStatus === 'error') &&
              'Indisponible'}
          </span>
        </div>

        {geoLocation ? (
          <div className="mt-3 space-y-3">
            {(userAddress || isResolvingUserAddress) && (
              <div className="rounded-lg border border-slate-200/90 bg-white px-3 py-2 dark:border-slate-700/80 dark:bg-slate-900/70">
                <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  Adresse détectée
                </div>
                <div className="mt-0.5 text-xs font-medium leading-snug text-slate-800 dark:text-slate-100">
                  {userAddress ?? 'Recherche de l’adresse…'}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-slate-400 dark:text-slate-500">
                  Latitude
                </div>
                <div className="mt-0.5 font-mono font-medium text-slate-900 tabular-nums dark:text-slate-100">
                  {formatCoordDecimal(geoLocation.coords.lat)}
                </div>
              </div>
              <div>
                <div className="text-slate-400 dark:text-slate-500">
                  Longitude
                </div>
                <div className="mt-0.5 font-mono font-medium text-slate-900 tabular-nums dark:text-slate-100">
                  {formatCoordDecimal(geoLocation.coords.lng)}
                </div>
              </div>
              <div>
                <div className="text-slate-400 dark:text-slate-500">
                  Précision
                </div>
                {(() => {
                  const acc = describeGpsAccuracyFr(geoLocation.accuracy);
                  return (
                    <div className="mt-0.5 flex items-center gap-1.5 font-mono text-slate-800 tabular-nums dark:text-slate-200">
                      <span>± {Math.round(geoLocation.accuracy)} m</span>
                      <span
                        className={`font-sans text-[11px] font-medium ${
                          acc.tone === 'high'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : acc.tone === 'medium'
                              ? 'text-blue-700 dark:text-blue-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        ({acc.label})
                      </span>
                    </div>
                  );
                })()}
              </div>
              <div>
                <div className="text-slate-400 dark:text-slate-500">
                  {geoLocation.altitude !== null ? 'Vitesse · Alt.' : 'Vitesse'}
                </div>
                <div className="mt-0.5 font-mono text-slate-800 tabular-nums dark:text-slate-200">
                  {geoLocation.speed != null
                    ? `${Math.round(geoLocation.speed * 3.6)} km/h`
                    : 'Statique'}
                  {geoLocation.altitude !== null
                    ? ` · ${Math.round(geoLocation.altitude)} m`
                    : ''}
                </div>
              </div>
            </div>

            {(onRouteFromGps || onExploreTransitNearby) && (
              <div className="grid grid-cols-2 gap-2">
                {onRouteFromGps && (
                  <button
                    type="button"
                    onClick={onRouteFromGps}
                    className="flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
                  >
                    <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Partir d’ici</span>
                  </button>
                )}
                {onExploreTransitNearby && (
                  <button
                    type="button"
                    onClick={onExploreTransitNearby}
                    className="flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Compass className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                    <span>Transports proches</span>
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={onLocateOnce}
                disabled={geoStatus === 'locating'}
                className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Actualiser</span>
              </button>

              <button
                type="button"
                onClick={onToggleWatch}
                className={`flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                  isWatching
                    ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isWatching ? 'Arrêter le suivi' : 'Suivi continu'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void handleCopy(
                    `${formatCoordDecimal(geoLocation.coords.lat)}, ${formatCoordDecimal(geoLocation.coords.lng)}`,
                    'gps-coords'
                  )
                }
                className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {copiedKey === 'gps-coords' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Copié</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copier</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  const shareUrl = buildGoogleMapsShareUrl(geoLocation.coords);
                  if (navigator.share) {
                    void navigator
                      .share({
                        title: 'Ma position actuelle',
                        url: shareUrl,
                      })
                      .catch(() => {
                        void handleCopy(shareUrl, 'gps-share');
                      });
                  } else {
                    void handleCopy(shareUrl, 'gps-share');
                  }
                }}
                className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {copiedKey === 'gps-share' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Lien copié</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Partager</span>
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-2.5 space-y-3">
            {geoError ? (
              <p className="text-xs leading-relaxed text-red-700 dark:text-red-400">
                {geoError}
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Activez la géolocalisation pour afficher votre position exacte, votre rayon de précision et les lieux autour de vous.
              </p>
            )}
            <button
              type="button"
              onClick={onLocateOnce}
              disabled={geoStatus === 'locating'}
              className="flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-700 dark:hover:bg-blue-800"
            >
              {geoStatus === 'locating' ? (
                <Compass className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <LocateFixed className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {geoStatus === 'locating'
                  ? 'Localisation en cours…'
                  : 'Localiser ma position'}
              </span>
            </button>
          </div>
        )}
      </section>

      {selectedPlace && renderPlaceDetailCard(selectedPlace)}
      {!selectedPlace && inspectedPoint && renderInspectedPointCard(inspectedPoint)}

      {!selectedPlace && !inspectedPoint && (
        <div className="border-t border-slate-200 pt-5 text-center dark:border-slate-800">
          <Search
            className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-600"
            aria-hidden="true"
          />
          <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            Aucun repère sélectionné
          </p>
          <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
            Touchez la carte ou recherchez un lieu pour afficher sa fiche détaillée.
          </p>
        </div>
      )}
    </div>
  );
}
