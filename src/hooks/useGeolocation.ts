import { useCallback, useEffect, useRef, useState } from 'react';
import type { LatLngPoint } from '../types/location';
import { computeBearingDeg, haversineDistanceMeters } from '../utils/geo';

export type GeolocationStatus =
  | 'idle'
  | 'locating'
  | 'active'
  | 'watching'
  | 'denied'
  | 'unavailable'
  | 'error';

export interface GeolocationData {
  coords: LatLngPoint;
  accuracy: number;
  altitude: number | null;
  heading: number | null;
  speed: number | null;
  timestamp: number;
}

export function useGeolocation() {
  const [location, setLocation] = useState<GeolocationData | null>(null);
  const [status, setStatus] = useState<GeolocationStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isWatching, setIsWatching] = useState(false);
  const [followUser, setFollowUser] = useState(true);
  const watchIdRef = useRef<number | null>(null);
  const prevCoordsRef = useRef<LatLngPoint | null>(null);
  const lastHeadingRef = useRef<number | null>(null);

  const stopWatch = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsWatching(false);
  }, []);

  const buildGeoData = useCallback((pos: GeolocationPosition): GeolocationData => {
    const nextCoords: LatLngPoint = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
    };

    let computedHeading: number | null =
      typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
        ? pos.coords.heading
        : null;

    if (computedHeading === null && prevCoordsRef.current) {
      const movedMeters = haversineDistanceMeters(prevCoordsRef.current, nextCoords);
      if (movedMeters >= 4) {
        computedHeading = Math.round(
          computeBearingDeg(prevCoordsRef.current, nextCoords)
        );
      }
    }

    if (computedHeading !== null) {
      lastHeadingRef.current = computedHeading;
    }
    prevCoordsRef.current = nextCoords;

    return {
      coords: nextCoords,
      accuracy: pos.coords.accuracy,
      altitude: pos.coords.altitude,
      heading: computedHeading ?? lastHeadingRef.current,
      speed: pos.coords.speed,
      timestamp: pos.timestamp,
    };
  }, []);

  const handleSuccess = useCallback(
    (pos: GeolocationPosition, watching: boolean): GeolocationData => {
      const data = buildGeoData(pos);
      setLocation(data);
      setStatus(watching ? 'watching' : 'active');
      setErrorMessage(null);
      return data;
    },
    [buildGeoData]
  );

  const handleError = useCallback(
    (err: GeolocationPositionError) => {
      stopWatch();
      if (err.code === err.PERMISSION_DENIED) {
        setStatus('denied');
        setErrorMessage(
          'Accès à la position refusé. Autorisez la géolocalisation dans votre navigateur ou cliquez sur la carte.'
        );
      } else if (err.code === err.POSITION_UNAVAILABLE) {
        setStatus('unavailable');
        setErrorMessage(
          'Signal GPS indisponible pour le moment. Vous pouvez choisir un point directement sur la carte.'
        );
      } else {
        setStatus('error');
        setErrorMessage(
          'Délai dépassé lors de la récupération de votre position.'
        );
      }
    },
    [stopWatch]
  );

  const locateOnce = useCallback((): Promise<GeolocationData | null> => {
    if (!('geolocation' in navigator)) {
      setStatus('unavailable');
      setErrorMessage(
        'La géolocalisation n’est pas prise en charge par ce navigateur.'
      );
      return Promise.resolve(null);
    }

    if (!isWatching) {
      setStatus('locating');
    }
    setErrorMessage(null);

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const data = handleSuccess(pos, isWatching);
          resolve(data);
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            handleError(err);
            resolve(null);
            return;
          }
          // Fallback to network/Wi-Fi accuracy if high-accuracy GPS times out indoors
          navigator.geolocation.getCurrentPosition(
            (fallbackPos) => {
              const data = handleSuccess(fallbackPos, isWatching);
              resolve(data);
            },
            (fallbackErr) => {
              handleError(fallbackErr);
              resolve(null);
            },
            {
              enableHighAccuracy: false,
              timeout: 10000,
              maximumAge: 30000,
            }
          );
        },
        {
          enableHighAccuracy: true,
          timeout: 8000,
          maximumAge: 5000,
        }
      );
    });
  }, [handleError, handleSuccess, isWatching]);

  const toggleWatch = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setStatus('unavailable');
      setErrorMessage(
        'La géolocalisation n’est pas prise en charge par ce navigateur.'
      );
      return;
    }

    if (isWatching) {
      stopWatch();
      if (location) {
        setStatus('active');
      } else {
        setStatus('idle');
      }
      return;
    }

    setStatus('locating');
    setErrorMessage(null);
    setIsWatching(true);
    setFollowUser(true);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => handleSuccess(pos, true),
      handleError,
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 3000,
      }
    );
  }, [handleError, handleSuccess, isWatching, location, stopWatch]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  return {
    location,
    status,
    errorMessage,
    isWatching,
    followUser,
    setFollowUser,
    locateOnce,
    toggleWatch,
  };
}
