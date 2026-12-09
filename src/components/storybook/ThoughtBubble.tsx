import React from 'react';
import { ParchmentLabel } from './ParchmentLabel';

interface ThoughtBubbleProps {
  text: string | null;
  visible: boolean;
  /** Girl's horizontal position in viewport % so the thought stays in open landscape & clear of edges */
  anchorXPercent: number;
  isMobile?: boolean;
}

/**
 * Illustrated parchment thought bubble floating above the girl's head.
 * - Desktop (lg+): positioned slightly to the right of her head in open sky, suppressed near left hero text.
 * - Mobile: compact bubble centered & edge-clamped above her head in the open meadow below the intro card.
 */
export const ThoughtBubble: React.FC<ThoughtBubbleProps> = React.memo(
  ({ text, visible, anchorXPercent, isMobile = false }) => {
    // On desktop, suppress decorative thought bubble near the left hero text/CTA region.
    // On mobile, Khushi roams below the compact intro panel so she has open meadow across the width.
    const hasOpenLandscapeSpace = isMobile ? true : anchorXPercent >= 48;
    const shouldShow = Boolean(visible && text && hasOpenLandscapeSpace);

    // Edge-safe horizontal clamping (mobile centers above head; desktop preserves right-offset sky drift)
    const horizontalShift = isMobile
      ? anchorXPercent <= 28
        ? '-16%'
        : anchorXPercent <= 42
          ? '-34%'
          : anchorXPercent <= 58
            ? '-50%'
            : anchorXPercent <= 72
              ? '-66%'
              : '-84%'
      : anchorXPercent <= 66
        ? '0%'
        : anchorXPercent <= 74
          ? '-22%'
          : anchorXPercent <= 80
            ? '-42%'
            : '-68%';

    // Keep the hand-drawn thought trail naturally aligned toward her head
    const trailAlignClass = isMobile
      ? anchorXPercent <= 28
        ? 'self-start ml-3'
        : anchorXPercent >= 72
          ? 'self-end mr-4'
          : 'self-center'
      : anchorXPercent <= 66
        ? 'self-start ml-3'
        : anchorXPercent <= 74
          ? 'self-start ml-10'
          : anchorXPercent <= 80
            ? 'self-center -ml-6'
            : 'self-center ml-8';

    return (
      <div
        className={`pointer-events-none absolute z-30 select-none ${
          isMobile
            ? 'left-1/2 bottom-[88%] block'
            : 'left-[76%] bottom-[85%] hidden lg:block'
        }`}
        style={{
          transform: `translate3d(${horizontalShift}, ${shouldShow ? '0px' : '10px'}, 0) scale(${
            shouldShow ? 1 : 0.92
          })`,
          opacity: shouldShow ? 1 : 0,
          transition:
            'opacity 420ms cubic-bezier(0.16, 1, 0.3, 1), transform 460ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        aria-live="polite"
      >
        {text && (
          <div className="relative flex flex-col">
            <ParchmentLabel>
              <p className="font-handwritten whitespace-nowrap text-[14.5px] leading-tight font-semibold tracking-[0.015em] text-[#3a2e26] sm:text-[24px]">
                {text}
              </p>
            </ParchmentLabel>

            {/* Delicate hand-drawn parchment-and-ink thought trail curving down-left toward her head */}
            <svg
              width="38"
              height="20"
              viewBox="0 0 38 20"
              className={`mt-0.5 h-3.5 w-7 overflow-visible sm:h-[20px] sm:w-[38px] ${trailAlignClass}`}
              style={{ filter: 'drop-shadow(0 1px 1.5px rgba(58, 46, 35, 0.2))' }}
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M 21.5 2.4 C 24.4 2.1, 26 4.1, 25.4 6.4 C 24.8 8.4, 22.2 9.1, 20.1 8.2 C 18.4 7.3, 18.7 2.8, 21.5 2.4 Z"
                fill="#f8f2e4"
                stroke="rgba(78, 64, 52, 0.52)"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
              <path
                d="M 13.6 10.2 C 15.4 10, 16.4 11.3, 16 12.8 C 15.5 14.1, 13.8 14.5, 12.5 13.8 C 11.5 13.1, 11.9 10.4, 13.6 10.2 Z"
                fill="#f8f2e4"
                stroke="rgba(78, 64, 52, 0.5)"
                strokeWidth="1.15"
                strokeLinecap="round"
              />
              <path
                d="M 7.6 15.6 C 8.7 15.5, 9.3 16.3, 9 17.2 C 8.7 18, 7.6 18.2, 6.8 17.7 C 6.2 17.3, 6.5 15.7, 7.6 15.6 Z"
                fill="#f8f2e4"
                stroke="rgba(78, 64, 52, 0.48)"
                strokeWidth="1.05"
                strokeLinecap="round"
              />
            </svg>
          </div>
        )}
      </div>
    );
  }
);
ThoughtBubble.displayName = 'ThoughtBubble';
