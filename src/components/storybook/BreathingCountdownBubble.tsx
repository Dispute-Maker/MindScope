import React from 'react';
import type { SlowBreathPhase, SlowBreathStatus } from '../../hooks/useSlowBreathing';
import { ParchmentLabel } from './ParchmentLabel';

interface BreathingCountdownBubbleProps {
  status: SlowBreathStatus;
  phase: SlowBreathPhase;
  secondsLeft: number;
  phaseProgress: number;
  showCompletionMessage: boolean;
  reducedMotion: boolean;
}

const PHASE_LABEL: Record<SlowBreathPhase, string> = {
  inhale: 'INHALE',
  hold: 'HOLD',
  exhale: 'EXHALE',
  rest: 'REST',
};

const PHASE_INK_COLOR: Record<SlowBreathPhase, string> = {
  inhale: '#3f5230',
  hold: '#9c403d',
  exhale: '#754842',
  rest: '#4c4037',
};

/**
 * Illustrated parchment breathing instruction label floating in clear space above
 * the seated girl's head. Uses responsive anchoring on narrow screens so phase text
 * and the handwritten completion note ("A little calmer, perhaps? 🌷") never clip
 * outside the viewport edge.
 */
export const BreathingCountdownBubble: React.FC<BreathingCountdownBubbleProps> = React.memo(
  ({ status, phase, secondsLeft, phaseProgress, showCompletionMessage, reducedMotion }) => {
    const isBreathingVisible = status === 'active' || status === 'paused';
    const isCompletionVisible = showCompletionMessage && status === 'completed';

    const eased = 0.5 - Math.cos(phaseProgress * Math.PI) / 2;
    const breathScale =
      reducedMotion || status !== 'active'
        ? 1
        : phase === 'inhale'
          ? 0.98 + eased * 0.05
          : phase === 'hold'
            ? 1.03 + Math.sin(phaseProgress * Math.PI * 2) * 0.012
            : phase === 'exhale'
              ? 1.03 - eased * 0.05
              : 0.98;

    const inkColor = status === 'paused' ? '#584b41' : PHASE_INK_COLOR[phase];

    return (
      <>
        {/* Active/paused breathing phase countdown label */}
        <div
          className="pointer-events-none absolute left-[34%] bottom-[89%] z-30 select-none sm:left-1/2"
          style={{
            transform: `translate3d(-50%, ${isBreathingVisible ? '0px' : '10px'}, 0) scale(${
              isBreathingVisible ? breathScale.toFixed(3) : 0.9
            })`,
            opacity: isBreathingVisible ? 1 : 0,
            transition:
              'opacity 420ms cubic-bezier(0.16, 1, 0.3, 1), transform 220ms ease-out',
          }}
          aria-hidden="true"
        >
          {isBreathingVisible && (
            <ParchmentLabel className="min-w-[96px] sm:min-w-[168px]">
              <p
                className="font-handwritten flex items-center justify-center gap-1.5 whitespace-nowrap text-[15px] leading-tight font-semibold tracking-[0.03em] sm:gap-2 sm:text-[25px]"
                style={{ color: inkColor }}
              >
                <span>{status === 'paused' ? 'PAUSED' : PHASE_LABEL[phase]}</span>
                <span aria-hidden="true" className="opacity-45">
                  ·
                </span>
                <span
                  key={`${phase}-${secondsLeft}`}
                  className="inline-block min-w-[0.75em] font-bold tabular-nums"
                  style={{
                    animation:
                      reducedMotion || status === 'paused'
                        ? undefined
                        : 'countdownPop 300ms cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                >
                  {secondsLeft}
                </span>
              </p>
            </ParchmentLabel>
          )}
        </div>

        {/* Quiet handwritten final completion moment — gently fades in only after audio reaches silence */}
        <div
          className="pointer-events-none absolute left-[24%] bottom-[89%] z-30 select-none sm:left-1/2"
          style={{
            transform: `translate3d(-50%, ${isCompletionVisible ? '0px' : '8px'}, 0) scale(${
              isCompletionVisible ? 1 : 0.95
            })`,
            opacity: isCompletionVisible ? 1 : 0,
            transition: reducedMotion
              ? 'opacity 250ms ease'
              : 'opacity 950ms cubic-bezier(0.16, 1, 0.3, 1), transform 950ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          aria-live="polite"
        >
          {isCompletionVisible && (
            <ParchmentLabel className="min-w-[138px] sm:min-w-[235px]">
              <p className="font-handwritten whitespace-nowrap text-[14.5px] leading-snug font-semibold tracking-[0.01em] text-[#4a3e35] sm:text-[24px]">
                A little calmer, perhaps? 🌷
              </p>
            </ParchmentLabel>
          )}
        </div>
      </>
    );
  }
);
BreathingCountdownBubble.displayName = 'BreathingCountdownBubble';
