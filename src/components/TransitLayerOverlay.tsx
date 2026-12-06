import { useEffect, useRef } from 'react';
import { useMap, useMapsLibrary } from '@vis.gl/react-google-maps';

interface TransitLayerOverlayProps {
  visible: boolean;
}

export function TransitLayerOverlay({ visible }: TransitLayerOverlayProps) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const transitLayerRef = useRef<google.maps.TransitLayer | null>(null);

  useEffect(() => {
    if (!map || !mapsLib) return;

    if (!visible) {
      if (transitLayerRef.current) {
        transitLayerRef.current.setMap(null);
      }
      return;
    }

    if (!transitLayerRef.current) {
      transitLayerRef.current = new mapsLib.TransitLayer();
    }

    transitLayerRef.current.setMap(map);
  }, [map, mapsLib, visible]);

  useEffect(() => {
    return () => {
      if (transitLayerRef.current) {
        transitLayerRef.current.setMap(null);
        transitLayerRef.current = null;
      }
    };
  }, []);

  return null;
}
