import { useEffect, useMemo, useRef, useState } from 'react';
import type { FlightRadarItem, FlightRouteDetails } from '../types/location';
import { haversineDistanceMeters } from '../utils/geo';

const CLIENT_FLIGHT_CACHE_TTL_MS = 180_000;
const clientFlightDetailsCache = new Map<
  string,
  { fetchedAt: number; details: FlightRouteDetails }
>();

export function useFlightDetails(flight: FlightRadarItem | null): {
  details: FlightRouteDetails | null;
  isLoading: boolean;
  error: string | null;
} {
  const flightKey = flight ? `${flight.id}|${flight.callsign}` : null;
  const latestFlightRef = useRef<FlightRadarItem | null>(flight);
  latestFlightRef.current = flight;

  const [rawDetails, setRawDetails] = useState<FlightRouteDetails | null>(() => {
    if (!flightKey) return null;
    const cached = clientFlightDetailsCache.get(flightKey);
    if (cached && Date.now() - cached.fetchedAt < CLIENT_FLIGHT_CACHE_TTL_MS) {
      return cached.details;
    }
    return null;
  });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!flightKey) {
      setRawDetails(null);
      setIsLoading(false);
      setError(null);
      return;
    }

    const cached = clientFlightDetailsCache.get(flightKey);
    if (cached && Date.now() - cached.fetchedAt < CLIENT_FLIGHT_CACHE_TTL_MS) {
      setRawDetails(cached.details);
      setIsLoading(false);
      setError(null);
      return;
    }

    const target = latestFlightRef.current;
    if (!target) return;

    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    setRawDetails(null);

    const params = new URLSearchParams({
      hex: target.id,
      callsign: target.callsign,
      lat: String(target.lat),
      lng: String(target.lng),
      onGround: String(target.onGround),
    });
    if (target.speedKmh !== null) {
      params.set('speedKmh', String(target.speedKmh));
    }
    if (target.altitudeMeters !== null) {
      params.set('altitudeMeters', String(target.altitudeMeters));
    }
    if (target.verticalRateFpm !== null) {
      params.set('verticalRateFpm', String(target.verticalRateFpm));
    }
    if (target.aircraftType) {
      params.set('aircraftType', target.aircraftType);
    }

    fetch(`/api/radar/flight-details?${params.toString()}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return (await res.json()) as FlightRouteDetails;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        clientFlightDetailsCache.set(flightKey, {
          fetchedAt: Date.now(),
          details: data,
        });
        if (clientFlightDetailsCache.size > 120) {
          const firstKey = clientFlightDetailsCache.keys().next().value;
          if (firstKey) clientFlightDetailsCache.delete(firstKey);
        }
        setRawDetails(data);
        setIsLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? 'Plan de vol temporairement indisponible.'
            : 'Plan de vol temporairement indisponible.'
        );
        setIsLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [flightKey]);

  const details = useMemo<FlightRouteDetails | null>(() => {
    if (!rawDetails) return null;
    if (
      !flight ||
      !rawDetails.routeMatchesTrack ||
      !rawDetails.origin ||
      !rawDetails.destination
    ) {
      return rawDetails;
    }

    const dFlownKm = Math.round(
      haversineDistanceMeters(
        { lat: rawDetails.origin.lat, lng: rawDetails.origin.lng },
        { lat: flight.lat, lng: flight.lng }
      ) / 1000
    );
    const dRemainingKm = Math.round(
      haversineDistanceMeters(
        { lat: flight.lat, lng: flight.lng },
        { lat: rawDetails.destination.lat, lng: rawDetails.destination.lng }
      ) / 1000
    );

    const progressPercent = flight.onGround
      ? dFlownKm < 15
        ? 0
        : dRemainingKm < 15
          ? 100
          : rawDetails.progressPercent
      : Math.min(
          99,
          Math.max(
            1,
            Math.round((dFlownKm / Math.max(1, dFlownKm + dRemainingKm)) * 100)
          )
        );

    return {
      ...rawDetails,
      distanceFlownKm: dFlownKm,
      distanceRemainingKm: dRemainingKm,
      progressPercent,
    };
  }, [flight, rawDetails]);

  return { details, isLoading, error };
}
