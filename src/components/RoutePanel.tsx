import React from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Bike,
  Bus,
  Car,
  ChevronRight,
  Clock,
  Compass,
  Crosshair,
  Footprints,
  LocateFixed,
  MapPin,
  Maximize2,
  TrainFront,
  TramFront,
  Trash2,
} from 'lucide-react';
import type {
  LatLngPoint,
  RouteEndpoint,
  RouteModeComparisonState,
  RouteOptions,
  RouteResultSummary,
  RouteStepSummary,
  TransitBadgeItem,
  TransitFilterMode,
  TransitPreferenceMode,
  TransitScheduleMode,
} from '../types/location';
import {
  formatDistance,
  formatDurationMillis,
  formatEtaFromMillis,
  formatLocalDateTimeInput,
} from '../utils/geo';
import { RouteComparisonChart } from './RouteComparisonChart';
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
  modeComparison?: RouteModeComparisonState | null;
  isLoading: boolean;
  error: string | null;
  onOriginChange: (endpoint: RouteEndpoint | null) => void;
  onDestinationChange: (endpoint: RouteEndpoint | null) => void;
  onTogglePickEndpoint: (target: 'origin' | 'destination') => void;
  onSwapEndpoints: () => void;
  onTravelModeChange: (mode: google.maps.TravelModeString) => void;
  onRouteOptionsChange: (next: RouteOptions) => void;
  onSelectRouteIndex: (index: number) => void;
  onFocusStep: (step: RouteStepSummary, index: number, customLoc?: LatLngPoint | null) => void;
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
  { id: 'TRANSIT', label: 'Transports', Icon: TrainFront },
  { id: 'WALKING', label: 'À pied', Icon: Footprints },
  { id: 'BICYCLING', label: 'Vélo', Icon: Bike },
];

const TRANSIT_SCHEDULE_OPTIONS: Array<{
  id: TransitScheduleMode;
  label: string;
}> = [
  { id: 'now', label: 'Partir maintenant' },
  { id: 'depart_at', label: 'Départ à' },
  { id: 'arrive_by', label: 'Arrivée à' },
];

const TRANSIT_MODE_CHIPS: Array<{
  id: string;
  label: string;
  modes: TransitFilterMode[];
}> = [
  { id: 'subway', label: 'Métro', modes: ['SUBWAY'] },
  { id: 'rail', label: 'Train / RER', modes: ['TRAIN', 'RAIL'] },
  { id: 'bus', label: 'Bus', modes: ['BUS'] },
  { id: 'tram', label: 'Tram', modes: ['TRAM'] },
];

const TRANSIT_PREFERENCE_OPTIONS: Array<{
  id: TransitPreferenceMode;
  label: string;
}> = [
  { id: 'DEFAULT', label: 'Optimal' },
  { id: 'LESS_WALKING', label: 'Moins de marche' },
  { id: 'FEWER_TRANSFERS', label: 'Moins de corresp.' },
];

function TransitVehicleBadgeIcon({ vehicleType }: { vehicleType?: string }) {
  switch (vehicleType) {
    case 'BUS':
    case 'INTERCITY_BUS':
    case 'TROLLEYBUS':
      return <Bus className="h-3 w-3 shrink-0" aria-hidden="true" />;
    case 'TRAM':
    case 'LIGHT_RAIL':
      return <TramFront className="h-3 w-3 shrink-0" aria-hidden="true" />;
    default:
      return <TrainFront className="h-3 w-3 shrink-0" aria-hidden="true" />;
  }
}

function TransitBadgeChain({ badges }: { badges: TransitBadgeItem[] }) {
  if (badges.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {badges.map((badge, idx) => (
        <React.Fragment key={`${badge.kind}-${badge.label}-${idx}`}>
          {idx > 0 && (
            <ChevronRight
              className="h-3 w-3 shrink-0 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
          )}
          {badge.kind === 'WALK' ? (
            <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-600 tabular-nums dark:text-slate-300">
              <Footprints className="h-3 w-3 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span>{badge.label}</span>
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-bold leading-none shadow-xs"
              style={{
                backgroundColor: badge.bgColor ?? '#1d4ed8',
                color: badge.textColor ?? '#ffffff',
              }}
            >
              <TransitVehicleBadgeIcon vehicleType={badge.vehicleType} />
              <span>{badge.label}</span>
            </span>
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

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
  modeComparison,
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
  const toggleTransitModeGroup = (modes: TransitFilterMode[]) => {
    const current = new Set(routeOptions.transitAllowedModes);
    const allPresent = modes.every((m) => current.has(m));
    if (allPresent) {
      modes.forEach((m) => current.delete(m));
    } else {
      modes.forEach((m) => current.add(m));
    }
    onRouteOptionsChange({
      ...routeOptions,
      transitAllowedModes: Array.from(current),
    });
  };

  const isTransit = travelMode === 'TRANSIT';

  return (
    <div className="space-y-4">
      {/* Travel mode segmented selector */}
      <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
        {TRAVEL_MODES.map(({ id, label, Icon }) => {
          const active = travelMode === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onTravelModeChange(id)}
              className={`flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium transition-colors ${
                active
                  ? 'bg-white font-semibold text-blue-700 shadow-sm dark:bg-slate-700 dark:text-blue-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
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
            className={`h-8 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors ${
              routeOptions.avoidTolls
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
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
            className={`h-8 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors ${
              routeOptions.avoidHighways
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            Sans autoroutes
          </button>
        </div>
      )}

      {/* Transit Schedule & Mode Preferences */}
      {isTransit && (
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-900/70">
            {TRANSIT_SCHEDULE_OPTIONS.map((opt) => {
              const active = routeOptions.transitScheduleMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onRouteOptionsChange({
                      ...routeOptions,
                      transitScheduleMode: opt.id,
                      transitDateTime:
                        opt.id !== 'now' && !routeOptions.transitDateTime
                          ? formatLocalDateTimeInput(new Date())
                          : routeOptions.transitDateTime,
                    })
                  }
                  className={`h-8 rounded-md px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white font-semibold text-blue-700 shadow-xs dark:bg-slate-700 dark:text-blue-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {routeOptions.transitScheduleMode !== 'now' && (
            <div className="flex items-center gap-2">
              <Clock
                className="h-3.5 w-3.5 shrink-0 text-blue-700 dark:text-blue-400"
                aria-hidden="true"
              />
              <input
                type="datetime-local"
                aria-label={
                  routeOptions.transitScheduleMode === 'depart_at'
                    ? 'Heure de départ souhaitée'
                    : 'Heure d’arrivée souhaitée'
                }
                value={
                  routeOptions.transitDateTime ||
                  formatLocalDateTimeInput(new Date())
                }
                onChange={(e) =>
                  onRouteOptionsChange({
                    ...routeOptions,
                    transitDateTime: e.target.value,
                  })
                }
                className="h-8 flex-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:[color-scheme:dark]"
              />
            </div>
          )}

          {/* Modes filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onRouteOptionsChange({
                  ...routeOptions,
                  transitAllowedModes: [],
                })
              }
              className={`h-7 rounded-md border px-2 text-[11px] font-medium transition-colors ${
                routeOptions.transitAllowedModes.length === 0
                  ? 'border-blue-600 bg-blue-50 font-semibold text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              Tous
            </button>
            {TRANSIT_MODE_CHIPS.map((chip) => {
              const active = chip.modes.every((m) =>
                routeOptions.transitAllowedModes.includes(m)
              );
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleTransitModeGroup(chip.modes)}
                  className={`h-7 rounded-md border px-2 text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50 font-semibold text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {/* Routing preference */}
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2 dark:border-slate-700/70">
            {TRANSIT_PREFERENCE_OPTIONS.map((pref) => {
              const active = routeOptions.transitPreferenceMode === pref.id;
              return (
                <button
                  key={pref.id}
                  type="button"
                  onClick={() =>
                    onRouteOptionsChange({
                      ...routeOptions,
                      transitPreferenceMode: pref.id,
                    })
                  }
                  className={`h-7 rounded-md px-2 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-blue-700 dark:text-white'
                      : 'text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {pref.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Origin & Destination inputs */}
      <div className="space-y-2.5">
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Départ (A)
            </label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onUseGpsOrigin}
                disabled={isLocatingGps}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline disabled:opacity-60 dark:text-blue-400"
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
                    ? 'font-semibold text-blue-700 underline dark:text-blue-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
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
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          <button
            type="button"
            onClick={onSwapEndpoints}
            aria-label="Inverser départ et arrivée"
            className="mx-2 flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
          </button>
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Destination (B)
            </label>
            <button
              type="button"
              onClick={() => onTogglePickEndpoint('destination')}
              aria-pressed={pickingEndpoint === 'destination'}
              className={`inline-flex items-center gap-1 text-xs font-medium transition-colors ${
                pickingEndpoint === 'destination'
                  ? 'font-semibold text-blue-700 underline dark:text-blue-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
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
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
            Touchez un point ou un lieu sur la carte pour définir{' '}
            {pickingEndpoint === 'origin' ? 'le départ (A)' : 'la destination (B)'}.
          </div>
        )}
      </div>

      {/* Route Result */}
      <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
        {isLoading && (
          <div className="space-y-3 py-2">
            <div className="h-6 w-32 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            <div className="h-4 w-48 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            <div className="h-24 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
          </div>
        )}

        {!isLoading && error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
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

        {!isLoading && !error && routeSummary && (
          <div className="space-y-4">
            {/* Summary Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
              {isTransit &&
              (routeSummary.departureTimeText || routeSummary.arrivalTimeText) ? (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Départ — Arrivée
                      </div>
                      <div className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
                        {routeSummary.departureTimeText ?? '—'} —{' '}
                        {routeSummary.arrivalTimeText ?? '—'}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 tabular-nums dark:text-slate-300">
                        {routeSummary.walkingSeconds != null &&
                          routeSummary.walkingSeconds >= 60 && (
                            <span>
                              dont{' '}
                              {formatDurationMillis(
                                routeSummary.walkingSeconds * 1000
                              )}{' '}
                              à pied
                            </span>
                          )}
                        {routeSummary.transitFareText && (
                          <>
                            {routeSummary.walkingSeconds != null &&
                              routeSummary.walkingSeconds >= 60 && (
                                <span aria-hidden="true">·</span>
                              )}
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Tarif {routeSummary.transitFareText}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xl font-bold text-blue-700 tabular-nums dark:text-blue-400">
                        {formatDurationMillis(routeSummary.durationMillis)}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        {formatDistance(routeSummary.distanceMeters)}
                      </div>
                    </div>
                  </div>

                  {routeSummary.transitBadges &&
                    routeSummary.transitBadges.length > 0 && (
                      <TransitBadgeChain badges={routeSummary.transitBadges} />
                    )}
                </div>
              ) : (
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Durée estimée
                    </div>
                    <div className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
                      {formatDurationMillis(routeSummary.durationMillis)}
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
                      Arrivée vers{' '}
                      {formatEtaFromMillis(routeSummary.durationMillis)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Distance
                    </div>
                    <div className="mt-0.5 font-mono text-base font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                      {formatDistance(routeSummary.distanceMeters)}
                    </div>
                  </div>
                </div>
              )}

              <div className="mt-3 flex items-center gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-700">
                <button
                  type="button"
                  onClick={onRecenterRoute}
                  className="flex h-8 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Recentrer</span>
                </button>
                <button
                  type="button"
                  onClick={onClearRoute}
                  className="flex h-8 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Effacer</span>
                </button>
              </div>
            </div>

            {modeComparison && (
              <RouteComparisonChart
                comparison={modeComparison}
                activeTravelMode={travelMode}
                onSelectTravelMode={onTravelModeChange}
              />
            )}

            {routeSummary.warnings && routeSummary.warnings.length > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{routeSummary.warnings[0]}</span>
              </div>
            )}

            {/* Alternatives */}
            {routeSummary.alternatives.length > 1 && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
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
                        className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-xs transition-colors ${
                          selected
                            ? 'border-blue-600 bg-blue-50/70 text-slate-900 dark:border-blue-500 dark:bg-blue-950/50 dark:text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          {isTransit &&
                          (alt.departureTimeText || alt.arrivalTimeText) ? (
                            <div className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                              {alt.departureTimeText ?? '—'} —{' '}
                              {alt.arrivalTimeText ?? '—'}
                              {alt.transitFareText && (
                                <span className="ml-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                  · {alt.transitFareText}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="truncate font-semibold">
                              {alt.description}
                            </div>
                          )}

                          {isTransit &&
                          alt.transitBadges &&
                          alt.transitBadges.length > 0 ? (
                            <TransitBadgeChain badges={alt.transitBadges} />
                          ) : (
                            <div className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                              {formatDistance(alt.distanceMeters)}
                            </div>
                          )}
                        </div>
                        <span
                          className={`shrink-0 font-semibold tabular-nums ${
                            selected
                              ? 'text-blue-700 dark:text-blue-400'
                              : 'text-slate-700 dark:text-slate-200'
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

            {/* Steps / Google Maps-style Vertical Transit Timeline */}
            {routeSummary.steps.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {isTransit
                    ? `Détail du trajet (${routeSummary.steps.length} étapes)`
                    : `Étapes du trajet (${routeSummary.steps.length})`}
                </h3>

                {isTransit ? (
                  <ol className="mt-2.5 space-y-2.5">
                    {routeSummary.steps.map((step, idx) => {
                      const td = step.transitDetails;
                      const isFocused = focusedStepIndex === idx;

                      if (td) {
                        return (
                          <li
                            key={`transit-${idx}-${td.lineShortName}`}
                            className={`rounded-xl border p-3 transition-colors ${
                              isFocused
                                ? 'border-blue-500 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/40'
                                : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-800/60'
                            }`}
                          >
                            <div className="flex gap-3">
                              {/* Vertical colored transit line rail */}
                              <div className="flex flex-col items-center py-1">
                                <span
                                  className="h-3 w-3 shrink-0 rounded-full border-2 border-white shadow-xs dark:border-slate-900"
                                  style={{ backgroundColor: td.lineColor }}
                                />
                                <span
                                  className="my-1 w-1 flex-1 rounded-full"
                                  style={{ backgroundColor: td.lineColor }}
                                />
                                <span
                                  className="h-3 w-3 shrink-0 rounded-full border-2 border-white shadow-xs dark:border-slate-900"
                                  style={{ backgroundColor: td.lineColor }}
                                />
                              </div>

                              <div className="min-w-0 flex-1 space-y-2.5">
                                {/* Departure Stop + Exact Time */}
                                <button
                                  type="button"
                                  onClick={() =>
                                    onFocusStep(
                                      step,
                                      idx,
                                      td.departureStopLocation ?? step.startLocation
                                    )
                                  }
                                  className="flex w-full items-baseline justify-between gap-2 text-left hover:text-blue-700 dark:hover:text-blue-400"
                                >
                                  <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {td.departureStopName}
                                  </span>
                                  <span className="shrink-0 font-mono text-xs font-bold text-slate-900 tabular-nums dark:text-white">
                                    {td.departureTimeText ?? '—'}
                                  </span>
                                </button>

                                {/* Line Pill, Vehicle, Headsign, Stops & Frequency */}
                                <div className="rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-slate-900/70">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-bold leading-none shadow-xs"
                                      style={{
                                        backgroundColor: td.lineColor,
                                        color: td.lineTextColor,
                                      }}
                                    >
                                      <TransitVehicleBadgeIcon
                                        vehicleType={td.vehicleType}
                                      />
                                      <span>{td.lineShortName}</span>
                                    </span>
                                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                      {td.vehicleName}
                                    </span>
                                    {td.headsign && (
                                      <span className="text-xs text-slate-600 dark:text-slate-300">
                                        → {td.headsign}
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                                    {td.stopCount > 0 && (
                                      <span>
                                        {td.stopCount} arrêt
                                        {td.stopCount > 1 ? 's' : ''}
                                      </span>
                                    )}
                                    {step.durationSeconds > 0 && (
                                      <>
                                        {td.stopCount > 0 && (
                                          <span aria-hidden="true">·</span>
                                        )}
                                        <span>
                                          {formatDurationMillis(
                                            step.durationSeconds * 1000
                                          )}
                                        </span>
                                      </>
                                    )}
                                    {td.headwayMinutes != null && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span>
                                          Toutes les {td.headwayMinutes} min
                                        </span>
                                      </>
                                    )}
                                    {td.agencyName && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span>{td.agencyName}</span>
                                      </>
                                    )}
                                  </div>
                                </div>

                                {/* Arrival Stop + Exact Time */}
                                <button
                                  type="button"
                                  onClick={() =>
                                    onFocusStep(
                                      step,
                                      idx,
                                      td.arrivalStopLocation ?? step.endLocation
                                    )
                                  }
                                  className="flex w-full items-baseline justify-between gap-2 text-left hover:text-blue-700 dark:hover:text-blue-400"
                                >
                                  <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {td.arrivalStopName}
                                  </span>
                                  <span className="shrink-0 font-mono text-xs font-bold text-slate-900 tabular-nums dark:text-white">
                                    {td.arrivalTimeText ?? '—'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          </li>
                        );
                      }

                      // Walking / transfer step in transit mode
                      return (
                        <li key={`walk-${idx}-${step.distanceMeters}`}>
                          <button
                            type="button"
                            onClick={() => onFocusStep(step, idx)}
                            disabled={!step.startLocation}
                            className={`flex w-full items-start justify-between gap-3 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                              isFocused
                                ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/50'
                                : 'border-dashed border-slate-200 bg-slate-50/60 hover:bg-slate-100/80 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="flex items-start gap-2 text-slate-700 dark:text-slate-200">
                              <Footprints
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400"
                                aria-hidden="true"
                              />
                              <span className="leading-snug">
                                {step.instruction}
                              </span>
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                              {step.durationSeconds >= 60
                                ? `${formatDurationMillis(
                                    step.durationSeconds * 1000
                                  )} · `
                                : ''}
                              {formatDistance(step.distanceMeters)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <ol className="mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto border-y border-slate-100 pr-1 dark:divide-slate-800 dark:border-slate-800">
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
                                ? '-mx-2 rounded bg-blue-50/70 px-2 dark:bg-blue-950/50'
                                : step.startLocation
                                  ? 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                                  : ''
                            }`}
                          >
                            <span className="leading-relaxed text-slate-700 dark:text-slate-200">
                              <span className="mr-1.5 font-mono text-slate-400 tabular-nums dark:text-slate-500">
                                {idx + 1}.
                              </span>
                              {step.instruction}
                            </span>
                            <span className="flex shrink-0 items-center gap-1 font-mono text-slate-500 tabular-nums dark:text-slate-400">
                              {step.startLocation && (
                                <MapPin
                                  className={`h-3 w-3 ${
                                    isFocused
                                      ? 'text-blue-700 dark:text-blue-400'
                                      : 'text-slate-400 dark:text-slate-500'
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
                )}
              </div>
            )}
          </div>
        )}

        {!isLoading && error && modeComparison && (
          <div className="mt-4">
            <RouteComparisonChart
              comparison={modeComparison}
              activeTravelMode={travelMode}
              onSelectTravelMode={onTravelModeChange}
            />
          </div>
        )}

        {!isLoading && !error && !routeSummary && (
          origin && destination && modeComparison ? (
            <RouteComparisonChart
              comparison={modeComparison}
              activeTravelMode={travelMode}
              onSelectTravelMode={onTravelModeChange}
            />
          ) : (
            <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
              {isTransit
                ? 'Sélectionnez un départ, une destination et votre horaire pour consulter les lignes, correspondances et heures de départ/arrivée.'
                : 'Sélectionnez un départ et une destination (ou choisissez directement sur la carte) pour tracer l’itinéraire.'}
            </p>
          )
        )}
      </div>
    </div>
  );
}
