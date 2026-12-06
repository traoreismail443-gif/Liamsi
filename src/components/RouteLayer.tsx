import { useEffect } from 'react';
import { useTheme } from '../context/ThemeContext';
import { useRouteCalculator } from '../hooks/useRouteCalculator';
import type {
  LatLngPoint,
  RouteOptions,
  RouteResultSummary,
} from '../types/location';

interface RouteLayerProps {
  origin: LatLngPoint | string | null;
  destination: LatLngPoint | string | null;
  travelMode: google.maps.TravelModeString;
  options: RouteOptions;
  selectedIndex: number;
  onSelectRouteIndex: (index: number) => void;
  enabled: boolean;
  retrySignal: number;
  recenterSignal: number;
  onStateChange: (state: {
    summary: RouteResultSummary | null;
    isLoading: boolean;
    error: string | null;
  }) => void;
}

export function RouteLayer({
  origin,
  destination,
  travelMode,
  options,
  selectedIndex,
  onSelectRouteIndex,
  enabled,
  retrySignal,
  recenterSignal,
  onStateChange,
}: RouteLayerProps) {
  const { isDark } = useTheme();
  const { summary, isLoading, error, retry, recenter } = useRouteCalculator(
    origin,
    destination,
    travelMode,
    options,
    selectedIndex,
    onSelectRouteIndex,
    enabled,
    isDark
  );

  useEffect(() => {
    if (retrySignal > 0) {
      retry();
    }
  }, [retrySignal, retry]);

  useEffect(() => {
    if (recenterSignal > 0) {
      recenter();
    }
  }, [recenterSignal, recenter]);

  useEffect(() => {
    onStateChange({ summary, isLoading, error });
  }, [summary, isLoading, error, onStateChange]);

  return null;
}
