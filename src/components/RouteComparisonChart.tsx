import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Car, RefreshCw, TrainFront } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import type {
  ModeComparisonStatus,
  RouteModeComparisonState,
} from '../types/location';
import { formatDistance, formatDurationMillis } from '../utils/geo';

interface RouteComparisonChartProps {
  comparison: RouteModeComparisonState;
  activeTravelMode: google.maps.TravelModeString;
  onSelectTravelMode: (mode: google.maps.TravelModeString) => void;
}

interface ChartRow {
  mode: 'DRIVING' | 'TRANSIT';
  label: string;
  minutes: number;
  durationMillis: number | null;
  distanceMeters: number | null;
  formattedDuration: string;
  formattedDistance: string;
  status: ModeComparisonStatus;
  isActive: boolean;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ChartRow }>;
  activeTravelMode: google.maps.TravelModeString;
}

function ComparisonTooltip({
  active,
  payload,
  activeTravelMode,
}: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-md backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95">
      <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
        {row.mode === 'DRIVING' ? (
          <Car className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
        ) : (
          <TrainFront className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
        )}
        <span>{row.mode === 'DRIVING' ? 'Voiture' : 'Transport public'}</span>
      </div>
      {row.status === 'ready' ? (
        <div className="mt-1 space-y-0.5 tabular-nums">
          <div className="font-mono font-bold text-slate-900 dark:text-white">
            {row.formattedDuration}
          </div>
          {row.distanceMeters !== null && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Distance : {row.formattedDistance}
            </div>
          )}
          {activeTravelMode !== row.mode && (
            <div className="pt-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-400">
              Cliquer pour afficher ce trajet
            </div>
          )}
        </div>
      ) : (
        <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
          {row.status === 'loading'
            ? 'Calcul de la durée en cours…'
            : 'Trajet non disponible pour ce mode'}
        </div>
      )}
    </div>
  );
}

export function RouteComparisonChart({
  comparison,
  activeTravelMode,
  onSelectTravelMode,
}: RouteComparisonChartProps) {
  const { isDark } = useTheme();
  const { driving, transit, isAnyLoading, onRetryComparison } = comparison;

  const chartData: ChartRow[] = useMemo(() => {
    const buildRow = (metric: typeof driving): ChartRow => ({
      mode: metric.mode,
      label: metric.label,
      minutes:
        metric.status === 'ready' && metric.durationMinutes !== null
          ? metric.durationMinutes
          : 0,
      durationMillis: metric.durationMillis,
      distanceMeters: metric.distanceMeters,
      formattedDuration:
        metric.status === 'ready' && metric.durationMillis !== null
          ? formatDurationMillis(metric.durationMillis)
          : metric.status === 'loading'
            ? 'Calcul…'
            : 'Indisp.',
      formattedDistance:
        metric.distanceMeters !== null
          ? formatDistance(metric.distanceMeters)
          : '—',
      status: metric.status,
      isActive: activeTravelMode === metric.mode,
    });

    return [buildRow(driving), buildRow(transit)];
  }, [driving, transit, activeTravelMode]);

  const deltaSummary = useMemo(() => {
    if (
      driving.status === 'ready' &&
      transit.status === 'ready' &&
      driving.durationMillis !== null &&
      transit.durationMillis !== null
    ) {
      const diffMs = Math.abs(driving.durationMillis - transit.durationMillis);
      if (diffMs < 60000) {
        return {
          text: 'Durée similaire',
          tone: 'neutral' as const,
        };
      }
      const diffText = formatDurationMillis(diffMs);
      if (driving.durationMillis < transit.durationMillis) {
        return {
          text: `Voiture −${diffText}`,
          tone: 'driving' as const,
        };
      }
      return {
        text: `Transports −${diffText}`,
        tone: 'transit' as const,
      };
    }
    return null;
  }, [driving, transit]);

  if (driving.status === 'idle' && transit.status === 'idle') {
    return null;
  }

  const bothLoading =
    driving.status === 'loading' && transit.status === 'loading';
  const bothUnavailable =
    driving.status === 'unavailable' && transit.status === 'unavailable';

  const maxMinutes = Math.max(
    driving.durationMinutes ?? 0,
    transit.durationMinutes ?? 0
  );
  const axisDomainMax = maxMinutes > 0 ? Math.ceil(maxMinutes * 1.15) : 10;

  return (
    <section
      aria-label="Comparatif des durées selon le mode de transport"
      className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/70"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Comparatif des durées
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Voiture vs transport public
          </p>
        </div>

        {deltaSummary ? (
          <span
            className={`shrink-0 font-mono text-[11px] font-semibold tabular-nums ${
              deltaSummary.tone === 'driving'
                ? 'text-blue-700 dark:text-blue-400'
                : deltaSummary.tone === 'transit'
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {deltaSummary.text}
          </span>
        ) : isAnyLoading ? (
          <span className="shrink-0 text-[11px] font-medium text-slate-400 dark:text-slate-500">
            Calcul…
          </span>
        ) : null}
      </div>

      {bothLoading ? (
        <div className="mt-3 space-y-2.5 py-2" aria-busy="true">
          <div className="flex items-center gap-3">
            <div className="h-3.5 w-16 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            <div className="h-6 flex-1 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
          </div>
          <div className="flex items-center gap-3">
            <div className="h-3.5 w-16 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            <div className="h-6 w-3/4 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
          </div>
        </div>
      ) : bothUnavailable ? (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
          <span>Comparaison indisponible pour ce trajet.</span>
          <button
            type="button"
            onClick={onRetryComparison}
            className="inline-flex shrink-0 items-center gap-1 font-semibold text-blue-700 hover:underline dark:text-blue-400"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>Réessayer</span>
          </button>
        </div>
      ) : (
        <>
          <div className="mt-2.5 h-[116px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 4, right: 64, bottom: 2, left: 2 }}
                barCategoryGap="24%"
              >
                <CartesianGrid
                  horizontal={false}
                  strokeDasharray="3 3"
                  stroke={isDark ? '#1e293b' : '#e2e8f0'}
                />
                <XAxis
                  type="number"
                  domain={[0, axisDomainMax]}
                  tickLine={false}
                  axisLine={false}
                  tickCount={4}
                  tickFormatter={(val: number) => `${val} min`}
                  tick={{
                    fontSize: 10,
                    fill: isDark ? '#94a3b8' : '#64748b',
                  }}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={74}
                  tickLine={false}
                  axisLine={false}
                  tick={{
                    fontSize: 11,
                    fontWeight: 600,
                    fill: isDark ? '#e2e8f0' : '#334155',
                  }}
                />
                <Tooltip
                  cursor={{
                    fill: isDark
                      ? 'rgba(148, 163, 184, 0.08)'
                      : 'rgba(15, 23, 42, 0.04)',
                  }}
                  content={(tooltipProps) => (
                    <ComparisonTooltip
                      active={tooltipProps.active}
                      payload={
                        tooltipProps.payload as ReadonlyArray<{
                          payload?: ChartRow;
                        }>
                      }
                      activeTravelMode={activeTravelMode}
                    />
                  )}
                />
                <Bar
                  dataKey="minutes"
                  barSize={24}
                  radius={[0, 6, 6, 0]}
                  isAnimationActive={true}
                  animationDuration={320}
                  className="cursor-pointer"
                  onClick={(barItem) => {
                    const row = (
                      barItem as unknown as { payload?: ChartRow } | undefined
                    )?.payload;
                    if (
                      row &&
                      (row.mode === 'DRIVING' || row.mode === 'TRANSIT')
                    ) {
                      onSelectTravelMode(row.mode);
                    }
                  }}
                >
                  {chartData.map((entry) => {
                    const isDriving = entry.mode === 'DRIVING';
                    const fill = isDriving
                      ? isDark
                        ? '#3b82f6'
                        : '#2563eb'
                      : isDark
                        ? '#14b8a6'
                        : '#0d9488';
                    return (
                      <Cell
                        key={entry.mode}
                        fill={
                          entry.status === 'ready'
                            ? fill
                            : isDark
                              ? '#334155'
                              : '#cbd5e1'
                        }
                        fillOpacity={entry.isActive ? 1 : 0.72}
                      />
                    );
                  })}
                  <LabelList
                    dataKey="formattedDuration"
                    position="right"
                    offset={8}
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      fontFamily: 'JetBrains Mono, ui-monospace, monospace',
                      fill: isDark ? '#f1f5f9' : '#0f172a',
                    }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Clickable Mode Breakdown Row */}
          <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            {chartData.map((row) => {
              const isDriving = row.mode === 'DRIVING';
              const Icon = isDriving ? Car : TrainFront;
              return (
                <button
                  key={row.mode}
                  type="button"
                  onClick={() => onSelectTravelMode(row.mode)}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                    row.isActive
                      ? isDriving
                        ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                        : 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/40'
                      : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/50 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isDriving
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-teal-600 dark:text-teal-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                      {row.label}
                    </span>
                  </span>
                  <span className="shrink-0 text-right font-mono text-[11px] font-bold text-slate-900 tabular-nums dark:text-white">
                    {row.formattedDuration}
                  </span>
                </button>
              );
            })}
          </div>

          {transit.status === 'unavailable' && (
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              Aucun itinéraire en transport public trouvé pour ce trajet ou cet horaire.
            </p>
          )}
        </>
      )}
    </section>
  );
}
