import { useCallback, useEffect, useRef, useState } from 'react';
import { breathingAudio, type VoiceCueId } from '../lib/breathingAudio';

export type SlowBreathStatus =
  | 'idle'
  | 'approaching'
  | 'active'
  | 'paused'
  | 'closing'
  | 'completed';

export type SlowBreathPhase = 'inhale' | 'hold' | 'exhale' | 'rest';

export type ClosingStage = 'none' | 'pausing' | 'speaking' | 'fading' | 'message';

export const INHALE_SECONDS = 4;
export const HOLD_SECONDS = 3;
export const EXHALE_SECONDS = 5;
export const REST_SECONDS = 2;
export const SESSION_TARGET_CYCLES = 3;
export const TOTAL_CYCLE_SECONDS =
  INHALE_SECONDS + HOLD_SECONDS + EXHALE_SECONDS + REST_SECONDS;

export const PHASE_DURATION_MAP: Record<SlowBreathPhase, number> = {
  inhale: INHALE_SECONDS,
  hold: HOLD_SECONDS,
  exhale: EXHALE_SECONDS,
  rest: REST_SECONDS,
};

const PHASE_START_OFFSET: Record<SlowBreathPhase, number> = {
  inhale: 0,
  hold: INHALE_SECONDS,
  exhale: INHALE_SECONDS + HOLD_SECONDS,
  rest: INHALE_SECONDS + HOLD_SECONDS + EXHALE_SECONDS,
};

const NEXT_PHASE_MAP: Record<SlowBreathPhase, SlowBreathPhase> = {
  inhale: 'hold',
  hold: 'exhale',
  exhale: 'rest',
  rest: 'inhale',
};

const ALL_VOICE_CUES: VoiceCueId[] = [
  'welcome',
  'inhale',
  'hold',
  'exhale',
  'rest',
  'completion',
];

export interface SlowBreathingState {
  status: SlowBreathStatus;
  phase: SlowBreathPhase;
  closingStage: ClosingStage;
  /** True ONLY after closing dialogue and audio fade-out finish cleanly */
  showCompletionMessage: boolean;
  /** 0..1 progress within the current phase (inhale, hold, exhale, or rest) */
  phaseProgress: number;
  /** 0..1 overall progress across the complete INHALE -> HOLD -> EXHALE -> REST cycle */
  cycleProgress: number;
  /** Smooth integer countdown remaining in current phase */
  secondsLeft: number;
  completedCycles: number;
  targetCycles: number;
  /** Audio controls: master sound, companion voice, garden ambience, and volume */
  isMuted: boolean;
  voiceEnabled: boolean;
  ambienceEnabled: boolean;
  volume: number;
  /** Begins walking to the designated right-side breathing spot (or resumes/restarts as needed) */
  start: () => void;
  /** Called by StorybookWorldStage once the girl arrives and sits beneath the flowering tree */
  markArrived: () => void;
  pause: () => void;
  resume: () => void;
  restart: () => void;
  stop: () => void;
  toggleMute: () => void;
  toggleVoice: () => void;
  toggleAmbience: () => void;
  setVolume: (nextVolume: number) => void;
}

/**
 * Single authoritative breathing clock mounted at App root so breathing
 * continues seamlessly while scrolling down or back up—never pausing, resetting,
 * or duplicating animation loops or voice playback.
 *
 * Distinct user actions:
 * - START: nature ambience fades in (~2.4s) -> brief ambient moment -> opening welcome -> Cycle 1
 * - STOP (anytime during active or paused breathing): halts cycle progression, lets any active
 *   breathing voice finish naturally without overlap, cancels queued instructions, plays the
 *   closing line once ("Ahh... that feels nice. I feel a little more relaxed now."), fades out
 *   nature ambience (~3.5s) into silence, then reveals "A little calmer, perhaps? 🌷"
 * - PAUSE: freezes phase & smoothly pauses audio; never triggers closing dialogue
 * - MUTE: smoothly fades audio out; never triggers closing dialogue; remains silent
 * - RESTART: resets completion/audio state and cleanly replays the opening sequence
 */
export function useSlowBreathing(progressStep = 0.008): SlowBreathingState {
  const [status, setStatus] = useState<SlowBreathStatus>('idle');
  const [phase, setPhase] = useState<SlowBreathPhase>('inhale');
  const [closingStage, setClosingStage] = useState<ClosingStage>('none');
  const [phaseProgress, setPhaseProgress] = useState(0);
  const [cycleProgress, setCycleProgress] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState<number>(INHALE_SECONDS);
  const [completedCycles, setCompletedCycles] = useState(0);

  // Audio controls state (audio NEVER autoplays until user explicitly starts breathing)
  const [isMuted, setIsMuted] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [ambienceEnabled, setAmbienceEnabled] = useState(true);
  const [volume, setVolumeState] = useState(0.78);

  const statusRef = useRef<SlowBreathStatus>('idle');
  const phaseRef = useRef<SlowBreathPhase>('inhale');
  const elapsedRef = useRef(0);
  const cycleNumberRef = useRef(1);
  const completedCyclesRef = useRef(0);
  const lastSpokenKeyRef = useRef('');
  const lastCommittedPhaseProgressRef = useRef(0);
  const lastCommittedCycleProgressRef = useRef(0);
  const progressStepRef = useRef(progressStep);
  progressStepRef.current = progressStep;

  // Mirror audio settings in refs for async timers/callbacks without stale closures
  const isMutedRef = useRef(false);
  const voiceEnabledRef = useRef(true);
  const ambienceEnabledRef = useRef(true);

  // Opening / closing orchestration guards & cancellable timer handles
  const sessionRunIdRef = useRef(0);
  const girlArrivedRef = useRef(false);
  const welcomeDoneRef = useRef(false);
  const closingTriggeredRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const relaxRafRef = useRef<number>(0);

  const updateStatus = useCallback((next: SlowBreathStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const scheduleTimer = useCallback((fn: () => void, delayMs: number): number => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, delayMs);
    timersRef.current.push(id);
    return id;
  }, []);

  const clearSequenceTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (relaxRafRef.current) {
      cancelAnimationFrame(relaxRafRef.current);
      relaxRafRef.current = 0;
    }
  }, []);

  // Clean up all timers and audio resources on unmount
  useEffect(() => {
    return () => {
      sessionRunIdRef.current += 1;
      clearSequenceTimers();
      breathingAudio.stopAll(200, 0.15);
    };
  }, [clearSequenceTimers]);

  const speakPhaseOnce = useCallback((cycleNum: number, targetPhase: SlowBreathPhase) => {
    if (closingTriggeredRef.current || statusRef.current !== 'active') return;
    const cueKey = `${cycleNum}:${targetPhase}`;
    if (lastSpokenKeyRef.current === cueKey) return;
    lastSpokenKeyRef.current = cueKey;
    breathingAudio.playVoice(targetPhase, {
      fadeInSec: 0.22,
      fadeOutPrevSec: 0.24,
    });
  }, []);

  /**
   * Transitions smoothly from 'approaching' -> 'active' ONLY after both:
   * 1) the girl has arrived and settled beneath the flowering tree, AND
   * 2) the opening voice ("Let's take a little moment for ourselves.") has finished naturally.
   */
  const tryEnterActiveBreathing = useCallback(
    (runId: number) => {
      if (runId !== sessionRunIdRef.current) return;
      if (statusRef.current !== 'approaching') return;
      if (!girlArrivedRef.current || !welcomeDoneRef.current) return;

      // Gentle 380ms breath beat before the first "Breathe in slowly..."
      scheduleTimer(() => {
        if (runId !== sessionRunIdRef.current) return;
        if (statusRef.current !== 'approaching') return;

        phaseRef.current = 'inhale';
        elapsedRef.current = 0;
        cycleNumberRef.current = 1;
        completedCyclesRef.current = 0;
        lastSpokenKeyRef.current = '';
        lastCommittedPhaseProgressRef.current = 0;
        lastCommittedCycleProgressRef.current = 0;

        setPhase('inhale');
        setPhaseProgress(0);
        setCycleProgress(0);
        setSecondsLeft(INHALE_SECONDS);
        setCompletedCycles(0);
        updateStatus('active');
      }, 380);
    },
    [scheduleTimer, updateStatus]
  );

  /**
   * Plays the warm opening experience:
   * 1. Nature ambience gradually fades in (2.4s)
   * 2. Brief pure ambient moment (~620ms)
   * 3. Opening voice ("Let's take a little moment for ourselves.") with soft ~0.58s fade-in
   * 4. Smooth handoff to Cycle 1 INHALE once arrived + intro finished
   */
  const runOpeningSequence = useCallback(
    (alreadySeated: boolean) => {
      clearSequenceTimers();
      const runId = ++sessionRunIdRef.current;

      girlArrivedRef.current = alreadySeated;
      welcomeDoneRef.current = false;
      closingTriggeredRef.current = false;

      phaseRef.current = 'inhale';
      elapsedRef.current = 0;
      cycleNumberRef.current = 1;
      completedCyclesRef.current = 0;
      lastSpokenKeyRef.current = 'welcome';
      lastCommittedPhaseProgressRef.current = 0;
      lastCommittedCycleProgressRef.current = 0;

      setClosingStage('none');
      setPhase('inhale');
      setPhaseProgress(0);
      setCycleProgress(0);
      setSecondsLeft(INHALE_SECONDS);
      setCompletedCycles(0);
      updateStatus('approaching');

      // Unlock Web Audio inside user gesture, preload all 6 cues, start smooth 2.4s nature fade-in
      breathingAudio.unlock();
      breathingAudio.preloadVoiceCues(ALL_VOICE_CUES);
      breathingAudio.stopVoice(0.24);
      breathingAudio.startAmbience(2.4);

      if (isMutedRef.current || !voiceEnabledRef.current) {
        scheduleTimer(() => {
          if (runId !== sessionRunIdRef.current) return;
          welcomeDoneRef.current = true;
          tryEnterActiveBreathing(runId);
        }, alreadySeated ? 650 : 420);
        return;
      }

      // Allow a brief ~620ms moment of ambient garden breeze before she speaks her welcome
      scheduleTimer(() => {
        if (runId !== sessionRunIdRef.current) return;
        if (statusRef.current !== 'approaching') return;

        if (isMutedRef.current || !voiceEnabledRef.current) {
          welcomeDoneRef.current = true;
          tryEnterActiveBreathing(runId);
          return;
        }

        breathingAudio.playVoice('welcome', {
          fadeInSec: 0.58,
          fadeOutPrevSec: 0.24,
          onComplete: () => {
            if (runId !== sessionRunIdRef.current) return;
            welcomeDoneRef.current = true;
            tryEnterActiveBreathing(runId);
          },
        });
      }, 620);
    },
    [clearSequenceTimers, scheduleTimer, tryEnterActiveBreathing, updateStatus]
  );

  /**
   * Plays the complete, unhurried closing moment ONCE per session (for both natural
   * completion and explicit Stop during breathing):
   * 1. Halts breathing cycle progression immediately & cancels all queued instructions
   * 2. Gently relaxes any temporary breath-hold expression back to normal
   * 3. Waits for any currently playing breathing voice to finish naturally (zero overlap!)
   * 4. Short natural pause (~650ms) with soft nature ambience underneath
   * 5. Girl shares once: "Ahh... that feels nice. I feel a little more relaxed now."
   * 6. Smoothly fades nature ambience out over ~3.5s into peaceful silence
   * 7. Gently displays handwritten "A little calmer, perhaps? 🌷"
   */
  const beginClosingSequence = useCallback(() => {
    if (closingTriggeredRef.current) return;
    closingTriggeredRef.current = true;

    clearSequenceTimers();
    const runId = sessionRunIdRef.current;

    const wasPaused = statusRef.current === 'paused';
    updateStatus('closing');
    setClosingStage('pausing');
    setSecondsLeft(0);

    // If user clicked Stop while paused, softly restore the garden ambience bed beneath her closing line
    if (wasPaused && !isMutedRef.current && ambienceEnabledRef.current) {
      breathingAudio.unlock();
      breathingAudio.startAmbience(1.1);
    }

    // Smoothly transition the girl's posture & cheeks from any active phase back to normal relaxed face
    if (phaseRef.current !== 'rest') {
      const startProgress = phaseRef.current === 'exhale' ? Math.max(0.2, lastCommittedPhaseProgressRef.current) : 0.15;
      phaseRef.current = 'exhale';
      setPhase('exhale');
      const startTs = performance.now();
      const relaxDurationMs = 880;

      const animateRelax = (now: number) => {
        if (runId !== sessionRunIdRef.current) return;
        const t = Math.min(1, (now - startTs) / relaxDurationMs);
        const eased = 1 - Math.pow(1 - t, 2);
        const nextP = startProgress + (1 - startProgress) * eased;
        if (Math.abs(nextP - lastCommittedPhaseProgressRef.current) >= 0.01 || t >= 1) {
          lastCommittedPhaseProgressRef.current = nextP;
          setPhaseProgress(nextP);
        }
        if (t < 1) {
          relaxRafRef.current = requestAnimationFrame(animateRelax);
        } else {
          relaxRafRef.current = 0;
          phaseRef.current = 'rest';
          lastCommittedPhaseProgressRef.current = 1;
          setPhase('rest');
          setPhaseProgress(1);
        }
      };
      relaxRafRef.current = requestAnimationFrame(animateRelax);
    } else {
      lastCommittedPhaseProgressRef.current = 1;
      lastCommittedCycleProgressRef.current = 1;
      setPhaseProgress(1);
      setCycleProgress(1);
    }

    const finalizeSilenceAndMessage = () => {
      if (runId !== sessionRunIdRef.current) return;
      setClosingStage('fading');

      const fadeDurationMs = breathingAudio.isAmbienceAudible() ? 3500 : 520;
      breathingAudio.stopAmbience(fadeDurationMs, true, () => {
        if (runId !== sessionRunIdRef.current) return;
        // Peaceful final beat of silence before revealing "A little calmer, perhaps? 🌷"
        scheduleTimer(() => {
          if (runId !== sessionRunIdRef.current) return;
          setClosingStage('message');
          updateStatus('completed');
        }, 320);
      });
    };

    // Wait cleanly for any currently playing breathing voice to finish naturally while
    // immediately cancelling any queued/in-flight breathing voice clips (zero overlap!)
    breathingAudio.waitForActiveVoiceAndCancelPending(() => {
      if (runId !== sessionRunIdRef.current) return;
      if (statusRef.current !== 'closing') return;

      // Brief natural resting breath before she speaks her closing reflection
      scheduleTimer(() => {
        if (runId !== sessionRunIdRef.current) return;
        if (statusRef.current !== 'closing') return;

        // If sound is muted or voice is off, skip closing dialogue and fade quietly into completion
        if (isMutedRef.current || !voiceEnabledRef.current) {
          finalizeSilenceAndMessage();
          return;
        }

        setClosingStage('speaking');
        lastSpokenKeyRef.current = 'completion';

        breathingAudio.playVoice('completion', {
          fadeInSec: 0.28,
          fadeOutPrevSec: 0.28,
          endFadeSec: 0.72,
          onComplete: () => {
            if (runId !== sessionRunIdRef.current) return;
            scheduleTimer(() => {
              if (runId !== sessionRunIdRef.current) return;
              finalizeSilenceAndMessage();
            }, 400);
          },
        });
      }, 650);
    });
  }, [clearSequenceTimers, scheduleTimer, updateStatus]);

  // Pause & resume audio cleanly on tab visibility change during approaching/closing
  useEffect(() => {
    if (status !== 'approaching' && status !== 'closing') return;

    const handleVisibility = () => {
      if (document.hidden) {
        breathingAudio.pauseSession();
      } else {
        breathingAudio.resumeSession();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [status]);

  // Single drift-free animation clock running strictly while status === 'active'
  useEffect(() => {
    if (status !== 'active') return;

    // Speaks current phase once upon entry; skipped automatically when resuming from pause
    speakPhaseOnce(cycleNumberRef.current, phaseRef.current);

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      if (document.hidden || statusRef.current !== 'active') {
        rafId = 0;
        return;
      }

      const dt = Math.min(0.06, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      const currentPhase = phaseRef.current;
      const duration = PHASE_DURATION_MAP[currentPhase];
      elapsedRef.current += dt;

      if (elapsedRef.current >= duration) {
        const overflow = elapsedRef.current - duration;

        if (currentPhase === 'rest') {
          const nextCompleted = completedCyclesRef.current + 1;
          completedCyclesRef.current = nextCompleted;
          setCompletedCycles(nextCompleted);

          if (nextCompleted >= SESSION_TARGET_CYCLES) {
            elapsedRef.current = 0;
            lastCommittedPhaseProgressRef.current = 1;
            lastCommittedCycleProgressRef.current = 1;
            setPhaseProgress(1);
            setCycleProgress(1);
            rafId = 0;
            beginClosingSequence();
            return;
          }

          cycleNumberRef.current += 1;
        }

        elapsedRef.current = overflow;
        const nextPhase = NEXT_PHASE_MAP[currentPhase];
        const nextDuration = PHASE_DURATION_MAP[nextPhase];

        phaseRef.current = nextPhase;
        setPhase(nextPhase);
        setSecondsLeft(nextDuration);
        speakPhaseOnce(cycleNumberRef.current, nextPhase);

        const p = Math.min(1, overflow / nextDuration);
        const cp = Math.min(1, (PHASE_START_OFFSET[nextPhase] + overflow) / TOTAL_CYCLE_SECONDS);
        lastCommittedPhaseProgressRef.current = p;
        lastCommittedCycleProgressRef.current = cp;
        setPhaseProgress(p);
        setCycleProgress(cp);
      } else {
        const p = Math.min(1, elapsedRef.current / duration);
        const remaining = Math.max(1, Math.ceil(duration - elapsedRef.current));
        const cp = Math.min(1, (PHASE_START_OFFSET[currentPhase] + elapsedRef.current) / TOTAL_CYCLE_SECONDS);

        setSecondsLeft((prev) => (prev !== remaining ? remaining : prev));

        // Pace progress React commits based on the active adaptive performance budget
        const phaseStep = progressStepRef.current;
        const cycleStep = Math.max(0.005, phaseStep * 0.65);
        if (Math.abs(p - lastCommittedPhaseProgressRef.current) >= phaseStep) {
          lastCommittedPhaseProgressRef.current = p;
          setPhaseProgress(p);
        }
        if (Math.abs(cp - lastCommittedCycleProgressRef.current) >= cycleStep) {
          lastCommittedCycleProgressRef.current = cp;
          setCycleProgress(cp);
        }
      }

      rafId = requestAnimationFrame(step);
    };

    const startClock = () => {
      if (rafId || document.hidden) return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(step);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        breathingAudio.pauseSession();
      } else {
        breathingAudio.resumeSession();
        startClock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    startClock();
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [status, speakPhaseOnce, beginClosingSequence]);

  const restart = useCallback(() => {
    // Cleanly reset all audio & completion states and replay the full opening sequence
    const alreadySeated =
      statusRef.current === 'active' ||
      statusRef.current === 'paused' ||
      statusRef.current === 'closing' ||
      statusRef.current === 'completed';
    runOpeningSequence(alreadySeated);
  }, [runOpeningSequence]);

  const start = useCallback(() => {
    if (
      statusRef.current === 'active' ||
      statusRef.current === 'approaching' ||
      statusRef.current === 'closing'
    ) {
      return;
    }

    if (statusRef.current === 'paused') {
      breathingAudio.resumeSession();
      updateStatus('active');
      return;
    }

    if (statusRef.current === 'completed') {
      restart();
      return;
    }

    // Fresh start from idle: girl walks to the tree while nature ambience & opening voice fade in
    runOpeningSequence(false);
  }, [restart, runOpeningSequence, updateStatus]);

  const markArrived = useCallback(() => {
    if (statusRef.current !== 'approaching') return;
    girlArrivedRef.current = true;
    tryEnterActiveBreathing(sessionRunIdRef.current);
  }, [tryEnterActiveBreathing]);

  const pause = useCallback(() => {
    if (statusRef.current !== 'active') return;
    breathingAudio.pauseSession();
    updateStatus('paused');
  }, [updateStatus]);

  const resume = useCallback(() => {
    if (statusRef.current !== 'paused') return;
    breathingAudio.resumeSession();
    updateStatus('active');
  }, [updateStatus]);

  const stop = useCallback(() => {
    const currentStatus = statusRef.current;

    // Never interrupt an already playing closing sequence
    if (currentStatus === 'closing') {
      return;
    }

    // Clicking Stop at ANY point during active or paused breathing initiates the
    // graceful closing sequence (never abruptly cuts audio mid-session!)
    if (currentStatus === 'active' || currentStatus === 'paused') {
      beginClosingSequence();
      return;
    }

    // If cancelled during opening walk ('approaching') or clicking 'Done' after 'completed':
    // smoothly fade out any lingering audio and return quietly to meadow exploration ('idle')
    sessionRunIdRef.current += 1;
    clearSequenceTimers();
    closingTriggeredRef.current = false;
    girlArrivedRef.current = false;
    welcomeDoneRef.current = false;
    breathingAudio.stopAll(1200, 0.35);

    phaseRef.current = 'inhale';
    elapsedRef.current = 0;
    cycleNumberRef.current = 1;
    completedCyclesRef.current = 0;
    lastSpokenKeyRef.current = '';
    lastCommittedPhaseProgressRef.current = 0;
    lastCommittedCycleProgressRef.current = 0;

    setClosingStage('none');
    updateStatus('idle');
    setPhase('inhale');
    setPhaseProgress(0);
    setCycleProgress(0);
    setSecondsLeft(INHALE_SECONDS);
    setCompletedCycles(0);
  }, [beginClosingSequence, clearSequenceTimers, updateStatus]);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);

    if (!nextMuted) {
      breathingAudio.unlock();
    }
    breathingAudio.setMasterMuted(nextMuted);

    if (nextMuted) {
      const runId = sessionRunIdRef.current;

      // If muted during opening, proceed cleanly into silent breathing without hanging
      if (statusRef.current === 'approaching') {
        welcomeDoneRef.current = true;
        tryEnterActiveBreathing(runId);
      }

      // If muted during closing, do NOT play farewell dialogue; fade silently to completion
      if (statusRef.current === 'closing') {
        clearSequenceTimers();
        breathingAudio.stopAll(500, 0.32);
        scheduleTimer(() => {
          if (runId !== sessionRunIdRef.current) return;
          setClosingStage('message');
          updateStatus('completed');
        }, 550);
      }
    }
  }, [clearSequenceTimers, scheduleTimer, tryEnterActiveBreathing, updateStatus]);

  const toggleVoice = useCallback(() => {
    const nextEnabled = !voiceEnabledRef.current;
    voiceEnabledRef.current = nextEnabled;
    setVoiceEnabled(nextEnabled);

    if (nextEnabled) {
      breathingAudio.unlock();
    }
    breathingAudio.setVoiceEnabled(nextEnabled);

    if (!nextEnabled) {
      const runId = sessionRunIdRef.current;
      if (statusRef.current === 'approaching') {
        welcomeDoneRef.current = true;
        tryEnterActiveBreathing(runId);
      } else if (statusRef.current === 'closing') {
        clearSequenceTimers();
        setClosingStage('fading');
        const fadeMs = breathingAudio.isAmbienceAudible() ? 2800 : 480;
        breathingAudio.stopAmbience(fadeMs, true, () => {
          if (runId !== sessionRunIdRef.current) return;
          scheduleTimer(() => {
            if (runId !== sessionRunIdRef.current) return;
            setClosingStage('message');
            updateStatus('completed');
          }, 300);
        });
      }
    }
  }, [clearSequenceTimers, scheduleTimer, tryEnterActiveBreathing, updateStatus]);

  const toggleAmbience = useCallback(() => {
    const nextEnabled = !ambienceEnabledRef.current;
    ambienceEnabledRef.current = nextEnabled;
    setAmbienceEnabled(nextEnabled);

    if (nextEnabled) {
      breathingAudio.unlock();
    }
    breathingAudio.setAmbienceEnabled(nextEnabled);
  }, []);

  const setVolume = useCallback((nextVolume: number) => {
    const clamped = Math.max(0, Math.min(1, nextVolume));
    setVolumeState(clamped);
    breathingAudio.unlock();
    breathingAudio.setVolume(clamped);
    if (clamped > 0 && isMutedRef.current) {
      isMutedRef.current = false;
      setIsMuted(false);
      breathingAudio.setMasterMuted(false);
    }
  }, []);

  return {
    status,
    phase,
    closingStage,
    showCompletionMessage: status === 'completed' && closingStage === 'message',
    phaseProgress,
    cycleProgress,
    secondsLeft,
    completedCycles,
    targetCycles: SESSION_TARGET_CYCLES,
    isMuted,
    voiceEnabled,
    ambienceEnabled,
    volume,
    start,
    markArrived,
    pause,
    resume,
    restart,
    stop,
    toggleMute,
    toggleVoice,
    toggleAmbience,
    setVolume,
  };
}
