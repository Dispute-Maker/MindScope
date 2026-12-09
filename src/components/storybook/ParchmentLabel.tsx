import React from 'react';
import { SketchFrame } from '../ui/ScribbleChrome';

interface ParchmentLabelProps {
  children: React.ReactNode;
  className?: string;
  showFloralDoodle?: boolean;
}

/**
 * Shared illustrated parchment-paper label used for both the girl's decorative
 * thought bubble and the guided breathing phase instructions.
 * Matches MindScope's hand-drawn scribble language with warm paper grain,
 * an organic non-pill silhouette, pencil-sketch outline, subtle paper shadow,
 * and generous horizontal padding so single-line handwritten text breathes cleanly.
 */
export const ParchmentLabel: React.FC<ParchmentLabelProps> = React.memo(
  ({ children, className = '', showFloralDoodle = true }) => {
    return (
      <div
        className={`relative w-max max-w-[min(76vw,220px)] px-3 py-1 text-center sm:max-w-[min(86vw,300px)] sm:px-7 sm:py-2.5 ${className}`}
        style={{
          backgroundImage:
            'var(--sketch-paper-grain), linear-gradient(180deg, rgba(251, 246, 234, 0.96) 0%, rgba(244, 236, 220, 0.94) 100%)',
          backgroundSize: '96px 96px, auto',
          borderRadius: '18px 11px 20px 13px / 12px 16px 11px 15px',
          boxShadow:
            '2.5px 3.5px 0 rgba(74, 60, 48, 0.14), 0 8px 18px -10px rgba(58, 46, 35, 0.28)',
        }}
      >
        {/* Delicate imperfect pencil/ink sketch border */}
        <SketchFrame variant="mini" strokeColor="rgba(78, 64, 52, 0.5)" />

        {/* Tiny hand-drawn floral & sage leaf corner doodle */}
        {showFloralDoodle && (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 22"
            className="pointer-events-none absolute -top-1.5 -left-1.5 h-3.5 w-3.5 overflow-visible sm:-top-2 sm:-left-2 sm:h-5 sm:w-5"
            fill="none"
          >
            <path
              d="M 11 16 C 6 15, 3 11, 5 7.5 C 9 8.5, 11.5 12, 11 16 Z"
              fill="rgba(158, 173, 125, 0.42)"
              stroke="#5e6f49"
              strokeWidth="1.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="13.5" cy="7.2" r="2.1" fill="#f2d6d1" stroke="#9c5b57" strokeWidth="0.95" />
            <circle cx="17.2" cy="9.4" r="2" fill="#f2d6d1" stroke="#9c5b57" strokeWidth="0.95" />
            <circle cx="14.2" cy="12.2" r="2" fill="#f2d6d1" stroke="#9c5b57" strokeWidth="0.95" />
            <circle cx="10.8" cy="10.2" r="1.9" fill="#f2d6d1" stroke="#9c5b57" strokeWidth="0.95" />
            <circle cx="13.9" cy="9.8" r="1.15" fill="#c78681" />
          </svg>
        )}

        <div className="relative z-10">{children}</div>
      </div>
    );
  }
);
ParchmentLabel.displayName = 'ParchmentLabel';
