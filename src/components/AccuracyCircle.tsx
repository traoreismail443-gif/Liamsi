import { useEffect, useRef } from 'react';
import { useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import type { LatLngPoint } from '../types/location';

interface AccuracyCircleProps {
  center: LatLngPoint | null;
  radiusMeters: number;
  visible: boolean;
}

export function AccuracyCircle({
  center,
  radiusMeters,
  visible,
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
        strokeColor: '#2563eb',
        strokeOpacity: 0.45,
        strokeWeight: 1.5,
        fillColor: '#3b82f6',
        fillOpacity: 0.12,
        clickable: false,
      });
    }

    circleRef.current.setCenter({ lat, lng });
    circleRef.current.setRadius(Math.min(Math.max(radiusMeters, 15), 10000));
    circleRef.current.setMap(map);
  }, [map, mapsLib, visible, lat, lng, radiusMeters]);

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
