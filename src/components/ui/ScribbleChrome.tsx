import React from 'react';

export type SketchFrameVariant =
  | 'folio'
  | 'note'
  | 'mini'
  | 'card-a'
  | 'card-b'
  | 'card-rose';

interface SketchFrameProps {
  variant?: SketchFrameVariant;
  className?: string;
  strokeColor?: string;
}

/**
 * Lightweight, responsive SVG hand-drawn sketch outline overlay.
 * Uses `vectorEffect="non-scaling-stroke"` + `preserveAspectRatio="none"` so the
 * gently irregular pencil/ink contour stays crisp (1.35px) at every viewport size
 * without distorting stroke thickness or clipping content.
 */
export const SketchFrame: React.FC<SketchFrameProps> = ({
  variant = 'note',
  className = '',
  strokeColor,
}) => {
  const stroke =
    strokeColor ??
    (variant === 'card-rose' ? 'rgba(156, 91, 87, 0.56)' : 'rgba(78, 64, 52, 0.42)');

  const secondStroke =
    strokeColor ??
    (variant === 'card-rose' ? 'rgba(156, 91, 87, 0.24)' : 'rgba(78, 64, 52, 0.17)');

  const paths: Record<SketchFrameVariant, { primary: string; secondary: string }> = {
    folio: {
      primary:
        'M 6 3.2 C 34 1.4, 68 3.6, 95.5 2.4 C 98.4 2.4, 98.8 5.2, 98.6 9.5 C 99.1 38, 97.9 66, 98.7 93.2 C 98.8 97.4, 96.4 98.5, 92.8 98.3 C 64 99.1, 35 97.6, 6.8 98.5 C 2.8 98.6, 1.5 96.2, 1.7 92.4 C 1.2 63, 2.5 34, 1.6 7.8 C 1.5 4.4, 3.2 3.3, 6 3.2 Z',
      secondary:
        'M 9 1.9 C 38 3.1, 70 1.3, 94.2 3.3 C 97.5 3.6, 98.1 7.2, 97.8 14 M 96.8 89 C 97.8 95.5, 95.2 97.4, 89.2 97.6 C 62 98.1, 34 98.9, 9.5 97.3 M 2.9 14 C 2.1 40, 3.1 66, 2.5 91.5',
    },
    note: {
      primary:
        'M 5.5 3.5 C 31 1.6, 67 4.2, 95 2.6 C 98.2 2.4, 98.7 5.6, 98.4 10.2 C 99.1 42, 97.8 68, 98.6 91.5 C 98.8 96.8, 96.2 98.3, 92.2 98 C 65 99.2, 33 97.2, 7.2 98.4 C 3.2 98.6, 1.6 95.8, 1.8 90.8 C 1.1 60, 2.7 32, 1.7 8.5 C 1.6 4.8, 3.1 3.7, 5.5 3.5 Z',
      secondary:
        'M 11 2.2 C 42 3.8, 72 1.8, 93 3.9 M 89 96.8 C 61 98.6, 30 96.5, 8.8 97.5',
    },
    mini: {
      primary:
        'M 5 4.5 C 33 2, 68 5, 95 3.2 C 98 3, 98.8 7, 98.5 14 C 99.1 44, 98 66, 98.6 88 C 98.8 95, 96 97.8, 91.5 97.4 C 66 99, 34 96.4, 6.8 97.8 C 3 98, 1.4 94.5, 1.6 87.5 C 1.1 58, 2.4 33, 1.5 11.5 C 1.4 6.2, 2.8 4.8, 5 4.5 Z',
      secondary: 'M 10 2.6 C 45 4.6, 74 2.4, 92 4.5',
    },
    'card-a': {
      primary:
        'M 4.8 3.6 C 36 1.8, 66 4, 95.6 2.8 C 98.3 2.8, 98.8 6, 98.5 11.2 C 99 42, 97.9 67, 98.6 91.5 C 98.7 96.4, 96 98.1, 92 97.9 C 62 98.9, 34 97.3, 6.2 98.2 C 2.7 98.3, 1.5 95.4, 1.7 90.2 C 1.2 60, 2.3 33, 1.6 8.8 C 1.5 5, 2.8 3.7, 4.8 3.6 Z',
      secondary: 'M 12 2.4 C 46 3.6, 73 2, 92 3.7',
    },
    'card-b': {
      primary:
        'M 6.2 2.8 C 33 4.2, 69 1.7, 94.8 3.6 C 98 3.9, 98.7 6.8, 98.4 12 C 98.9 43, 97.6 69, 98.5 90.8 C 98.6 96.2, 95.8 98.4, 91.6 98.1 C 64 97.4, 33 99, 7.2 97.8 C 3.1 97.6, 1.6 95, 1.8 89.6 C 1.3 59, 2.6 31, 1.7 8.2 C 1.7 4.2, 3.6 2.7, 6.2 2.8 Z',
      secondary: 'M 10 97.1 C 41 98.5, 70 96.8, 91 97.6',
    },
    'card-rose': {
      primary:
        'M 5.6 3.2 C 35 1.6, 68 3.8, 95.2 2.7 C 98.3 2.6, 98.8 5.8, 98.5 10.6 C 99.1 40, 97.8 67, 98.6 92 C 98.8 96.8, 96 98.3, 92.2 98.1 C 63 99, 34 97.4, 6.5 98.3 C 2.9 98.4, 1.5 95.8, 1.7 90.8 C 1.2 61, 2.5 34, 1.6 8.4 C 1.6 4.7, 3.2 3.3, 5.6 3.2 Z',
      secondary:
        'M 10 2.1 C 41 3.4, 71 1.7, 93.2 3.6 M 91 97.2 C 63 98.5, 32 96.9, 9.2 97.8',
    },
  };

  const active = paths[variant];

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className={`pointer-events-none absolute inset-0 h-full w-full overflow-visible ${className}`}
      fill="none"
    >
      <path
        d={active.primary}
        stroke={stroke}
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={active.secondary}
        stroke={secondStroke}
        strokeWidth="1"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
};

interface SketchDividerProps {
  className?: string;
  color?: string;
}

/**
 * Hand-drawn pencil/ink wavy rule replacing rigid horizontal CSS border lines.
 */
export const SketchDivider: React.FC<SketchDividerProps> = ({
  className = '',
  color = 'rgba(92, 77, 65, 0.24)',
}) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 400 10"
    preserveAspectRatio="none"
    className={`block h-[7px] w-full overflow-visible ${className}`}
    fill="none"
  >
    <path
      d="M 1 5.5 C 52 3.1, 108 7.3, 165 4.8 C 228 2.4, 294 7.1, 352 4.6 C 374 3.8, 389 5.3, 399 4.7"
      stroke={color}
      strokeWidth="1.25"
      strokeLinecap="round"
      vectorEffect="non-scaling-stroke"
    />
    <path
      d="M 24 6.2 C 95 4.6, 172 6.8, 256 5.1 C 318 3.9, 358 6.2, 382 5.4"
      stroke={color}
      strokeWidth="0.7"
      strokeLinecap="round"
      opacity="0.48"
      vectorEffect="non-scaling-stroke"
    />
  </svg>
);

interface SketchCornerSprigProps {
  className?: string;
  variant?: 'leaf' | 'blossom';
}

/**
 * Restrained hand-sketched ink botanical corner doodle for journal pages.
 * Intended to be used sparingly on primary folio cards only.
 */
export const SketchCornerSprig: React.FC<SketchCornerSprigProps> = ({
  className = '',
  variant = 'leaf',
}) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 58 46"
    className={`pointer-events-none select-none overflow-visible ${className}`}
    fill="none"
  >
    {/* Fine sketched stem */}
    <path
      d="M 6 38 C 16 33, 28 24, 44 10"
      stroke="#6d5d4e"
      strokeWidth="1.25"
      strokeLinecap="round"
      opacity="0.52"
    />
    {/* Small sage leaves */}
    <path
      d="M 19 30 C 17 22, 23 17, 29 19 C 28 26, 24 29, 19 30 Z"
      fill="rgba(158, 173, 125, 0.24)"
      stroke="#5e6f49"
      strokeWidth="1.15"
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity="0.72"
    />
    <path
      d="M 28 24 C 35 23, 41 26, 40 31 C 33 32, 29 29, 28 24 Z"
      fill="rgba(158, 173, 125, 0.2)"
      stroke="#5e6f49"
      strokeWidth="1.15"
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity="0.68"
    />
    {variant === 'blossom' ? (
      <g opacity="0.78">
        <circle cx="45" cy="9.5" r="2.2" fill="rgba(232, 195, 190, 0.65)" stroke="#9c5b57" strokeWidth="1" />
        <circle cx="49" cy="12" r="2" fill="rgba(232, 195, 190, 0.6)" stroke="#9c5b57" strokeWidth="0.95" />
        <circle cx="42.5" cy="13.5" r="2" fill="rgba(232, 195, 190, 0.55)" stroke="#9c5b57" strokeWidth="0.95" />
        <circle cx="45.6" cy="11.8" r="1.1" fill="#c78681" />
      </g>
    ) : (
      <path
        d="M 38 14 C 39 8, 45 5, 50 7 C 49 13, 44 16, 38 14 Z"
        fill="rgba(232, 195, 190, 0.34)"
        stroke="#9c5b57"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.72"
      />
    )}
  </svg>
);

interface SketchUnderlineProps {
  className?: string;
  color?: string;
}

/**
 * Tiny hand-drawn ink underline stroke for active phase cues and focal headings.
 */
export const SketchUnderline: React.FC<SketchUnderlineProps> = ({
  className = '',
  color = 'currentColor',
}) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 60 6"
    preserveAspectRatio="none"
    className={`pointer-events-none block h-[5px] w-full overflow-visible ${className}`}
    fill="none"
  >
    <path
      d="M 1 4.2 C 16 1.8, 38 5.2, 59 2.6"
      stroke={color}
      strokeWidth="1.5"
      strokeLinecap="round"
      vectorEffect="non-scaling-stroke"
    />
  </svg>
);
