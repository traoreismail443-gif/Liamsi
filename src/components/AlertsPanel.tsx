import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  LogIn,
  LogOut,
  MapPin,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  LatLngPoint,
  RoadAlertCategory,
  RoadAlertItem,
} from '../types/location';
import {
  formatCoordDecimal,
  formatDistance,
  formatRelativeTimeFr,
  haversineDistanceMeters,
  ROAD_ALERT_CATEGORIES,
} from '../utils/geo';

interface AlertsPanelProps {
  user: User | null;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  alerts: RoadAlertItem[];
  isLoadingAlerts: boolean;
  confirmationsMap: Record<string, { count: number; confirmedByMe: boolean }>;
  selectedAlertId: string | null;
  activeCenter: LatLngPoint;
  userGps: LatLngPoint | null;
  onCreateAlert: (input: {
    category: RoadAlertCategory;
    description: string;
    lat: number;
    lng: number;
  }) => Promise<string>;
  onResolveAlert: (alertId: string) => Promise<void>;
  onDeleteAlert: (alertId: string) => Promise<void>;
  onConfirmAlert: (alertId: string) => Promise<void>;
  onSelectAlert: (alert: RoadAlertItem) => void;
}

export function AlertsPanel({
  user,
  authReady,
  isSigningIn,
  authError,
  onSignIn,
  onSignOut,
  alerts,
  isLoadingAlerts,
  confirmationsMap,
  selectedAlertId,
  activeCenter,
  userGps,
  onCreateAlert,
  onResolveAlert,
  onDeleteAlert,
  onConfirmAlert,
  onSelectAlert,
}: AlertsPanelProps) {
  const [category, setCategory] = useState<RoadAlertCategory>('traffic');
  const [description, setDescription] = useState('');
  const [positionSource, setPositionSource] = useState<'gps' | 'map'>(
    userGps ? 'gps' : 'map'
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busyAlertId, setBusyAlertId] = useState<string | null>(null);

  const effectiveSource = positionSource === 'gps' && userGps ? 'gps' : 'map';
  const targetPoint =
    effectiveSource === 'gps' && userGps ? userGps : activeCenter;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmed = description.trim();
    if (trimmed.length < 3) {
      setFormError('Décrivez brièvement l’incident (3 caractères minimum).');
      return;
    }

    setIsSubmitting(true);
    try {
      await onCreateAlert({
        category,
        description: trimmed,
        lat: targetPoint.lat,
        lng: targetPoint.lng,
      });
      setDescription('');
    } catch (err: unknown) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Impossible de publier ce signalement.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!authReady) {
    return (
      <div className="space-y-3 py-4">
        <div className="h-5 w-40 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
        <div className="h-20 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="space-y-5">
        <div className="space-y-1.5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Alertes routières en temps réel
          </h2>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Consultez et signalez les incidents de circulation (accidents,
            travaux, ralentissements ou dangers sur la chaussée) partagés par
            la communauté.
          </p>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
          <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            Connectez-vous avec votre compte Google pour accéder aux
            signalements en direct et publier un incident.
          </p>

          {authError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={() => void onSignIn()}
            disabled={isSigningIn}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>
              {isSigningIn
                ? 'Connexion en cours…'
                : 'Se connecter avec Google'}
            </span>
          </button>
        </div>
      </div>
    );
  }

  if (!user.emailVerified) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          Votre adresse e-mail doit être vérifiée pour consulter ou publier des
          signalements routiers.
        </div>
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Changer de compte</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Account strip */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Alertes routières
          </div>
          <div className="truncate text-xs text-slate-500 dark:text-slate-400">
            Connecté : {user.displayName || user.email || 'Utilisateur'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Déconnexion</span>
        </button>
      </div>

      {/* Report form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Signaler un incident routier
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {ROAD_ALERT_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`flex h-9 items-center gap-2 rounded-lg border px-2.5 text-left text-xs font-medium transition-colors ${
                  active
                    ? 'border-blue-700 bg-blue-50 font-semibold text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: cat.markerBg }}
                  aria-hidden="true"
                />
                <span className="truncate">{cat.label}</span>
              </button>
            );
          })}
        </div>

        {/* Target coordinates selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Position de l’incident</span>
            <span className="font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
              {formatCoordDecimal(targetPoint.lat)},{' '}
              {formatCoordDecimal(targetPoint.lng)}
            </span>
          </div>

          {userGps && (
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setPositionSource('gps')}
                className={`h-7 rounded-md text-xs font-medium transition-colors ${
                  effectiveSource === 'gps'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Ma position GPS
              </button>
              <button
                type="button"
                onClick={() => setPositionSource('map')}
                className={`h-7 rounded-md text-xs font-medium transition-colors ${
                  effectiveSource === 'map'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Point sur la carte
              </button>
            </div>
          )}
        </div>

        <div className="space-y-1">
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={240}
            rows={2}
            placeholder="Ex. Voie de droite neutralisée, travaux en cours…"
            aria-label="Description de l’incident routier"
            className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
            <span>Cliquez sur la carte pour ajuster le point</span>
            <span>{description.trim().length}/240</span>
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            {formError}
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting || description.trim().length < 3}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {isSubmitting ? 'Publication…' : 'Publier le signalement'}
          </span>
        </button>
      </form>

      {/* Active alerts list */}
      <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            Signalements actifs
          </span>
          <span className="text-slate-500 tabular-nums dark:text-slate-400">
            {alerts.length} actif{alerts.length > 1 ? 's' : ''}
          </span>
        </div>

        {isLoadingAlerts && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[1, 2, 3].map((n) => (
              <div key={n} className="space-y-2 py-3">
                <div className="h-3.5 w-1/3 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                <div className="h-3 w-4/5 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        )}

        {!isLoadingAlerts && alerts.length === 0 && (
          <div className="py-8 text-center">
            <AlertTriangle
              className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-600"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
              Aucun signalement actif
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Les incidents signalés par les utilisateurs apparaîtront ici en
              temps réel.
            </p>
          </div>
        )}

        {!isLoadingAlerts && alerts.length > 0 && (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {alerts.map((alert) => {
              const cat =
                ROAD_ALERT_CATEGORIES.find((c) => c.id === alert.category) ??
                ROAD_ALERT_CATEGORIES[0];
              const dist = haversineDistanceMeters(activeCenter, {
                lat: alert.lat,
                lng: alert.lng,
              });
              const isOwner = alert.authorId === user.uid;
              const isSelected = selectedAlertId === alert.id;
              const confInfo = confirmationsMap[alert.id];
              const isBusy = busyAlertId === alert.id;

              return (
                <li
                  key={alert.id}
                  className={`py-3 ${
                    isSelected
                      ? '-mx-2 rounded-lg bg-blue-50/50 px-2 dark:bg-blue-950/40'
                      : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectAlert(alert)}
                    className="group w-full text-left"
                  >
                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: cat.markerBg }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-slate-900 group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-blue-400">
                        {cat.label}
                      </span>
                      <span className="text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-500 tabular-nums dark:text-slate-400">
                        {formatDistance(dist)}
                      </span>
                      <span className="text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {formatRelativeTimeFr(alert.createdAtMs)}
                      </span>
                    </div>

                    <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {alert.description}
                    </p>
                  </button>

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectAlert(alert)}
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <MapPin className="h-3 w-3" aria-hidden="true" />
                      <span>Voir</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || confInfo?.confirmedByMe}
                      onClick={() => {
                        setBusyAlertId(alert.id);
                        void onConfirmAlert(alert.id).finally(() =>
                          setBusyAlertId(null)
                        );
                      }}
                      className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors disabled:opacity-60 ${
                        confInfo?.confirmedByMe
                          ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      <span>
                        {confInfo?.confirmedByMe ? 'Confirmé' : 'Confirmer'}
                        {confInfo && confInfo.count > 0
                          ? ` (${confInfo.count})`
                          : ''}
                      </span>
                    </button>

                    {isOwner && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setBusyAlertId(alert.id);
                            void onResolveAlert(alert.id).finally(() =>
                              setBusyAlertId(null)
                            );
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                        >
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          <span>Résolu</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          aria-label="Supprimer ce signalement"
                          onClick={() => {
                            setBusyAlertId(alert.id);
                            void onDeleteAlert(alert.id).finally(() =>
                              setBusyAlertId(null)
                            );
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[11px] font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-60 dark:border-slate-700 dark:text-slate-300 dark:hover:border-red-900/60 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          <span>Supprimer</span>
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
