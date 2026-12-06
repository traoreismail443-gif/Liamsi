import { useEffect, useRef } from 'react';
import { useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import type { LatLngPoint } from '../types/location';

interface AccuracyCircleProps {
  center: LatLngPoint | null;
  radiusMeters: number;
  visible: boolean;
  isDark?: boolean;
}

export function AccuracyCircle({
  center,
  radiusMeters,
  visible,
  isDark = false,
}: AccuracyCircleProps) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const circleRef = useRef<google.maps.Circle | null>(null);

  const lat = center?.lat ?? null;
  const lng = center?.lng ?? null;

  useEffect(() => {
    if (!map || !mapsLib || !visible || lat === null || lng === null) {
      if (circleRef.current) {
        circleRef.current.setMap(null);
      }
      return;
    }

    if (!circleRef.current) {
      circleRef.current = new mapsLib.Circle({
        clickable: false,
      });
    }

    circleRef.current.setOptions({
      strokeColor: isDark ? '#60a5fa' : '#2563eb',
      strokeOpacity: isDark ? 0.55 : 0.45,
      strokeWeight: 1.5,
      fillColor: isDark ? '#3b82f6' : '#3b82f6',
      fillOpacity: isDark ? 0.18 : 0.12,
    });
    circleRef.current.setCenter({ lat, lng });
    circleRef.current.setRadius(Math.min(Math.max(radiusMeters, 15), 10000));
    circleRef.current.setMap(map);
  }, [map, mapsLib, visible, lat, lng, radiusMeters, isDark]);

  useEffect(() => {
    return () => {
      if (circleRef.current) {
        circleRef.current.setMap(null);
        circleRef.current = null;
      }
    };
  }, []);

  return null;
}
