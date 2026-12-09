import { useEffect, useMemo, useRef, useState } from 'react';

export type PerformanceProfile = 'high' | 'balanced' | 'low';

export interface PerformanceBudget {
  profile: PerformanceProfile;
  butterflyCount: number;
  butterflyFrameMs: number;
  characterFrameMs: number;
  characterStrideStep: number;
  characterScrollingStrideStep: number;
  characterHeadTiltStep: number;
  characterJumpStep: number;
  breathingProgressStep: number;
  animateSecondaryDetails: boolean;
  animateTreeSway: boolean;
  animateMeadowWaves: boolean;
  animateAmbientSunlight: boolean;
  animateSkyClouds: boolean;
  animateSkyBirds: boolean;
  showAmbientPetals: boolean;
  compactLandscape: boolean;
  pauseDecorationsOnScroll: boolean;
  useDirectScroll: boolean;
}

interface NavigatorConnectionLike {
  saveData?: boolean;
  effectiveType?: string;
}

interface NavigatorWithDeviceHints extends Navigator {
  deviceMemory?: number;
  connection?: NavigatorConnectionLike;
}

/**
 * Feature-detected initial performance classification.
 * Never assumes non-standard APIs exist and never relies solely on screen width or UA strings.
 */
export function detectInitialPerformanceProfile(): PerformanceProfile {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'balanced';
  }

  const nav = navigator as NavigatorWithDeviceHints;
  const cores =
    typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0
      ? nav.hardwareConcurrency
      : undefined;
  const memoryGb =
    typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 ? nav.deviceMemory : undefined;
  const saveData = Boolean(nav.connection?.saveData);
  const effectiveType = nav.connection?.effectiveType;

  if (saveData || effectiveType === '2g' || effectiveType === 'slow-2g') {
    return 'low';
  }

  // Constrained devices: <= 2GB RAM, <= 2 logical cores, or 4GB RAM paired with <= 4 cores
  // (covers older 4GB integrated-graphics laptops and older budget smartphones)
  if (
    (memoryGb !== undefined && memoryGb <= 2) ||
    (cores !== undefined && cores <= 2) ||
    (memoryGb !== undefined && memoryGb <= 4 && (cores === undefined || cores <= 4))
  ) {
    return 'low';
  }

  // Ordinary mid-range hardware
  if (
    (memoryGb !== undefined && memoryGb <= 4) ||
    (cores !== undefined && cores <= 4) ||
    effectiveType === '3g'
  ) {
    return 'balanced';
  }

  // If browser hides both deviceMemory and hardwareConcurrency, start conservatively in balanced
  if (memoryGb === undefined && cores === undefined) {
    return 'balanced';
  }

  return 'high';
}

/**
 * Computes conservative animation & rendering budgets for the active performance profile.
 * Preserves the full MindScope visual identity, layout, illustrations, and interactions across all tiers.
 */
export function getPerformanceBudget(
  profile: PerformanceProfile,
  isMobile: boolean
): PerformanceBudget {
  if (profile === 'low') {
    return {
      profile,
      butterflyCount: isMobile ? 2 : 3,
      butterflyFrameMs: isMobile ? 38 : 33,
      characterFrameMs: isMobile ? 36 : 30,
      characterStrideStep: isMobile ? 0.3 : 0.16,
      characterScrollingStrideStep: isMobile ? 0.38 : 0.24,
      characterHeadTiltStep: isMobile ? 1.4 : 0.8,
      characterJumpStep: isMobile ? 0.08 : 0.04,
      breathingProgressStep: 0.026,
      animateSecondaryDetails: false,
      animateTreeSway: false,
      animateMeadowWaves: false,
      animateAmbientSunlight: false,
      animateSkyClouds: false,
      animateSkyBirds: false,
      showAmbientPetals: false,
      compactLandscape: true,
      pauseDecorationsOnScroll: true,
      useDirectScroll: true,
    };
  }

  if (profile === 'balanced') {
    return {
      profile,
      butterflyCount: isMobile ? 3 : 4,
      butterflyFrameMs: isMobile ? 32 : 22,
      characterFrameMs: isMobile ? 30 : 20,
      characterStrideStep: isMobile ? 0.24 : 0.1,
      characterScrollingStrideStep: isMobile ? 0.34 : 0.18,
      characterHeadTiltStep: isMobile ? 1.1 : 0.45,
      characterJumpStep: isMobile ? 0.06 : 0.015,
      breathingProgressStep: 0.015,
      animateSecondaryDetails: false,
      animateTreeSway: true,
      animateMeadowWaves: true,
      animateAmbientSunlight: false,
      animateSkyClouds: true,
      animateSkyBirds: true,
      showAmbientPetals: true,
      compactLandscape: isMobile,
      pauseDecorationsOnScroll: true,
      useDirectScroll: isMobile,
    };
  }

  // HIGH PERFORMANCE
  return {
    profile,
    butterflyCount: isMobile ? 3 : 5,
    butterflyFrameMs: isMobile ? 26 : 0,
    characterFrameMs: isMobile ? 24 : 0,
    characterStrideStep: isMobile ? 0.2 : 0.06,
    characterScrollingStrideStep: isMobile ? 0.3 : 0.06,
    characterHeadTiltStep: isMobile ? 0.9 : 0.25,
    characterJumpStep: isMobile ? 0.05 : 0.002,
    breathingProgressStep: 0.008,
    animateSecondaryDetails: !isMobile,
    animateTreeSway: true,
    animateMeadowWaves: true,
    animateAmbientSunlight: !isMobile,
    animateSkyClouds: true,
    animateSkyBirds: true,
    showAmbientPetals: true,
    compactLandscape: isMobile,
    pauseDecorationsOnScroll: isMobile,
    useDirectScroll: isMobile,
  };
}

/**
 * Adaptive performance profile hook with hardware feature-detection and bounded,
 * hysteresis-guarded runtime frame-time sampling.
 *
 * - Runs at most two short passive sampling windows (early load & settled interaction),
 *   then terminates completely so monitoring itself adds zero ongoing overhead.
 * - Downgrades at most one tier per window (`high -> balanced -> low`) when sustained
 *   slow frames are measured; never oscillates back and forth mid-session.
 */
export function useAdaptivePerformance(
  isMobile: boolean,
  reducedMotion: boolean
): {
  profile: PerformanceProfile;
  budget: PerformanceBudget;
} {
  const [profile, setProfile] = useState<PerformanceProfile>(() =>
    detectInitialPerformanceProfile()
  );
  const profileRef = useRef<PerformanceProfile>(profile);
  profileRef.current = profile;

  useEffect(() => {
    if (reducedMotion || profileRef.current === 'low' || typeof window === 'undefined') {
      return;
    }

    let cancelled = false;
    let rafId = 0;
    const timers: number[] = [];

    const runSampleWindow = (onDone?: () => void) => {
      if (cancelled || profileRef.current === 'low') return;

      const TARGET_SAMPLES = 45;
      let samples = 0;
      let totalMs = 0;
      let slowFrames = 0;
      let lastTs = 0;

      const measure = (now: number) => {
        if (cancelled) {
          rafId = 0;
          return;
        }
        if (document.hidden) {
          lastTs = 0;
          rafId = 0;
          return;
        }

        if (lastTs > 0) {
          const delta = now - lastTs;
          // Ignore extreme tab-pause spikes (> 250ms) and abnormal sub-1ms duplicates
          if (delta >= 4 && delta <= 250) {
            samples += 1;
            totalMs += delta;
            if (delta > 40) {
              slowFrames += 1;
            }
          }
        }
        lastTs = now;

        if (samples < TARGET_SAMPLES) {
          rafId = requestAnimationFrame(measure);
          return;
        }

        rafId = 0;
        const avgMs = totalMs / samples;
        const slowRatio = slowFrames / samples;

        // Hysteresis threshold: only downgrade under sustained degraded frame pacing (< ~29fps or >35% >40ms frames)
        if (avgMs > 34 || slowRatio > 0.35) {
          setProfile((prev) => {
            if (prev === 'high') return 'balanced';
            if (prev === 'balanced') return 'low';
            return prev;
          });
        }

        onDone?.();
      };

      rafId = requestAnimationFrame(measure);
    };

    // Window 1: sample after initial paint settles (1.5s)
    const t1 = window.setTimeout(() => {
      runSampleWindow(() => {
        // Window 2: secondary check after 14s cooldown if still above 'low'
        if (cancelled || profileRef.current === 'low') return;
        const t2 = window.setTimeout(() => {
          runSampleWindow();
        }, 14000);
        timers.push(t2);
      });
    }, 1500);
    timers.push(t1);

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  const budget = useMemo(() => getPerformanceBudget(profile, isMobile), [profile, isMobile]);

  return { profile, budget };
}
