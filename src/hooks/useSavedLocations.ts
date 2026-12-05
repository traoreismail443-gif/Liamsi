import { useCallback, useEffect, useState } from 'react';
import type { SavedLocation } from '../types/location';

const STORAGE_KEY = 'repere_saved_locations_v1';

export function useSavedLocations() {
  const [savedLocations, setSavedLocations] = useState<SavedLocation[]>(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(savedLocations));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedLocations]);

  const isSaved = useCallback(
    (lat: number, lng: number, placeId?: string): boolean => {
      return savedLocations.some((item) => {
        if (placeId && item.placeId && item.placeId === placeId) return true;
        return (
          Math.abs(item.lat - lat) < 0.00005 &&
          Math.abs(item.lng - lng) < 0.00005
        );
      });
    },
    [savedLocations]
  );

  const saveLocation = useCallback(
    (item: Omit<SavedLocation, 'id' | 'savedAt'>) => {
      setSavedLocations((prev) => {
        const exists = prev.some((existing) => {
          if (item.placeId && existing.placeId === item.placeId) return true;
          return (
            Math.abs(existing.lat - item.lat) < 0.00005 &&
            Math.abs(existing.lng - item.lng) < 0.00005
          );
        });
        if (exists) return prev;
        const entry: SavedLocation = {
          ...item,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          savedAt: Date.now(),
        };
        return [entry, ...prev];
      });
    },
    []
  );

  const removeLocation = useCallback((id: string) => {
    setSavedLocations((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toggleSaveLocation = useCallback(
    (item: Omit<SavedLocation, 'id' | 'savedAt'>) => {
      setSavedLocations((prev) => {
        const match = prev.find((existing) => {
          if (item.placeId && existing.placeId === item.placeId) return true;
          return (
            Math.abs(existing.lat - item.lat) < 0.00005 &&
            Math.abs(existing.lng - item.lng) < 0.00005
          );
        });
        if (match) {
          return prev.filter((x) => x.id !== match.id);
        }
        const entry: SavedLocation = {
          ...item,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          savedAt: Date.now(),
        };
        return [entry, ...prev];
      });
    },
    []
  );

  return {
    savedLocations,
    isSaved,
    saveLocation,
    removeLocation,
    toggleSaveLocation,
  };
}
