import { useEffect, useRef } from 'react';
import { useMap, useMapsLibrary } from '@vis.gl/react-google-maps';

interface TrafficLayerOverlayProps {
  visible: boolean;
}

export function TrafficLayerOverlay({ visible }: TrafficLayerOverlayProps) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);

  useEffect(() => {
    if (!map || !mapsLib) return;

    if (!visible) {
      if (trafficLayerRef.current) {
        trafficLayerRef.current.setMap(null);
      }
      return;
    }

    if (!trafficLayerRef.current) {
      trafficLayerRef.current = new mapsLib.TrafficLayer();
    }

    trafficLayerRef.current.setMap(map);
  }, [map, mapsLib, visible]);

  useEffect(() => {
    return () => {
      if (trafficLayerRef.current) {
        trafficLayerRef.current.setMap(null);
        trafficLayerRef.current = null;
      }
    };
  }, []);

  return null;
}
