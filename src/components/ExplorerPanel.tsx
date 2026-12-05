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
  onLocateOnce: () => void;
  onToggleWatch: () => void;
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
  onLocateOnce,
  onToggleWatch,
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
      <section className="space-y-4 border-t border-slate-200 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold leading-snug text-slate-900">
              {place.displayName}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
              {place.primaryTypeDisplayName && (
                <span>{place.primaryTypeDisplayName}</span>
              )}
              {place.rating != null && (
                <>
                  {place.primaryTypeDisplayName && (
                    <span aria-hidden="true">·</span>
                  )}
                  <span className="font-medium text-slate-700 tabular-nums">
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
                        ? 'font-medium text-red-700'
                        : place.isOpenNow
                          ? 'font-medium text-emerald-700'
                          : 'font-medium text-red-700'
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
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {currentPhoto && (
          <div className="space-y-1.5">
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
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
                        : 'border-slate-200 opacity-75 hover:opacity-100'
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
            <p className="text-[11px] text-slate-400">
              Photo :{' '}
              {sanitizeExternalUrl(currentPhoto.authorUri) ? (
                <a
                  href={sanitizeExternalUrl(currentPhoto.authorUri)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-slate-600"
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
            <div className="h-3.5 w-3/4 animate-pulse rounded bg-slate-100" />
            <div className="h-3.5 w-1/2 animate-pulse rounded bg-slate-100" />
          </div>
        )}

        {detailsError && (
          <p className="text-xs text-amber-700">{detailsError}</p>
        )}

        {place.editorialSummary && (
          <p className="text-sm leading-relaxed text-slate-600">
            {place.editorialSummary}
          </p>
        )}

        {/* Action bar */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onRouteTo(place.displayName, place.location)}
            className="flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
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
            className={`flex h-10 items-center justify-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              saved
                ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Bookmark
              className={`h-3.5 w-3.5 ${saved ? 'fill-amber-600 text-amber-600' : ''}`}
              aria-hidden="true"
            />
            <span>{saved ? 'Enregistré' : 'Enregistrer'}</span>
          </button>
        </div>

        {/* Structured details */}
        <dl className="divide-y divide-slate-100 border-y border-slate-100 text-xs">
          {place.formattedAddress && (
            <div className="py-2.5">
              <dt className="text-slate-400">Adresse</dt>
              <dd className="mt-0.5 text-sm text-slate-800">
                {place.formattedAddress}
              </dd>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 py-2.5">
            <div>
              <dt className="text-slate-400">Coordonnées GPS</dt>
              <dd className="mt-0.5 font-mono text-xs text-slate-800 tabular-nums">
                {coordString}
              </dd>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(coordString, 'place-coords')}
              className="flex h-8 items-center gap-1.5 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
            >
              {copiedKey === 'place-coords' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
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
                <dt className="text-slate-400">Téléphone</dt>
                <dd className="mt-0.5 text-sm text-slate-800 tabular-nums">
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
                <dt className="text-slate-400">Site web</dt>
                <dd className="mt-0.5 truncate text-sm text-blue-700">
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
                className="flex w-full items-center justify-between text-left text-xs font-medium text-slate-700 hover:text-slate-950"
              >
                <span>Horaires d’ouverture</span>
                <span className="text-blue-700">
                  {hoursExpanded ? 'Masquer' : 'Afficher'}
                </span>
              </button>
              {hoursExpanded && (
                <ul className="mt-2 space-y-1 text-xs text-slate-600">
                  {place.weekdayDescriptions.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {(place.parkingSummary || place.wheelchairAccessible !== null && place.wheelchairAccessible !== undefined) && (
            <div className="space-y-1 py-2.5">
              <dt className="text-slate-400">Services & accès</dt>
              <dd className="text-xs text-slate-700">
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
            <h3 className="text-xs font-semibold text-slate-700">
              Avis récents
            </h3>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/60 px-3">
              {place.reviews.map((rev, idx) => (
                <li key={`${rev.authorName}-${idx}`} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-slate-800">
                      {rev.authorName}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                      {rev.rating != null && (
                        <span className="inline-flex items-center gap-0.5 font-semibold text-slate-700">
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
                    <p className="mt-1 line-clamp-3 leading-relaxed text-slate-600">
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
            className="text-xs font-medium text-blue-700 hover:underline"
          >
            Voir les lieux autour de ce point
          </button>
          <a
            href={safeMapsUri}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline whitespace-nowrap"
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
      <section className="space-y-4 border-t border-slate-200 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold leading-snug text-slate-900">
              {point.title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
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
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                Décimal (WGS84)
              </div>
              <div className="mt-0.5 font-mono text-xs font-medium text-slate-900 tabular-nums">
                {coordString}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(coordString, 'inspected-coords')}
              className="flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              {copiedKey === 'inspected-coords' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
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
          <div className="mt-2 border-t border-slate-200/80 pt-2">
            <div className="text-[11px] font-medium text-slate-500">DMS</div>
            <div className="mt-0.5 font-mono text-xs text-slate-700 tabular-nums">
              {dmsString}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onRouteTo(point.title, point.coords)}
            className="flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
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
            className={`flex h-10 items-center justify-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              saved
                ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Bookmark
              className={`h-3.5 w-3.5 ${saved ? 'fill-amber-600 text-amber-600' : ''}`}
              aria-hidden="true"
            />
            <span>{saved ? 'Enregistré' : 'Enregistrer'}</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onExploreNearbyAt(point.coords)}
            className="text-xs font-medium text-blue-700 hover:underline"
          >
            Lieux à proximité de ce point
          </button>
          <a
            href={buildGoogleMapsShareUrl(point.coords, point.placeId)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline whitespace-nowrap"
          >
            <span>Google Maps</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>

        {point.isLoading && (
          <div className="space-y-2 pt-2">
            <div className="h-3 w-36 animate-pulse rounded bg-slate-100" />
            <div className="h-10 w-full animate-pulse rounded bg-slate-100" />
          </div>
        )}

        {!point.isLoading && point.nearbyMatches.length > 0 && (
          <div className="border-t border-slate-100 pt-3">
            <h3 className="text-xs font-semibold text-slate-500">
              Lieux détectés à cet endroit
            </h3>
            <ul className="mt-2 divide-y divide-slate-100">
              {point.nearbyMatches.map((match) => (
                <li key={match.id}>
                  <button
                    type="button"
                    onClick={() => onSelectPlaceSummary(match)}
                    className="flex w-full items-center justify-between gap-2 py-2 text-left transition-colors hover:text-blue-700"
                  >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-slate-900">
                          {match.displayName}
                        </div>
                        {(match.primaryTypeDisplayName || match.rating != null) && (
                          <div className="truncate text-xs text-slate-500 tabular-nums">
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
                      <span className="shrink-0 text-xs font-medium text-blue-700">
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
        <p className="mt-2 text-xs text-slate-500">
          Recherchez un commerce ou hôtel, ou touchez directement un lieu sur la carte pour voir sa fiche complète.
        </p>
      </div>

      {/* GPS Live Position Panel */}
      <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Position GPS
          </h2>
          <span className="text-xs font-medium text-slate-600">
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
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-slate-400">Latitude</div>
                <div className="mt-0.5 font-mono font-medium text-slate-900 tabular-nums">
                  {formatCoordDecimal(geoLocation.coords.lat)}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Longitude</div>
                <div className="mt-0.5 font-mono font-medium text-slate-900 tabular-nums">
                  {formatCoordDecimal(geoLocation.coords.lng)}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Précision</div>
                <div className="mt-0.5 font-mono text-slate-800 tabular-nums">
                  ± {Math.round(geoLocation.accuracy)} m
                </div>
              </div>
              <div>
                <div className="text-slate-400">Vitesse</div>
                <div className="mt-0.5 font-mono text-slate-800 tabular-nums">
                  {geoLocation.speed != null
                    ? `${Math.round(geoLocation.speed * 3.6)} km/h`
                    : 'Statique'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onLocateOnce}
                disabled={geoStatus === 'locating'}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
              >
                <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Actualiser</span>
              </button>

              <button
                type="button"
                onClick={onToggleWatch}
                className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  isWatching
                    ? 'border-blue-600 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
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
                className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                {copiedKey === 'gps-coords' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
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
                className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                {copiedKey === 'gps-share' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Lien copié</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Partager ma position</span>
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-2.5 space-y-3">
            {geoError ? (
              <p className="text-xs leading-relaxed text-red-700">{geoError}</p>
            ) : (
              <p className="text-xs leading-relaxed text-slate-600">
                Activez la géolocalisation pour afficher votre position exacte, votre rayon de précision et les lieux autour de vous.
              </p>
            )}
            <button
              type="button"
              onClick={onLocateOnce}
              disabled={geoStatus === 'locating'}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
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
        <div className="border-t border-slate-200 pt-5 text-center">
          <Search
            className="mx-auto h-6 w-6 text-slate-300"
            aria-hidden="true"
          />
          <p className="mt-2 text-xs font-medium text-slate-600">
            Aucun repère sélectionné
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Touchez la carte ou recherchez un lieu pour afficher sa fiche détaillée.
          </p>
        </div>
      )}
    </div>
  );
}
