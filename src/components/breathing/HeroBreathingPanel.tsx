import React from 'react';
import {
  Leaf,
  MessageCircle,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  EXHALE_SECONDS,
  HOLD_SECONDS,
  INHALE_SECONDS,
  TOTAL_CYCLE_SECONDS,
  type SlowBreathPhase,
  type SlowBreathingState,
} from '../../hooks/useSlowBreathing';
import { SketchDivider, SketchFrame, SketchUnderline } from '../ui/ScribbleChrome';

interface HeroBreathingPanelProps {
  breathing: SlowBreathingState;
  reducedMotion: boolean;
}

const PHASE_COPY: Record<SlowBreathPhase, { title: string; cue: string; color: string }> = {
  inhale: {
    title: 'Inhale',
    cue: 'Breathe in slowly...',
    color: '#4c5f38',
  },
  hold: {
    title: 'Hold',
    cue: 'And gently hold...',
    color: '#a84744',
  },
  exhale: {
    title: 'Exhale',
    cue: 'Now, breathe out...',
    color: '#86544e',
  },
  rest: {
    title: 'Rest',
    cue: 'Beautiful. Take your time.',
    color: '#63564c',
  },
};

/**
 * Hand-drawn storybook parchment breathing note anchored cleanly within the hero viewport,
 * leaving generous open countryside space for the seated girl (66% width) and puppy.
 * Uses responsive viewport-constrained sizing, flex wrapping, and min-w-0 guards so
 * controls and phase text stay completely visible on desktop, tablet, and mobile.
 */
export const HeroBreathingPanel: React.FC<HeroBreathingPanelProps> = React.memo(
  ({ breathing, reducedMotion }) => {
    if (breathing.status === 'idle') return null;

    const isApproaching = breathing.status === 'approaching';
    const isPaused = breathing.status === 'paused';
    const isClosing = breathing.status === 'closing';
    const isCompleted = breathing.status === 'completed';
    const phaseInfo = PHASE_COPY[breathing.phase];
    const cyclePct = Math.max(0, Math.min(100, breathing.cycleProgress * 100));
    const currentCycleNumber = Math.min(breathing.targetCycles, breathing.completedCycles + 1);
    const volumePercent = Math.round((breathing.isMuted ? 0 : breathing.volume) * 100);

    const t1 = (INHALE_SECONDS / TOTAL_CYCLE_SECONDS) * 100;
    const t2 = ((INHALE_SECONDS + HOLD_SECONDS) / TOTAL_CYCLE_SECONDS) * 100;
    const t3 = ((INHALE_SECONDS + HOLD_SECONDS + EXHALE_SECONDS) / TOTAL_CYCLE_SECONDS) * 100;

    return (
      <div
        className="storybook-note-card mt-2 box-border w-full max-w-[min(100%,295px)] px-3 py-2 sm:mt-5 sm:max-w-[min(100%,375px)] sm:px-5 sm:py-4 lg:max-w-[min(100%,395px)]"
        aria-live="polite"
      >
        <SketchFrame variant="note" />

        <div className="relative z-10 min-w-0">
          {isApproaching ? (
            <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-editorial text-[15px] leading-snug text-[#2b231e] sm:text-lg">
                  Let&apos;s take a little moment for ourselves.
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[#574b42] sm:mt-1 sm:text-xs sm:leading-relaxed">
                  Settling softly beneath the flowering tree...
                </p>
              </div>
              <button
                type="button"
                onClick={breathing.stop}
                className="btn-storybook btn-storybook-secondary btn-shape-b min-h-[30px] shrink-0 gap-1 px-2.5 py-1 text-[11px] font-semibold sm:min-h-[36px] sm:gap-1.5 sm:px-3.5 sm:py-1.5 sm:text-xs"
              >
                <Square className="h-2 w-2 fill-current sm:h-2.5 sm:w-2.5" aria-hidden="true" />
                STOP
              </button>
            </div>
          ) : isClosing ? (
            <div className="min-w-0">
              <p className="font-editorial text-[15px] leading-snug text-[#2b231e] sm:text-xl">
                {breathing.closingStage === 'speaking'
                  ? 'Ahh... that feels nice.'
                  : breathing.closingStage === 'fading'
                    ? 'Letting the stillness settle...'
                    : 'Taking a quiet breath...'}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#574b42] sm:mt-1 sm:text-sm sm:leading-relaxed">
                {breathing.closingStage === 'speaking'
                  ? 'I feel a little more relaxed now. 🌸'
                  : breathing.closingStage === 'fading'
                    ? 'Softly fading back into the quiet meadow...'
                    : 'Resting together beneath the blossoms...'}
              </p>
            </div>
          ) : isCompleted ? (
            <div className="min-w-0">
              <h2 className="font-editorial text-base font-normal text-[#2b231e] sm:text-2xl">
                A quiet moment of calm.
              </h2>
              <p className="mt-0.5 text-[11px] leading-snug text-[#574b42] sm:mt-1 sm:text-sm sm:leading-relaxed">
                Stay here as long as you like, or begin another breath whenever you feel ready.
              </p>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 sm:mt-4 sm:gap-2.5">
                <button
                  type="button"
                  onClick={breathing.restart}
                  className="btn-storybook btn-storybook-sage btn-shape-a min-h-[30px] gap-1 px-3 py-1 text-[11px] font-medium sm:min-h-[38px] sm:gap-1.5 sm:px-4 sm:py-1.5 sm:text-xs"
                >
                  <RotateCcw className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  Breathe again
                </button>

                <button
                  type="button"
                  onClick={breathing.stop}
                  className="btn-storybook btn-storybook-secondary btn-shape-b min-h-[30px] gap-1 px-3 py-1 text-[11px] font-semibold sm:min-h-[38px] sm:gap-1.5 sm:px-4 sm:py-1.5 sm:text-xs"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Clean inline rhythm sequence with hand-drawn active underline + cycle count */}
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] text-[#6f6257] sm:gap-y-1 sm:text-[11px]">
                <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 tracking-wide uppercase sm:gap-x-1.5">
                  {(['inhale', 'hold', 'exhale', 'rest'] as const).map((stepPhase, idx) => {
                    const active = breathing.phase === stepPhase && !isPaused;
                    return (
                      <React.Fragment key={stepPhase}>
                        {idx > 0 && <span aria-hidden="true">·</span>}
                        <span
                          className={`relative inline-block pb-0.5 ${active ? 'font-semibold' : ''}`}
                          style={active ? { color: PHASE_COPY[stepPhase].color } : undefined}
                        >
                          {stepPhase}
                          {active && (
                            <SketchUnderline
                              color={PHASE_COPY[stepPhase].color}
                              className="absolute inset-x-0 -bottom-0.5 opacity-80"
                            />
                          )}
                        </span>
                      </React.Fragment>
                    );
                  })}
                </div>

                <span className="font-handwritten shrink-0 text-sm leading-none font-semibold tabular-nums text-[#6a5c50] sm:text-base">
                  {currentCycleNumber}/{breathing.targetCycles}
                </span>
              </div>

              {/* Phase headline + standalone scribbled handwritten countdown (ZERO background badge) */}
              <div className="mt-1 flex items-baseline justify-between gap-2 sm:mt-1.5 sm:gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="font-editorial text-base font-normal text-[#2b231e] sm:text-2xl">
                    {isPaused ? `Paused · ${phaseInfo.title}` : phaseInfo.title}
                  </h2>
                  <p className="text-[11px] leading-snug text-[#4f433b] sm:mt-0.5 sm:text-sm sm:leading-relaxed">
                    {isPaused
                      ? 'Holding your spot — resume whenever you feel ready.'
                      : phaseInfo.cue}
                  </p>
                </div>

                <div className="flex shrink-0 items-baseline gap-0.5 pr-0.5 sm:pr-1">
                  <span
                    key={`${breathing.phase}-${breathing.secondsLeft}`}
                    className="font-handwritten text-2xl leading-none font-bold tabular-nums sm:text-4xl"
                    style={{
                      color: phaseInfo.color,
                      animation:
                        reducedMotion || isPaused
                          ? undefined
                          : 'countdownPop 300ms cubic-bezier(0.16, 1, 0.3, 1)',
                    }}
                  >
                    {breathing.secondsLeft}
                  </span>
                </div>
              </div>

              {/* Slender hand-inked parchment cycle progress bar */}
              <div className="mt-2 sm:mt-3" aria-hidden="true">
                <div className="storybook-progress-track h-2 w-full overflow-hidden sm:h-2.5">
                  <div
                    className="h-full w-full origin-left transition-[background-color] duration-500"
                    style={{
                      transform: `scaleX(${(cyclePct / 100).toFixed(4)})`,
                      backgroundColor: phaseInfo.color,
                      opacity: 0.85,
                      borderRadius: '0 6px 4px 0',
                    }}
                  />
                  <span
                    className="absolute inset-y-0 w-px bg-[#fbf8f2]/90"
                    style={{ left: `${t1}%` }}
                  />
                  <span
                    className="absolute inset-y-0 w-px bg-[#fbf8f2]/90"
                    style={{ left: `${t2}%` }}
                  />
                  <span
                    className="absolute inset-y-0 w-px bg-[#fbf8f2]/90"
                    style={{ left: `${t3}%` }}
                  />
                </div>
              </div>

              {/* Hand-drawn session controls: Pause/Resume, Restart, STOP */}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 sm:mt-3.5 sm:gap-2">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={isPaused ? breathing.resume : breathing.pause}
                    className="btn-storybook btn-storybook-sage btn-shape-a min-h-[30px] gap-1 px-2.5 py-1 text-[11px] font-medium sm:min-h-[36px] sm:gap-1.5 sm:px-3.5 sm:py-1.5 sm:text-xs"
                  >
                    {isPaused ? (
                      <>
                        <Play className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                        Resume
                      </>
                    ) : (
                      <>
                        <Pause className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                        Pause
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={breathing.restart}
                    aria-label="Restart breathing session"
                    title="Restart breathing"
                    className="btn-storybook btn-storybook-ink btn-shape-c min-h-[30px] gap-1 px-2 py-1 text-[11px] font-medium sm:min-h-[36px] sm:px-2.5 sm:py-1.5 sm:text-xs"
                  >
                    <RotateCcw className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Restart</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={breathing.stop}
                  className="btn-storybook btn-storybook-secondary btn-shape-b min-h-[30px] gap-1 px-2.5 py-1 text-[11px] font-semibold tracking-wide sm:min-h-[36px] sm:gap-1.5 sm:px-3.5 sm:py-1.5 sm:text-xs"
                >
                  <Square className="h-2 w-2 fill-current sm:h-2.5 sm:w-2.5" aria-hidden="true" />
                  STOP
                </button>
              </div>
            </>
          )}

          {/* Hand-drawn companion voice, garden ambience, overall mute & volume controls */}
          <div className="mt-2 pt-0.5 sm:mt-3.5 sm:pt-1">
            <SketchDivider color="rgba(92, 77, 65, 0.22)" />

            <div
              className="mt-1.5 flex flex-wrap items-center justify-between gap-1 sm:mt-2.5 sm:gap-1.5"
              role="group"
              aria-label="Breathing sound controls"
            >
              <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                <button
                  type="button"
                  onClick={breathing.toggleVoice}
                  aria-pressed={breathing.voiceEnabled}
                  aria-label={
                    breathing.voiceEnabled ? 'Turn companion voice off' : 'Turn companion voice on'
                  }
                  className={`btn-storybook btn-shape-a h-7 gap-1 px-2 text-[10px] font-medium sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-[11px] ${
                    breathing.voiceEnabled ? 'btn-storybook-chip-on' : 'btn-storybook-chip-off'
                  } ${breathing.isMuted ? 'opacity-60' : ''}`}
                >
                  <MessageCircle className="h-2.5 w-2.5 sm:h-3 sm:w-3" aria-hidden="true" />
                  <span>Voice</span>
                </button>

                <button
                  type="button"
                  onClick={breathing.toggleAmbience}
                  aria-pressed={breathing.ambienceEnabled}
                  aria-label={
                    breathing.ambienceEnabled
                      ? 'Turn nature ambience off'
                      : 'Turn nature ambience on'
                  }
                  className={`btn-storybook btn-shape-b h-7 gap-1 px-2 text-[10px] font-medium sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-[11px] ${
                    breathing.ambienceEnabled ? 'btn-storybook-chip-on' : 'btn-storybook-chip-off'
                  } ${breathing.isMuted ? 'opacity-60' : ''}`}
                >
                  <Leaf className="h-2.5 w-2.5 sm:h-3 sm:w-3" aria-hidden="true" />
                  <span>Nature</span>
                </button>
              </div>

              <button
                type="button"
                onClick={breathing.toggleMute}
                aria-pressed={!breathing.isMuted}
                aria-label={
                  breathing.isMuted ? 'Turn overall sound on' : 'Mute all breathing sound'
                }
                className={`btn-storybook btn-shape-c h-7 gap-1 px-2 text-[10px] font-medium sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-[11px] ${
                  breathing.isMuted ? 'btn-storybook-chip-off' : 'btn-storybook-ink'
                }`}
              >
                {breathing.isMuted ? (
                  <>
                    <VolumeX className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                    <span>Muted</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                    <span>Sound</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-1.5 flex min-w-0 items-center gap-2 sm:mt-2.5 sm:gap-2.5">
              <label
                htmlFor="mindscope-breathing-volume"
                className="font-handwritten shrink-0 text-[13px] leading-none font-semibold text-[#6a5c50] sm:text-[15px]"
              >
                Volume
              </label>
              <input
                id="mindscope-breathing-volume"
                type="range"
                min={0}
                max={100}
                step={2}
                value={volumePercent}
                onChange={(e) => breathing.setVolume(Number(e.target.value) / 100)}
                aria-label="Breathing sound volume"
                className={`storybook-volume-slider min-w-0 flex-1 ${
                  breathing.isMuted ? 'opacity-55' : ''
                }`}
                style={{ '--vol-pct': `${volumePercent}%` } as React.CSSProperties}
              />
              <span className="font-handwritten w-7 shrink-0 text-right text-[13px] leading-none font-semibold tabular-nums text-[#6a5c50] sm:w-8 sm:text-[15px]">
                {volumePercent}%
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }
);
HeroBreathingPanel.displayName = 'HeroBreathingPanel';
