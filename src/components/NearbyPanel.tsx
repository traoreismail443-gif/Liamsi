import React from 'react';
import { Bookmark, MapPin, Navigation } from 'lucide-react';
import type {
  LatLngPoint,
  NearbyCategoryId,
  PlaceSummary,
} from '../types/location';
import {
  formatBusinessStatusFr,
  formatDistance,
  formatPriceLevelFr,
  haversineDistanceMeters,
  NEARBY_CATEGORIES,
  SEARCH_RADII,
} from '../utils/geo';

interface NearbyPanelProps {
  searchCenter: LatLngPoint;
  centerLabel: string;
  category: NearbyCategoryId;
  radiusMeters: number;
  places: PlaceSummary[];
  isLoading: boolean;
  error: string | null;
  onCategoryChange: (cat: NearbyCategoryId) => void;
  onRadiusChange: (radius: number) => void;
  onRetry: () => void;
  onSelectPlace: (place: PlaceSummary) => void;
  onRouteTo: (label: string, coords: LatLngPoint) => void;
  isSaved: (lat: number, lng: number, placeId?: string) => boolean;
  onToggleSave: (item: {
    name: string;
    address: string;
    lat: number;
    lng: number;
    placeId?: string;
    category?: string;
  }) => void;
}

export function NearbyPanel({
  searchCenter,
  centerLabel,
  category,
  radiusMeters,
  places,
  isLoading,
  error,
  onCategoryChange,
  onRadiusChange,
  onRetry,
  onSelectPlace,
  onRouteTo,
  isSaved,
  onToggleSave,
}: NearbyPanelProps) {
  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Autour de : {centerLabel}
          </h2>
        </div>

        {/* Category segmented buttons */}
        <div
          role="tablist"
          aria-label="Catégories de lieux"
          className="flex flex-wrap gap-1.5"
        >
          {NEARBY_CATEGORIES.map((cat) => {
            const active = cat.id === category;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onCategoryChange(cat.id)}
                className={`h-9 shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Radius segmented control */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Rayon
          </span>
          <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {SEARCH_RADII.map((r) => {
              const active = r.value === radiusMeters;
              return (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => onRadiusChange(r.value)}
                  className={`h-7 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors tabular-nums ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {r.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Results list */}
      <div className="border-t border-slate-200 pt-2 dark:border-slate-800">
        {isLoading && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="space-y-2 py-3.5">
                <div className="h-4 w-3/5 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                <div className="h-3 w-4/5 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        )}

        {!isLoading && error && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <p>{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 font-semibold text-red-900 underline hover:text-red-700 dark:text-red-100"
            >
              Réessayer
            </button>
          </div>
        )}

        {!isLoading && !error && places.length === 0 && (
          <div className="py-10 text-center">
            <MapPin
              className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-600"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
              Aucun résultat dans ce rayon
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Essayez d’élargir le rayon de recherche ou de changer de catégorie.
            </p>
          </div>
        )}

        {!isLoading && !error && places.length > 0 && (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {places.map((place, index) => {
              const dist = haversineDistanceMeters(
                searchCenter,
                place.location
              );
              const saved = isSaved(
                place.location.lat,
                place.location.lng,
                place.id
              );
              const priceLabel = formatPriceLevelFr(place.priceLevel);
              const closedLabel = formatBusinessStatusFr(place.businessStatus);

              return (
                <li key={place.id} className="py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectPlace(place)}
                      className="group min-w-0 flex-1 text-left"
                    >
                      <div className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-blue-400">
                        <span className="mr-1.5 font-mono text-xs text-slate-400 tabular-nums dark:text-slate-500">
                          {index + 1}.
                        </span>
                        {place.displayName}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-slate-700 tabular-nums dark:text-slate-300">
                          {formatDistance(dist)}
                        </span>
                        {place.rating != null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {place.rating.toFixed(1).replace('.', ',')} ★
                              {place.userRatingCount
                                ? ` (${place.userRatingCount})`
                                : ''}
                            </span>
                          </>
                        )}
                        {place.primaryTypeDisplayName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{place.primaryTypeDisplayName}</span>
                          </>
                        )}
                        {priceLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{priceLabel}</span>
                          </>
                        )}
                        {closedLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-red-700 dark:text-red-400">
                              {closedLabel}
                            </span>
                          </>
                        )}
                      </div>

                      {place.formattedAddress && (
                        <div className="mt-1 truncate text-xs text-slate-400 dark:text-slate-500">
                          {place.formattedAddress}
                        </div>
                      )}
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onRouteTo(place.displayName, place.location)
                        }
                        title="Calculer l’itinéraire"
                        aria-label={`Itinéraire vers ${place.displayName}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-blue-800 dark:hover:bg-blue-950/50 dark:hover:text-blue-400"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onToggleSave({
                            name: place.displayName,
                            address: place.formattedAddress,
                            lat: place.location.lat,
                            lng: place.location.lng,
                            placeId: place.id,
                            category: place.primaryTypeDisplayName ?? undefined,
                          })
                        }
                        title={saved ? 'Retirer des favoris' : 'Enregistrer'}
                        aria-label={
                          saved
                            ? `Retirer ${place.displayName} des favoris`
                            : `Enregistrer ${place.displayName}`
                        }
                        className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                          saved
                            ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-400'
                            : 'border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        <Bookmark
                          className={`h-3.5 w-3.5 ${saved ? 'fill-amber-600 dark:fill-amber-400' : ''}`}
                        />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
