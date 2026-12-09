import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import type { PerformanceProfile } from './useAdaptivePerformance';

export interface AnimationLifecycleSnapshot {
  /** True while the user is actively scrolling (when scroll-pausing is enabled for the active device/profile). */
  isScrolling: boolean;
  /** True while the Hero storybook scene intersects the viewport. */
  isHeroVisible: boolean;
  /** True while the browser tab is hidden. */
  isPageHidden: boolean;
  /** True when prefers-reduced-motion is enabled. */
  reducedMotion: boolean;
  /** True when a full-screen mobile chat modal obscures the storybook stage. */
  isChatOverlayActive: boolean;
  /** True while guided slow breathing is active, approaching, paused, closing, or completed. */
  isBreathingActive: boolean;
  /** Active adaptive performance profile. */
  performanceProfile: PerformanceProfile;
  /** Derived permission: whether the Hero butterfly physics loop should currently run. */
  canRunButterflies: boolean;
  /** Derived permission: whether character physics is permitted to run (when not auto-slept). */
  canRunCharacterPhysics: boolean;
  /** Derived flag: whether decorative animations pause during active scrolling. */
  pauseDecorationsOnScroll: boolean;
}

export type AnimationLifecycleListener = (snapshot: AnimationLifecycleSnapshot) => void;

export interface AnimationLifecycleController {
  /** Authoritative lifecycle state ref (read inside rAF loops with zero React re-renders). */
  lifecycleRef: React.MutableRefObject<AnimationLifecycleSnapshot>;
  /** Subscribe to lifecycle state transitions (scroll start/stop, hero visibility, tab visibility, overlay, profile). */
  subscribeLifecycle: (listener: AnimationLifecycleListener) => () => void;
}

interface UseAnimationLifecycleOptions {
  isMobile: boolean;
  reducedMotion: boolean;
  isPageHidden: boolean;
  isHeroVisible: boolean;
  isChatOpen: boolean;
  isBreathingActive: boolean;
  performanceProfile: PerformanceProfile;
  pauseDecorationsOnScroll: boolean;
  /** Root container ref on which `.is-scrolling` and `.perf-*` CSS classes are toggled directly. */
  rootRef: React.RefObject<HTMLElement | null>;
  /** Delay after the last scroll event before decorative animations smoothly resume (ms). */
  resumeDelayMs?: number;
}

function buildSnapshot(
  isScrolling: boolean,
  isHeroVisible: boolean,
  isPageHidden: boolean,
  reducedMotion: boolean,
  isChatOverlayActive: boolean,
  isBreathingActive: boolean,
  performanceProfile: PerformanceProfile,
  pauseDecorationsOnScroll: boolean
): AnimationLifecycleSnapshot {
  const scrollPausesDecorations = isScrolling && pauseDecorationsOnScroll;
  const canRunCharacterPhysics = !reducedMotion && !isPageHidden && !isChatOverlayActive;
  const canRunButterflies =
    canRunCharacterPhysics && isHeroVisible && !scrollPausesDecorations;

  return {
    isScrolling,
    isHeroVisible,
    isPageHidden,
    reducedMotion,
    isChatOverlayActive,
    isBreathingActive,
    performanceProfile,
    canRunButterflies,
    canRunCharacterPhysics,
    pauseDecorationsOnScroll,
  };
}

function snapshotsEqual(a: AnimationLifecycleSnapshot, b: AnimationLifecycleSnapshot): boolean {
  return (
    a.isScrolling === b.isScrolling &&
    a.isHeroVisible === b.isHeroVisible &&
    a.isPageHidden === b.isPageHidden &&
    a.reducedMotion === b.reducedMotion &&
    a.isChatOverlayActive === b.isChatOverlayActive &&
    a.isBreathingActive === b.isBreathingActive &&
    a.performanceProfile === b.performanceProfile &&
    a.canRunButterflies === b.canRunButterflies &&
    a.canRunCharacterPhysics === b.canRunCharacterPhysics &&
    a.pauseDecorationsOnScroll === b.pauseDecorationsOnScroll
  );
}

/**
 * Single authoritative animation lifecycle coordinator.
 *
 * Unifies active scrolling, scene visibility, tab visibility, reduced-motion,
 * mobile chat overlays, breathing activity, and adaptive performance profile
 * into one deterministic state model with zero React re-renders during scroll.
 */
export function useAnimationLifecycle({
  isMobile,
  reducedMotion,
  isPageHidden,
  isHeroVisible,
  isChatOpen,
  isBreathingActive,
  performanceProfile,
  pauseDecorationsOnScroll,
  rootRef,
  resumeDelayMs = 150,
}: UseAnimationLifecycleOptions): AnimationLifecycleController {
  const isChatOverlayActive = isMobile && isChatOpen;

  const lifecycleRef = useRef<AnimationLifecycleSnapshot>(
    buildSnapshot(
      false,
      isHeroVisible,
      isPageHidden,
      reducedMotion,
      isChatOverlayActive,
      isBreathingActive,
      performanceProfile,
      pauseDecorationsOnScroll
    )
  );
  const listenersRef = useRef<Set<AnimationLifecycleListener>>(new Set());

  const commitSnapshot = useCallback(
    (next: AnimationLifecycleSnapshot) => {
      if (snapshotsEqual(lifecycleRef.current, next)) return;
      lifecycleRef.current = next;

      const rootEl = rootRef.current;
      if (rootEl) {
        const shouldPauseCssOnScroll = next.isScrolling && next.pauseDecorationsOnScroll;
        rootEl.classList.toggle('is-scrolling', shouldPauseCssOnScroll);
        rootEl.classList.toggle('mobile-scrolling', shouldPauseCssOnScroll && isMobile);
      }

      listenersRef.current.forEach((listener) => listener(next));
    },
    [rootRef, isMobile]
  );

  const subscribeLifecycle = useCallback((listener: AnimationLifecycleListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  // Sync discrete React-level inputs (visibility, overlay, breathing, reduced motion, performance profile)
  useEffect(() => {
    const cur = lifecycleRef.current;
    const nextIsScrolling =
      reducedMotion || isPageHidden || !pauseDecorationsOnScroll ? false : cur.isScrolling;
    const next = buildSnapshot(
      nextIsScrolling,
      isHeroVisible,
      isPageHidden,
      reducedMotion,
      isChatOverlayActive,
      isBreathingActive,
      performanceProfile,
      pauseDecorationsOnScroll
    );
    commitSnapshot(next);

    const rootEl = rootRef.current;
    if (rootEl) {
      rootEl.classList.toggle('perf-high', performanceProfile === 'high');
      rootEl.classList.toggle('perf-balanced', performanceProfile === 'balanced');
      rootEl.classList.toggle('perf-low', performanceProfile === 'low');
    }
  }, [
    isHeroVisible,
    isPageHidden,
    reducedMotion,
    isChatOverlayActive,
    isBreathingActive,
    performanceProfile,
    pauseDecorationsOnScroll,
    commitSnapshot,
    rootRef,
  ]);

  // Passive scroll activity listener — active on mobile and on balanced/low laptops/desktops
  useEffect(() => {
    if (reducedMotion || !pauseDecorationsOnScroll) {
      const rootEl = rootRef.current;
      rootEl?.classList.remove('is-scrolling', 'mobile-scrolling');
      return;
    }

    let resumeTimer: number | null = null;

    const clearResumeTimer = () => {
      if (resumeTimer !== null) {
        window.clearTimeout(resumeTimer);
        resumeTimer = null;
      }
    };

    const setScrolling = (scrolling: boolean) => {
      const cur = lifecycleRef.current;
      if (cur.isScrolling === scrolling) return;
      commitSnapshot(
        buildSnapshot(
          scrolling,
          cur.isHeroVisible,
          cur.isPageHidden,
          cur.reducedMotion,
          cur.isChatOverlayActive,
          cur.isBreathingActive,
          cur.performanceProfile,
          cur.pauseDecorationsOnScroll
        )
      );
    };

    const scheduleResume = () => {
      clearResumeTimer();
      resumeTimer = window.setTimeout(() => {
        resumeTimer = null;
        setScrolling(false);
      }, resumeDelayMs);
    };

    const onScrollActivity = () => {
      if (document.hidden) return;
      setScrolling(true);
      scheduleResume();
    };

    window.addEventListener('scroll', onScrollActivity, { passive: true });

    return () => {
      clearResumeTimer();
      window.removeEventListener('scroll', onScrollActivity);
      setScrolling(false);
      rootRef.current?.classList.remove('is-scrolling', 'mobile-scrolling');
    };
  }, [reducedMotion, pauseDecorationsOnScroll, resumeDelayMs, commitSnapshot, rootRef]);

  return {
    lifecycleRef,
    subscribeLifecycle,
  };
}

// Preserve named alias for clean backwards readability
export const useMobileAnimationManager = useAnimationLifecycle;
