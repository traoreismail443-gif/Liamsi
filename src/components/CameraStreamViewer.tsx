import React, { useEffect, useState } from 'react';
import {
  Camera,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  Maximize2,
  Plane,
  RefreshCw,
  TrainFront,
  Video,
  X,
} from 'lucide-react';
import type { RoadCameraItem } from '../types/location';
import { formatCoordDecimal } from '../utils/geo';

const SAFE_YT_EMBED_RE =
  /^https:\/\/www\.youtube\.com\/embed\/[a-zA-Z0-9_-]{11}(\?[a-zA-Z0-9_=&-]+)?$/;
const SAFE_YT_WATCH_RE =
  /^https:\/\/www\.youtube\.com\/watch\?v=[a-zA-Z0-9_-]{11}$/;

export function getSafeEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  return SAFE_YT_EMBED_RE.test(trimmed) ? trimmed : null;
}

export function getSafeWatchUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  return SAFE_YT_WATCH_RE.test(trimmed) ? trimmed : null;
}

interface CameraMediaPlayerProps {
  camera: RoadCameraItem;
  variant?: 'compact' | 'panel' | 'theater';
  onExpand?: (camera: RoadCameraItem) => void;
}

export function CameraMediaPlayer({
  camera,
  variant = 'panel',
  onExpand,
}: CameraMediaPlayerProps) {
  const safeEmbed = getSafeEmbedUrl(camera.embedUrl);
  const safeWatch = getSafeWatchUrl(camera.watchUrl);
  const [viewMode, setViewMode] = useState<'embed' | 'video' | 'image'>(() => {
    if (safeEmbed) return 'embed';
    if (camera.videoUrl) return 'video';
    return 'image';
  });
  const [imgNonce, setImgNonce] = useState(() => Date.now());
  const [imgError, setImgError] = useState(false);
  const [autoRefreshImg, setAutoRefreshImg] = useState(
    !safeEmbed && !camera.videoUrl && camera.streamKind === 'live_snapshot'
  );

  useEffect(() => {
    setImgError(false);
    setImgNonce(Date.now());
    if (safeEmbed) {
      setViewMode('embed');
    } else if (camera.videoUrl) {
      setViewMode('video');
    } else {
      setViewMode('image');
    }
    setAutoRefreshImg(
      !safeEmbed && !camera.videoUrl && camera.streamKind === 'live_snapshot'
    );
  }, [camera.id, camera.streamKind, camera.videoUrl, safeEmbed]);

  useEffect(() => {
    if (!autoRefreshImg || viewMode !== 'image') return;
    const timer = window.setInterval(() => {
      setImgError(false);
      setImgNonce(Date.now());
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [autoRefreshImg, viewMode]);

  const heightClass =
    variant === 'theater'
      ? 'aspect-video w-full'
      : variant === 'compact'
        ? 'h-44 w-full'
        : 'h-48 w-full';

  const imageSrc = `${camera.imageUrl}${camera.imageUrl.includes('?') ? '&' : '?'}t=${imgNonce}`;

  return (
    <div className="space-y-2">
      <div
        className={`relative overflow-hidden rounded-lg border border-slate-200 bg-slate-950 dark:border-slate-700 ${heightClass}`}
      >
        {viewMode === 'embed' && safeEmbed ? (
          <iframe
            key={safeEmbed}
            src={safeEmbed}
            title={`Caméra en direct · ${camera.name}`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="h-full w-full border-0"
          />
        ) : viewMode === 'video' && camera.videoUrl ? (
          <video
            key={camera.videoUrl}
            src={camera.videoUrl}
            autoPlay
            loop
            muted
            playsInline
            controls
            className="h-full w-full object-cover"
          />
        ) : !imgError ? (
          <img
            src={imageSrc}
            alt={`Vue caméra en direct ${camera.name}`}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-900 px-4 text-center text-xs text-slate-300">
            <Camera className="h-6 w-6 text-slate-400" aria-hidden="true" />
            <span>Flux image temporairement indisponible pour cette caméra.</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="truncate font-medium">{camera.source}</span>
        <div className="flex flex-wrap items-center gap-2">
          {safeEmbed && (
            <button
              type="button"
              onClick={() =>
                setViewMode((v) => (v === 'embed' ? 'image' : 'embed'))
              }
              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-sky-400"
            >
              {viewMode === 'embed' ? (
                <>
                  <ImageIcon className="h-3 w-3" aria-hidden="true" />
                  <span>Aperçu fixe</span>
                </>
              ) : (
                <>
                  <Video className="h-3 w-3" aria-hidden="true" />
                  <span>Vidéo en direct</span>
                </>
              )}
            </button>
          )}
          {!safeEmbed && camera.videoUrl && (
            <button
              type="button"
              onClick={() =>
                setViewMode((v) => (v === 'video' ? 'image' : 'video'))
              }
              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-sky-400"
            >
              <Video className="h-3 w-3" aria-hidden="true" />
              <span>{viewMode === 'video' ? 'Image fixe' : 'Boucle vidéo'}</span>
            </button>
          )}
          {viewMode === 'image' && (
            <button
              type="button"
              onClick={() => {
                setImgError(false);
                setImgNonce(Date.now());
              }}
              className="inline-flex items-center gap-1 font-medium text-slate-700 hover:underline dark:text-slate-300"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>Rafraîchir</span>
            </button>
          )}
          {safeWatch && (
            <a
              href={safeWatch}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-slate-700 hover:underline dark:text-slate-300"
            >
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
              <span>Source</span>
            </a>
          )}
          {onExpand && variant !== 'theater' && (
            <button
              type="button"
              onClick={() => onExpand(camera)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <Maximize2 className="h-3 w-3 text-blue-700 dark:text-sky-400" aria-hidden="true" />
              <span>Plein écran</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface CameraTheaterModalProps {
  camera: RoadCameraItem | null;
  allTransportCameras: RoadCameraItem[];
  onClose: () => void;
  onSelectCamera: (camera: RoadCameraItem) => void;
  onCenterOnMap: (camera: RoadCameraItem) => void;
}

export function CameraTheaterModal({
  camera,
  allTransportCameras,
  onClose,
  onSelectCamera,
  onCenterOnMap,
}: CameraTheaterModalProps) {
  const [filter, setFilter] = useState<'all' | 'airport' | 'train'>('all');

  useEffect(() => {
    if (!camera) return;
    if (camera.cameraType === 'airport' || camera.cameraType === 'train') {
      setFilter(camera.cameraType);
    } else {
      setFilter('all');
    }
  }, [camera?.id, camera?.cameraType]);

  useEffect(() => {
    if (!camera) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [camera, onClose]);

  if (!camera) return null;

  const filteredList = allTransportCameras.filter((c) =>
    filter === 'all' ? true : c.cameraType === filter
  );

  const Icon =
    camera.cameraType === 'airport'
      ? Plane
      : camera.cameraType === 'train'
        ? TrainFront
        : Camera;

  const accentText =
    camera.cameraType === 'airport'
      ? 'text-sky-600 dark:text-sky-400'
      : camera.cameraType === 'train'
        ? 'text-emerald-600 dark:text-emerald-400'
        : 'text-violet-600 dark:text-violet-400';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Caméra en direct : ${camera.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800 sm:px-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Icon className={`h-4 w-4 shrink-0 ${accentText}`} aria-hidden="true" />
              <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white sm:text-base">
                {camera.name}
              </h2>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{camera.roadInfo || camera.region}</span>
              {camera.direction && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{camera.direction}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11px] tabular-nums">
                {formatCoordDecimal(camera.lat)}, {formatCoordDecimal(camera.lng)}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onCenterOnMap(camera);
                onClose();
              }}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <MapPin className="h-3.5 w-3.5 text-blue-700 dark:text-sky-400" aria-hidden="true" />
              <span className="hidden sm:inline">Voir sur la carte</span>
              <span className="sm:hidden">Carte</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer la caméra en direct"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Main Video / Snapshot Player */}
        <div className="overflow-y-auto p-4 sm:p-5 space-y-4">
          <CameraMediaPlayer camera={camera} variant="theater" />

          {/* Live Aviation & Rail Cameras Switcher */}
          {allTransportCameras.length > 0 && (
            <div className="border-t border-slate-200 pt-3.5 dark:border-slate-800">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Caméras avions &amp; trains en direct ({filteredList.length})
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  {(
                    [
                      { id: 'all', label: 'Toutes' },
                      { id: 'airport', label: 'Avions' },
                      { id: 'train', label: 'Trains' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFilter(item.id)}
                      className={`h-7 rounded-md px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        filter === item.id
                          ? 'bg-white font-semibold text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {filteredList.map((cam) => {
                  const active = cam.id === camera.id;
                  const CamIcon =
                    cam.cameraType === 'airport' ? Plane : TrainFront;
                  const iconColor =
                    cam.cameraType === 'airport'
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-emerald-600 dark:text-emerald-400';
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => onSelectCamera(cam)}
                      className={`flex items-start gap-2.5 rounded-lg border p-2 text-left transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-50/70 dark:border-sky-500 dark:bg-blue-950/50'
                          : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800'
                      }`}
                    >
                      <img
                        src={cam.imageUrl}
                        alt={cam.name}
                        referrerPolicy="no-referrer"
                        className="h-12 w-20 shrink-0 rounded bg-slate-900 object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                          <CamIcon
                            className={`h-3 w-3 shrink-0 ${iconColor}`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{cam.name}</span>
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
                          {cam.region} ·{' '}
                          {cam.embedUrl ? 'Vidéo direct' : 'Panorama live'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
