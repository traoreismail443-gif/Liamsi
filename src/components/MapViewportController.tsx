import { useEffect, useRef } from 'react';
import { useMap } from '@vis.gl/react-google-maps';
import type { LatLngPoint } from '../types/location';

export interface CameraTarget {
  center: LatLngPoint;
  zoom?: number;
  bounds?: google.maps.LatLngBounds | null;
  nonce: number;
}

interface MapViewportControllerProps {
  target: CameraTarget | null;
}

export function MapViewportController({ target }: MapViewportControllerProps) {
  const map = useMap();
  const lastNonceRef = useRef<number>(-1);

  useEffect(() => {
    if (!map || !target) return;
    if (lastNonceRef.current === target.nonce) return;
    lastNonceRef.current = target.nonce;

    if (target.bounds) {
      map.fitBounds(target.bounds, {
        top: 56,
        right: 56,
        bottom: 56,
        left: 56,
      });
    } else {
      map.panTo(target.center);
      if (typeof target.zoom === 'number') {
        map.setZoom(target.zoom);
      }
    }
  }, [map, target]);

  return null;
}
