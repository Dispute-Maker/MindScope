import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';

type ScrollActivityListener = (isScrolling: boolean) => void;

export interface MobileAnimationManager {
  /** Ref tracking whether the user is actively scrolling on a mobile viewport (zero React re-renders). */
  isMobileScrollingRef: React.MutableRefObject<boolean>;
  /** Subscribe to mobile scroll start/stop transitions to pause/resume rAF loops cleanly. */
  subscribeMobileScrolling: (listener: ScrollActivityListener) => () => void;
}

interface UseMobileAnimationManagerOptions {
  isMobile: boolean;
  reducedMotion: boolean;
  /** Root container ref on which the `.mobile-scrolling` CSS pause class is toggled directly. */
  rootRef: React.RefObject<HTMLElement | null>;
  /** Delay after the last scroll event before decorative animations smoothly resume (ms). */
  resumeDelayMs?: number;
}

/**
 * Lightweight, zero-re-render mobile animation coordinator.
 *
 * On mobile viewports (`max-width: 767px`), toggles `.mobile-scrolling` directly on the root
 * DOM element during active touch scrolling and notifies imperative physics subscribers so
 * nonessential decorative animations (clouds, meadow wind, petals, butterflies) pause while
 * native touch scrolling runs and resume smoothly right after scrolling settles.
 *
 * Completely inert on desktop viewports and under `prefers-reduced-motion`.
 */
export function useMobileAnimationManager({
  isMobile,
  reducedMotion,
  rootRef,
  resumeDelayMs = 150,
}: UseMobileAnimationManagerOptions): MobileAnimationManager {
  const isMobileScrollingRef = useRef(false);
  const listenersRef = useRef<Set<ScrollActivityListener>>(new Set());

  const subscribeMobileScrolling = useCallback((listener: ScrollActivityListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  useEffect(() => {
    const rootEl = rootRef.current;

    const setScrollingState = (next: boolean) => {
      if (isMobileScrollingRef.current === next) return;
      isMobileScrollingRef.current = next;
      const el = rootRef.current;
      if (el) {
        if (next) {
          el.classList.add('mobile-scrolling');
        } else {
          el.classList.remove('mobile-scrolling');
        }
      }
      listenersRef.current.forEach((listener) => listener(next));
    };

    if (!isMobile || reducedMotion) {
      setScrollingState(false);
      rootEl?.classList.remove('mobile-scrolling');
      return;
    }

    let resumeTimer: number | null = null;

    const clearResumeTimer = () => {
      if (resumeTimer !== null) {
        window.clearTimeout(resumeTimer);
        resumeTimer = null;
      }
    };

    const scheduleResume = () => {
      clearResumeTimer();
      resumeTimer = window.setTimeout(() => {
        resumeTimer = null;
        setScrollingState(false);
      }, resumeDelayMs);
    };

    const onScrollActivity = () => {
      if (document.hidden) return;
      setScrollingState(true);
      scheduleResume();
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        clearResumeTimer();
        setScrollingState(false);
      }
    };

    window.addEventListener('scroll', onScrollActivity, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearResumeTimer();
      window.removeEventListener('scroll', onScrollActivity);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      setScrollingState(false);
      rootRef.current?.classList.remove('mobile-scrolling');
    };
  }, [isMobile, reducedMotion, rootRef, resumeDelayMs]);

  return {
    isMobileScrollingRef,
    subscribeMobileScrolling,
  };
}
