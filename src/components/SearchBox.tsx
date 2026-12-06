import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import type { LatLngPoint, PlaceSummary } from '../types/location';
import { notifyGmpQuotaIfNeeded } from '../utils/geo';

interface SearchBoxProps {
  placeholder?: string;
  biasCenter?: LatLngPoint | null;
  initialValue?: string;
  onPlaceSelected: (
    place: PlaceSummary,
    viewport?: google.maps.LatLngBounds | null
  ) => void;
  className?: string;
}

export function SearchBox({
  placeholder = 'Rechercher une adresse, un lieu, une ville…',
  biasCenter,
  initialValue = '',
  onPlaceSelected,
  className = '',
}: SearchBoxProps) {
  const placesLib = useMapsLibrary('places');
  const [inputValue, setInputValue] = useState(initialValue);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [isFetchingPlace, setIsFetchingPlace] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setInputValue(initialValue);
  }, [initialValue]);

  const requestOptions: Partial<google.maps.places.AutocompleteRequest> =
    biasCenter
      ? {
          language: 'fr',
          locationBias: {
            center: { lat: biasCenter.lat, lng: biasCenter.lng },
            radius: 25000,
          },
        }
      : { language: 'fr' };

  const { suggestions, isLoading, error, retry, resetSession } =
    useAutocompleteSuggestions(inputValue, requestOptions);

  useEffect(() => {
    setActiveIndex(-1);
  }, [suggestions]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;

      const place = suggestion.placePrediction.toPlace();
      setIsFetchingPlace(true);

      try {
        await place.fetchFields({
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'viewport',
            'googleMapsURI',
            'primaryTypeDisplayName',
            'rating',
            'userRatingCount',
          ],
        });

        if (place.location) {
          const lat =
            typeof place.location.lat === 'function'
              ? place.location.lat()
              : Number(place.location.lat);
          const lng =
            typeof place.location.lng === 'function'
              ? place.location.lng()
              : Number(place.location.lng);

          const label =
            place.displayName || suggestion.placePrediction.text.text;
          setInputValue(label);
          setIsOpen(false);
          resetSession();

          onPlaceSelected(
            {
              id: place.id,
              displayName: label,
              formattedAddress: place.formattedAddress ?? '',
              location: { lat, lng },
              rating: place.rating ?? null,
              userRatingCount: place.userRatingCount ?? null,
              googleMapsURI: place.googleMapsURI ?? null,
              primaryTypeDisplayName: place.primaryTypeDisplayName ?? null,
              placeInstance: place,
            },
            place.viewport ?? null
          );
        }
      } catch (err: unknown) {
        notifyGmpQuotaIfNeeded(err);
      } finally {
        setIsFetchingPlace(false);
      }
    },
    [onPlaceSelected, placesLib, resetSession]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) =>
        prev < suggestions.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        prev > 0 ? prev - 1 : suggestions.length - 1
      );
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      const chosen = suggestions[activeIndex];
      if (chosen) void handleSelectSuggestion(chosen);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="text"
          value={inputValue}
          onChange={(e) => {
            setInputValue(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-expanded={isOpen && suggestions.length > 0}
          aria-autocomplete="list"
          className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
        />
        {(isLoading || isFetchingPlace) && (
          <Loader2
            className="absolute right-3.5 h-4 w-4 animate-spin text-blue-600 dark:text-blue-400"
            aria-label="Recherche en cours"
          />
        )}
        {!isLoading && !isFetchingPlace && inputValue && (
          <button
            type="button"
            onClick={() => {
              setInputValue('');
              resetSession();
              setIsOpen(false);
            }}
            aria-label="Effacer la recherche"
            className="absolute right-2 flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:hover:bg-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {isOpen && error && (
        <div
          role="alert"
          className="absolute left-0 right-0 top-full z-30 mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800 shadow-sm dark:border-red-900/60 dark:bg-red-950/90 dark:text-red-200"
        >
          <span>La recherche n’a pas abouti.</span>
          <button
            type="button"
            onClick={retry}
            className="shrink-0 font-semibold text-red-900 underline hover:text-red-700 dark:text-red-100"
          >
            Réessayer
          </button>
        </div>
      )}

      {isOpen && !error && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          {suggestions.map((suggestion, index) => {
            const pred = suggestion.placePrediction;
            if (!pred) return null;
            const mainText = pred.mainText?.text || pred.text.text;
            const secondaryText = pred.secondaryText?.text || '';
            const isSelected = index === activeIndex;

            return (
              <li key={pred.placeId || `${pred.text.text}-${index}`}>
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => void handleSelectSuggestion(suggestion)}
                  className={`flex w-full items-start gap-3 px-3.5 py-2.5 text-left transition-colors ${
                    isSelected
                      ? 'bg-blue-50 dark:bg-blue-950/60'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0 text-slate-400"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {mainText}
                    </div>
                    {secondaryText && (
                      <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {secondaryText}
                      </div>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
