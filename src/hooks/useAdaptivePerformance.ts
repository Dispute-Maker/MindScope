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
  enableParallax: boolean;
  enableCharacterChase: boolean;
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
  // Dedicated mobile performance profile: prioritize native scroll smoothness,
  // stable static background framing, and low GPU/CPU load across all smartphones
  // (including multi-core devices) without affecting desktop profiles.
  if (isMobile) {
    const isLowMobile = profile === 'low';
    return {
      profile,
      butterflyCount: isLowMobile ? 1 : 2,
      butterflyFrameMs: isLowMobile ? 50 : 42,
      characterFrameMs: 0,
      characterStrideStep: 0.35,
      characterScrollingStrideStep: 0.45,
      characterHeadTiltStep: 1.5,
      characterJumpStep: 0.1,
      breathingProgressStep: isLowMobile ? 0.032 : 0.022,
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
      enableParallax: false,
      enableCharacterChase: false,
    };
  }

  // DESKTOP PROFILES (preserved unchanged)
  if (profile === 'low') {
    return {
      profile,
      butterflyCount: 3,
      butterflyFrameMs: 33,
      characterFrameMs: 30,
      characterStrideStep: 0.16,
      characterScrollingStrideStep: 0.24,
      characterHeadTiltStep: 0.8,
      characterJumpStep: 0.04,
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
      enableParallax: true,
      enableCharacterChase: true,
    };
  }

  if (profile === 'balanced') {
    return {
      profile,
      butterflyCount: 4,
      butterflyFrameMs: 22,
      characterFrameMs: 20,
      characterStrideStep: 0.1,
      characterScrollingStrideStep: 0.18,
      characterHeadTiltStep: 0.45,
      characterJumpStep: 0.015,
      breathingProgressStep: 0.015,
      animateSecondaryDetails: false,
      animateTreeSway: true,
      animateMeadowWaves: true,
      animateAmbientSunlight: false,
      animateSkyClouds: true,
      animateSkyBirds: true,
      showAmbientPetals: true,
      compactLandscape: false,
      pauseDecorationsOnScroll: true,
      useDirectScroll: false,
      enableParallax: true,
      enableCharacterChase: true,
    };
  }

  // HIGH PERFORMANCE DESKTOP
  return {
    profile,
    butterflyCount: 5,
    butterflyFrameMs: 0,
    characterFrameMs: 0,
    characterStrideStep: 0.06,
    characterScrollingStrideStep: 0.06,
    characterHeadTiltStep: 0.25,
    characterJumpStep: 0.002,
    breathingProgressStep: 0.008,
    animateSecondaryDetails: true,
    animateTreeSway: true,
    animateMeadowWaves: true,
    animateAmbientSunlight: true,
    animateSkyClouds: true,
    animateSkyBirds: true,
    showAmbientPetals: true,
    compactLandscape: false,
    pauseDecorationsOnScroll: false,
    useDirectScroll: false,
    enableParallax: true,
    enableCharacterChase: true,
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
