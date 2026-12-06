import React, { useState } from 'react';
import { Bookmark, Check, Copy, Navigation, Trash2 } from 'lucide-react';
import type { LatLngPoint, SavedLocation } from '../types/location';
import {
  formatCoordDecimal,
  formatDistance,
  haversineDistanceMeters,
} from '../utils/geo';

interface SavedPanelProps {
  savedLocations: SavedLocation[];
  userGps: LatLngPoint | null;
  onSelectSaved: (item: SavedLocation) => void;
  onRouteTo: (label: string, coords: LatLngPoint) => void;
  onRemoveSaved: (id: string) => void;
}

export function SavedPanel({
  savedLocations,
  userGps,
  onSelectSaved,
  onRouteTo,
  onRemoveSaved,
}: SavedPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (item: SavedLocation) => {
    const text = `${formatCoordDecimal(item.lat)}, ${formatCoordDecimal(item.lng)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore
    }
  };

  if (savedLocations.length === 0) {
    return (
      <div className="py-12 text-center">
        <Bookmark
          className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600"
          aria-hidden="true"
        />
        <h2 className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
          Aucun lieu enregistré
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Enregistrez vos adresses favorites, points GPS ou découvertes pour les retrouver rapidement ici.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Repères enregistrés ({savedLocations.length})
        </h2>
      </div>

      <ul className="divide-y divide-slate-100 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
        {savedLocations.map((item) => {
          const dist = userGps
            ? haversineDistanceMeters(userGps, { lat: item.lat, lng: item.lng })
            : null;
          return (
            <li key={item.id} className="py-3.5">
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectSaved(item)}
                  className="group min-w-0 flex-1 text-left"
                >
                  <div className="truncate text-sm font-semibold text-slate-900 group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-blue-400">
                    {item.name}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                    {item.category && <span>{item.category}</span>}
                    {item.category && dist !== null && (
                      <span aria-hidden="true">·</span>
                    )}
                    {dist !== null && (
                      <span className="tabular-nums">
                        à {formatDistance(dist)}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 truncate text-xs text-slate-400 dark:text-slate-500">
                    {item.address}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                    {formatCoordDecimal(item.lat)}, {formatCoordDecimal(item.lng)}
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onRouteTo(item.name, { lat: item.lat, lng: item.lng })
                    }
                    title="Itinéraire"
                    aria-label={`Itinéraire vers ${item.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-blue-950/50 dark:hover:text-blue-400"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy(item)}
                    title="Copier les coordonnées"
                    aria-label={`Copier les coordonnées de ${item.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {copiedId === item.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveSaved(item.id)}
                    title="Supprimer"
                    aria-label={`Supprimer ${item.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:hover:border-red-900/60 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
