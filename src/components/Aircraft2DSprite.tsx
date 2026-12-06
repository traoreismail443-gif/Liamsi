import React from 'react';

export type AircraftAirframeCategory =
  | 'heavy'
  | 'airliner'
  | 'bizjet'
  | 'prop'
  | 'helicopter';

interface Aircraft2DSpriteProps {
  aircraftType?: string;
  heading?: number | null;
  altitudeMeters?: number | null;
  onGround?: boolean;
  zoom?: number;
  isSelected?: boolean;
  isFollowing?: boolean;
  isDarkSurface?: boolean;
}

const HEAVY_PREFIXES = [
  'A33',
  'A34',
  'A35',
  'A38',
  'B74',
  'B76',
  'B77',
  'B78',
  'MD1',
  'IL9',
  'IL7',
  'A124',
  'C17',
  'C5M',
];

const HELICOPTER_PREFIXES = [
  'EC',
  'H12',
  'H13',
  'H14',
  'H15',
  'H16',
  'H17',
  'H21',
  'H22',
  'AS3',
  'AS5',
  'S76',
  'S92',
  'S61',
  'AW1',
  'B06',
  'B40',
  'B41',
  'B42',
  'B50',
  'R22',
  'R44',
  'R66',
  'NH9',
  'UH1',
  'UH6',
];

const PROP_PREFIXES = [
  'C15',
  'C17',
  'C18',
  'C20',
  'C21',
  'P28',
  'PA2',
  'PA3',
  'PA4',
  'DR4',
  'DA2',
  'DA4',
  'DA6',
  'SR2',
  'PC12',
  'TBM',
  'BE2',
  'BE3',
  'BE5',
  'BE9',
  'B35',
  'AT4',
  'AT7',
  'DH8',
  'DHC',
  'SF3',
  'SW4',
  'BN2',
  'P180',
];

const BIZJET_PREFIXES = [
  'GLF',
  'G55',
  'G65',
  'GL5',
  'GL7',
  'GLEX',
  'CL3',
  'CL6',
  'FA1',
  'FA2',
  'FA5',
  'FA7',
  'FA8',
  'F90',
  'F2T',
  'C25',
  'C51',
  'C52',
  'C55',
  'C56',
  'C68',
  'C70',
  'C75',
  'E50',
  'E55',
  'LJ',
  'HDJ',
  'PC24',
  'PRM',
  'HA4',
  'BE4',
];

export function classifyAircraftType(
  rawType?: string
): AircraftAirframeCategory {
  const code = (rawType ?? '').trim().toUpperCase();
  if (!code) return 'airliner';
  if (HELICOPTER_PREFIXES.some((p) => code.startsWith(p))) {
    return 'helicopter';
  }
  if (HEAVY_PREFIXES.some((p) => code.startsWith(p))) {
    return 'heavy';
  }
  if (PROP_PREFIXES.some((p) => code.startsWith(p))) {
    return 'prop';
  }
  if (BIZJET_PREFIXES.some((p) => code.startsWith(p))) {
    return 'bizjet';
  }
  return 'airliner';
}

function computeZoomPixelSize(
  zoom: number,
  category: AircraftAirframeCategory,
  isSelected: boolean,
  isFollowing: boolean
): number {
  const clampedZoom = Math.max(4, Math.min(20, zoom));
  // Scales smoothly so at zoom 14-18 (2D buildings/houses), planes look like detailed 2D overhead structures
  let base: number;
  if (clampedZoom <= 8) {
    base = 24 + (clampedZoom - 4) * 2;
  } else if (clampedZoom <= 12) {
    base = 32 + (clampedZoom - 8) * 4.5;
  } else if (clampedZoom <= 15) {
    base = 50 + (clampedZoom - 12) * 11;
  } else {
    base = 83 + (clampedZoom - 15) * 6;
  }

  const categoryMult =
    category === 'heavy'
      ? 1.18
      : category === 'airliner'
        ? 1.0
        : category === 'bizjet'
          ? 0.86
          : category === 'prop'
            ? 0.78
            : 0.74;

  const activeBoost = isFollowing ? 1.14 : isSelected ? 1.08 : 1;
  return Math.round(base * categoryMult * activeBoost);
}

function AirframeSvg({
  category,
  fill,
  stroke,
  accent,
  cockpit,
  isShadow = false,
}: {
  category: AircraftAirframeCategory;
  fill: string;
  stroke: string;
  accent: string;
  cockpit: string;
  isShadow?: boolean;
}) {
  const strokeWidth = isShadow ? 0 : 1.75;

  if (category === 'heavy') {
    return (
      <>
        {/* Swept wide-body wings */}
        <path
          d="M50 32 L92 58 L92 64 L54 50 L54 78 L68 90 L68 94 L50 88 L32 94 L32 90 L46 78 L46 50 L8 64 L8 58 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        {/* 4 under-wing engine nacelles */}
        <rect x="20" y="49" width="4.5" height="9" rx="2" fill={accent} />
        <rect x="33" y="42" width="4.5" height="9.5" rx="2" fill={accent} />
        <rect x="62.5" y="42" width="4.5" height="9.5" rx="2" fill={accent} />
        <rect x="75.5" y="49" width="4.5" height="9" rx="2" fill={accent} />
        {/* Wide fuselage */}
        <path
          d="M50 6 C54.5 6 56.5 14 56.5 28 L55.5 76 C55.5 84 52.5 92 50 93 C47.5 92 44.5 84 44.5 76 L43.5 28 C43.5 14 45.5 6 50 6 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        {!isShadow && (
          <>
            {/* Cockpit windows */}
            <path d="M46.2 15 Q50 11.5 53.8 15 L52.6 18 Q50 16 47.4 18 Z" fill={cockpit} />
            {/* Center fuselage spine & fin */}
            <line x1="50" y1="22" x2="50" y2="78" stroke={accent} strokeWidth="1.2" strokeOpacity="0.45" />
            <path d="M49 77 L51 77 L50.6 93 L49.4 93 Z" fill={accent} />
          </>
        )}
      </>
    );
  }

  if (category === 'bizjet') {
    return (
      <>
        {/* Swept mid/rear wings & T-tail stabilizers */}
        <path
          d="M50 38 L86 62 L86 67 L53 55 L53 77 L66 89 L66 93 L50 87 L34 93 L34 89 L47 77 L47 55 L14 67 L14 62 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        {/* Aft-fuselage mounted twin engines */}
        <rect x="41.5" y="69" width="4" height="10" rx="2" fill={accent} />
        <rect x="54.5" y="69" width="4" height="10" rx="2" fill={accent} />
        {/* Sleek fuselage */}
        <path
          d="M50 8 C53.2 8 54.5 16 54.5 29 L53.8 75 C53.8 83 51.8 90 50 91 C48.2 90 46.2 83 46.2 75 L45.5 29 C45.5 16 46.8 8 50 8 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        {!isShadow && (
          <>
            <path d="M47 16.5 Q50 13 53 16.5 L52 19 Q50 17.3 48 19 Z" fill={cockpit} />
            <path d="M49.2 78 L50.8 78 L50.5 91.5 L49.5 91.5 Z" fill={accent} />
          </>
        )}
      </>
    );
  }

  if (category === 'prop') {
    return (
      <>
        {/* Straight high-aspect wings + tailplane */}
        <path
          d="M50 33 L90 42 L90 49 L53 45 L52 78 L65 86 L65 90 L50 86 L35 90 L35 86 L48 78 L47 45 L10 49 L10 42 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        {/* Fuselage */}
        <path
          d="M50 12 C53.2 12 54.5 19 54.5 31 L53 77 C53 84 51.5 90 50 91 C48.5 90 47 84 47 77 L45.5 31 C45.5 19 46.8 12 50 12 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        {!isShadow && (
          <>
            {/* Nose propeller disc */}
            <line x1="40" y1="11" x2="60" y2="11" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
            <path d="M46.8 25 Q50 22 53.2 25 L52.6 29 Q50 27.5 47.4 29 Z" fill={cockpit} />
            <path d="M49.2 78 L50.8 78 L50.4 91 L49.6 91 Z" fill={accent} />
          </>
        )}
      </>
    );
  }

  if (category === 'helicopter') {
    return (
      <>
        {/* Skids */}
        <line x1="41" y1="28" x2="41" y2="54" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        <line x1="59" y1="28" x2="59" y2="54" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        {/* Cabin + tail boom */}
        <path
          d="M50 20 C56 20 58 28 58 38 C58 47 55 53 52 55 L51.5 84 L58 88 L58 91 L49 89 L48 55 C45 53 42 47 42 38 C42 28 44 20 50 20 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        {!isShadow && (
          <>
            <path d="M44.5 27 Q50 21 55.5 27 L54.5 32 Q50 29 45.5 32 Z" fill={cockpit} />
            {/* 4-blade overhead rotor */}
            <circle cx="50" cy="40" r="34" fill="none" stroke={stroke} strokeWidth="1" strokeOpacity="0.22" strokeDasharray="4 4" />
            <line x1="18" y1="22" x2="82" y2="58" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="82" y1="22" x2="18" y2="58" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="50" cy="40" r="3" fill={accent} />
          </>
        )}
      </>
    );
  }

  // Standard narrow-body commercial airliner (A320 / B737 / E190)
  return (
    <>
      <path
        d="M50 31 L90 56 L90 62 L54 48 L53.5 78 L66 89 L66 93 L50 87 L34 93 L34 89 L46.5 78 L46 48 L10 62 L10 56 Z"
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      {/* Twin under-wing turbofans */}
      <rect x="30.5" y="43" width="4.5" height="9.5" rx="2" fill={accent} />
      <rect x="65" y="43" width="4.5" height="9.5" rx="2" fill={accent} />
      {/* Fuselage */}
      <path
        d="M50 7 C53.8 7 55.2 15 55.2 28 L54.5 76 C54.5 84 52 91 50 92 C48 91 45.5 84 45.5 76 L44.8 28 C44.8 15 46.2 7 50 7 Z"
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
      {!isShadow && (
        <>
          <path d="M46.6 15.5 Q50 12 53.4 15.5 L52.3 18.2 Q50 16.5 47.7 18.2 Z" fill={cockpit} />
          <line x1="50" y1="22" x2="50" y2="78" stroke={accent} strokeWidth="1" strokeOpacity="0.4" />
          <path d="M49.1 78 L50.9 78 L50.5 92 L49.5 92 Z" fill={accent} />
        </>
      )}
    </>
  );
}

export function Aircraft2DSprite({
  aircraftType,
  heading = 0,
  altitudeMeters = null,
  onGround = false,
  zoom = 11,
  isSelected = false,
  isFollowing = false,
  isDarkSurface = false,
}: Aircraft2DSpriteProps) {
  const category = classifyAircraftType(aircraftType);
  const sizePx = computeZoomPixelSize(zoom, category, isSelected, isFollowing);
  const rotation = heading ?? 0;

  // Altitude-aware ground shadow offset in px (larger offset when airborne, tight contact shadow when parked/taxiing)
  const altRatio = onGround
    ? 0
    : altitudeMeters !== null
      ? Math.min(1, Math.max(0.15, altitudeMeters / 11000))
      : 0.45;
  const shadowOffsetX = onGround ? 1.5 : Math.round(3 + altRatio * 7);
  const shadowOffsetY = onGround ? 2 : Math.round(4 + altRatio * 9);

  // High-contrast 2D architectural palette
  const fill = isFollowing
    ? '#e0f2fe'
    : isSelected
      ? '#eff6ff'
      : onGround
        ? '#e2e8f0'
        : '#ffffff';
  const stroke = isFollowing
    ? '#0284c7'
    : isSelected
      ? '#1d4ed8'
      : isDarkSurface
        ? '#0f172a'
        : '#1e293b';
  const accent = isFollowing
    ? '#0369a1'
    : isSelected
      ? '#1d4ed8'
      : onGround
        ? '#475569'
        : '#2563eb';
  const cockpit = '#0f172a';

  return (
    <div
      className="relative flex items-center justify-center select-none"
      style={{ width: sizePx, height: sizePx }}
    >
      {(isSelected || isFollowing) && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-1.5 rounded-full border-2 ${
            isFollowing
              ? 'border-sky-400/90 bg-sky-500/15'
              : 'border-blue-500/85 bg-blue-500/10'
          }`}
        />
      )}

      {/* Ground shadow projected beneath the 2D airframe */}
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
        style={{
          transform: `translate(${shadowOffsetX}px, ${shadowOffsetY}px) rotate(${rotation}deg)`,
          opacity: isDarkSurface ? 0.34 : 0.22,
        }}
      >
        <AirframeSvg
          category={category}
          fill="#020617"
          stroke="#020617"
          accent="#020617"
          cockpit="#020617"
          isShadow={true}
        />
      </svg>

      {/* Top-down 2D aircraft plan view */}
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        className="relative h-full w-full drop-shadow-[0_1px_1px_rgba(15,23,42,0.35)]"
        style={{ transform: `rotate(${rotation}deg)` }}
      >
        <AirframeSvg
          category={category}
          fill={fill}
          stroke={stroke}
          accent={accent}
          cockpit={cockpit}
        />
      </svg>
    </div>
  );
}
