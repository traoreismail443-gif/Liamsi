import React from 'react';
import {
  ArrowUpDown,
  Bike,
  Car,
  Compass,
  Crosshair,
  Footprints,
  LocateFixed,
  MapPin,
  Maximize2,
  TrainFront,
  Trash2,
} from 'lucide-react';
import type {
  LatLngPoint,
  RouteEndpoint,
  RouteOptions,
  RouteResultSummary,
  RouteStepSummary,
} from '../types/location';
import {
  formatDistance,
  formatDurationMillis,
  formatEtaFromMillis,
} from '../utils/geo';
import { SearchBox } from './SearchBox';

interface RoutePanelProps {
  origin: RouteEndpoint | null;
  destination: RouteEndpoint | null;
  travelMode: google.maps.TravelModeString;
  routeOptions: RouteOptions;
  pickingEndpoint: 'origin' | 'destination' | null;
  focusedStepIndex: number | null;
  isLocatingGps: boolean;
  userGps: LatLngPoint | null;
  biasCenter: LatLngPoint;
  routeSummary: RouteResultSummary | null;
  isLoading: boolean;
  error: string | null;
  onOriginChange: (endpoint: RouteEndpoint | null) => void;
  onDestinationChange: (endpoint: RouteEndpoint | null) => void;
  onTogglePickEndpoint: (target: 'origin' | 'destination') => void;
  onSwapEndpoints: () => void;
  onTravelModeChange: (mode: google.maps.TravelModeString) => void;
  onRouteOptionsChange: (next: RouteOptions) => void;
  onSelectRouteIndex: (index: number) => void;
  onFocusStep: (step: RouteStepSummary, index: number) => void;
  onRecenterRoute: () => void;
  onUseGpsOrigin: () => void;
  onClearRoute: () => void;
  onRetry: () => void;
}

const TRAVEL_MODES: Array<{
  id: google.maps.TravelModeString;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'DRIVING', label: 'Voiture', Icon: Car },
  { id: 'WALKING', label: 'À pied', Icon: Footprints },
  { id: 'BICYCLING', label: 'Vélo', Icon: Bike },
  { id: 'TRANSIT', label: 'Transports', Icon: TrainFront },
];

export function RoutePanel({
  origin,
  destination,
  travelMode,
  routeOptions,
  pickingEndpoint,
  focusedStepIndex,
  isLocatingGps,
  userGps,
  biasCenter,
  routeSummary,
  isLoading,
  error,
  onOriginChange,
  onDestinationChange,
  onTogglePickEndpoint,
  onSwapEndpoints,
  onTravelModeChange,
  onRouteOptionsChange,
  onSelectRouteIndex,
  onFocusStep,
  onRecenterRoute,
  onUseGpsOrigin,
  onClearRoute,
  onRetry,
}: RoutePanelProps) {
  return (
    <div className="space-y-4">
      {/* Travel mode segmented selector */}
      <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1">
        {TRAVEL_MODES.map(({ id, label, Icon }) => {
          const active = travelMode === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onTravelModeChange(id)}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white text-blue-700 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Driving options */}
      {travelMode === 'DRIVING' && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={routeOptions.avoidTolls}
            onClick={() =>
              onRouteOptionsChange({
                ...routeOptions,
                avoidTolls: !routeOptions.avoidTolls,
              })
            }
            className={`h-8 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
              routeOptions.avoidTolls
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            Sans péages
          </button>
          <button
            type="button"
            aria-pressed={routeOptions.avoidHighways}
            onClick={() =>
              onRouteOptionsChange({
                ...routeOptions,
                avoidHighways: !routeOptions.avoidHighways,
              })
            }
            className={`h-8 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
              routeOptions.avoidHighways
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            Sans autoroutes
          </button>
        </div>
      )}

      {/* Origin & Destination inputs */}
      <div className="space-y-2.5">
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-600">
              Départ (A)
            </label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onUseGpsOrigin}
                disabled={isLocatingGps}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline disabled:opacity-60"
              >
                {isLocatingGps ? (
                  <Compass className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <LocateFixed className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{userGps ? 'Ma position GPS' : 'Partir de ma position'}</span>
              </button>
              <button
                type="button"
                onClick={() => onTogglePickEndpoint('origin')}
                aria-pressed={pickingEndpoint === 'origin'}
                className={`inline-flex items-center gap-1 text-xs font-medium transition-colors ${
                  pickingEndpoint === 'origin'
                    ? 'text-blue-700 underline font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Crosshair className="h-3 w-3" aria-hidden="true" />
                <span>Carte</span>
              </button>
            </div>
          </div>
          <SearchBox
            initialValue={origin?.label ?? ''}
            biasCenter={biasCenter}
            placeholder="Choisir un point de départ…"
            onPlaceSelected={(place) =>
              onOriginChange({
                label: place.displayName,
                location: place.location,
                coords: place.location,
              })
            }
          />
        </div>

        <div className="flex items-center justify-between">
          <div className="h-px flex-1 bg-slate-200" />
          <button
            type="button"
            onClick={onSwapEndpoints}
            aria-label="Inverser départ et arrivée"
            className="mx-2 flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
          </button>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-600">
              Destination (B)
            </label>
            <button
              type="button"
              onClick={() => onTogglePickEndpoint('destination')}
              aria-pressed={pickingEndpoint === 'destination'}
              className={`inline-flex items-center gap-1 text-xs font-medium transition-colors ${
                pickingEndpoint === 'destination'
                  ? 'text-blue-700 underline font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Crosshair className="h-3 w-3" aria-hidden="true" />
              <span>Choisir sur la carte</span>
            </button>
          </div>
          <SearchBox
            initialValue={destination?.label ?? ''}
            biasCenter={biasCenter}
            placeholder="Choisir une destination…"
            onPlaceSelected={(place) =>
              onDestinationChange({
                label: place.displayName,
                location: place.location,
                coords: place.location,
              })
            }
          />
        </div>

        {pickingEndpoint && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
            Touchez un point ou un lieu sur la carte pour définir{' '}
            {pickingEndpoint === 'origin' ? 'le départ (A)' : 'la destination (B)'}.
          </div>
        )}
      </div>

      {/* Route Result */}
      <div className="border-t border-slate-200 pt-4">
        {isLoading && (
          <div className="space-y-3 py-2">
            <div className="h-6 w-32 animate-pulse rounded bg-slate-100" />
            <div className="h-4 w-48 animate-pulse rounded bg-slate-100" />
            <div className="h-20 w-full animate-pulse rounded bg-slate-100" />
          </div>
        )}

        {!isLoading && error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800"
          >
            <p>{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 font-semibold text-red-900 underline hover:text-red-700"
            >
              Réessayer
            </button>
          </div>
        )}

        {!isLoading && !error && routeSummary && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-slate-500">
                    Durée estimée
                  </div>
                  <div className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                    {formatDurationMillis(routeSummary.durationMillis)}
                  </div>
                  <div className="mt-0.5 text-xs font-medium text-emerald-700 tabular-nums">
                    Arrivée vers {formatEtaFromMillis(routeSummary.durationMillis)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-medium text-slate-500">
                    Distance
                  </div>
                  <div className="mt-0.5 font-mono text-base font-semibold text-slate-800 tabular-nums">
                    {formatDistance(routeSummary.distanceMeters)}
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center gap-2 border-t border-slate-200/80 pt-3">
                <button
                  type="button"
                  onClick={onRecenterRoute}
                  className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Recentrer</span>
                </button>
                <button
                  type="button"
                  onClick={onClearRoute}
                  className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-700 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Effacer</span>
                </button>
              </div>
            </div>

            {routeSummary.alternatives.length > 1 && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold text-slate-500">
                  Itinéraires proposés ({routeSummary.alternatives.length})
                </h3>
                <div className="space-y-1.5">
                  {routeSummary.alternatives.map((alt) => {
                    const selected = alt.index === routeSummary.selectedIndex;
                    return (
                      <button
                        key={alt.index}
                        type="button"
                        onClick={() => onSelectRouteIndex(alt.index)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                          selected
                            ? 'border-blue-600 bg-blue-50/70 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold">
                            {alt.description}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                            {formatDistance(alt.distanceMeters)}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 font-semibold tabular-nums ${
                            selected ? 'text-blue-700' : 'text-slate-700'
                          }`}
                        >
                          {formatDurationMillis(alt.durationMillis)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {routeSummary.steps.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-slate-500">
                  Étapes du trajet ({routeSummary.steps.length})
                </h3>
                <ol className="mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto border-y border-slate-100 pr-1">
                  {routeSummary.steps.map((step, idx) => {
                    const isFocused = focusedStepIndex === idx;
                    return (
                      <li key={`${idx}-${step.distanceMeters}`}>
                        <button
                          type="button"
                          onClick={() => onFocusStep(step, idx)}
                          disabled={!step.startLocation}
                          className={`flex w-full items-start justify-between gap-3 py-2.5 text-left text-xs transition-colors ${
                            isFocused
                              ? 'bg-blue-50/70 px-2 -mx-2 rounded'
                              : step.startLocation
                                ? 'hover:bg-slate-50'
                                : ''
                          }`}
                        >
                          <span className="leading-relaxed text-slate-700">
                            <span className="mr-1.5 font-mono text-slate-400 tabular-nums">
                              {idx + 1}.
                            </span>
                            {step.instruction}
                          </span>
                          <span className="flex shrink-0 items-center gap-1 font-mono text-slate-500 tabular-nums">
                            {step.startLocation && (
                              <MapPin
                                className={`h-3 w-3 ${
                                  isFocused ? 'text-blue-700' : 'text-slate-400'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                            <span>{formatDistance(step.distanceMeters)}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </div>
        )}

        {!isLoading && !error && !routeSummary && (
          <p className="py-4 text-center text-xs text-slate-500">
            Sélectionnez un départ et une destination (ou choisissez directement sur la carte) pour tracer l’itinéraire.
          </p>
        )}
      </div>
    </div>
  );
}
