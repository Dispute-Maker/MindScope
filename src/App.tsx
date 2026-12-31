import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  ChevronDown,
  MessageCircle,
  Pause,
  Play,
  Square,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import {
  StorybookWorldStage,
  type ScrollThoughtZone,
} from './components/storybook/StorybookWorldStage';
import { StorybookSprigDivider } from './components/storybook/NatureElements';
import {
  InteractiveButterflies,
  type LeadButterflyState,
} from './components/storybook/InteractiveButterflies';
import { SketchDivider, SketchFrame } from './components/ui/ScribbleChrome';
import { useSlowBreathing } from './hooks/useSlowBreathing';
import { useCompanionChat } from './hooks/useCompanionChat';
import { useAnimationLifecycle } from './hooks/useMobileAnimationManager';
import { useAdaptivePerformance } from './hooks/useAdaptivePerformance';
import { authNoticeMessage, redirectToSignIn, RequireAuth, signInUrl, useAuth } from './auth/AuthContext';
import { AuthPage } from './components/auth/AuthPage';
import { AccountPage } from './components/account/AccountPage';

const WellnessAssessment = React.lazy(() =>
  import('./components/assessment/WellnessAssessment').then((m) => ({
    default: m.WellnessAssessment,
  }))
);

const HeroBreathingPanel = React.lazy(() =>
  import('./components/breathing/HeroBreathingPanel').then((m) => ({
    default: m.HeroBreathingPanel,
  }))
);

const CompanionChatWindow = React.lazy(() =>
  import('./components/chat/CompanionChatWindow').then((m) => ({
    default: m.CompanionChatWindow,
  }))
);

function computeScrollZone(p: number): ScrollThoughtZone {
  if (p < 0.1) return 'top';
  if (p < 0.25) return 'mid';
  if (p <= 0.62) return 'tree';
  if (p <= 0.72) return 'settled';
  return 'bottom';
}

function MindScopeHome() {
  const { user, status: authStatus, signOut } = useAuth();
  const [accountNotice, setAccountNotice] = useState<string | null>(() =>
    authNoticeMessage(new URLSearchParams(window.location.search).get('authNotice'))
  );
  const [reducedMotion, setReducedMotion] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  // Start at 1 so the painted landscape is immediately visible with zero blank flash
  const [introPhase, setIntroPhase] = useState(1); // 1 (landscape) -> 2 (characters) -> 3 (hero copy & buttons)
  const [isHeaderScrolled, setIsHeaderScrolled] = useState(false);
  const [isScrollCueVisible, setIsScrollCueVisible] = useState(true);
  const [scrollZone, setScrollZone] = useState<ScrollThoughtZone>('top');
  const [isHeroVisible, setIsHeroVisible] = useState(true);
  const [isEndAreaVisible, setIsEndAreaVisible] = useState(false);
  const [hasMountedChat, setHasMountedChat] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const heroSectionRef = useRef<HTMLElement | null>(null);
  const assessmentSectionRef = useRef<HTMLElement | null>(null);
  const endAreaRef = useRef<HTMLDivElement | null>(null);

  // Adaptive performance profile (hardware feature-detection + bounded frame-time sampling)
  const { profile: performanceProfile, budget: performanceBudget } = useAdaptivePerformance(
    isMobile,
    reducedMotion
  );

  // Single authoritative slow-breathing state at root — continues smoothly across scrolling
  const slowBreathing = useSlowBreathing(performanceBudget.breathingProgressStep);
  // Single authoritative MindScope Companion chat instance shared by both girl & navbar
  const companionChat = useCompanionChat();

  useEffect(() => {
    if (authStatus === 'ready' && !user && window.location.hash === '#scene-assessment') {
      redirectToSignIn();
    }
  }, [authStatus, user]);

  const isBreathingOpen = slowBreathing.status !== 'idle';

  // Single authoritative animation lifecycle coordinator (scroll, visibility, overlays, adaptive profile)
  const { lifecycleRef, subscribeLifecycle } = useAnimationLifecycle({
    isMobile,
    reducedMotion,
    isPageHidden: pageHidden,
    isHeroVisible,
    isChatOpen: companionChat.isOpen,
    isBreathingActive: isBreathingOpen,
    performanceProfile,
    pauseDecorationsOnScroll: performanceBudget.pauseDecorationsOnScroll,
    rootRef,
  });

  const targetScrollRef = useRef(0);
  const currentScrollRef = useRef(0);
  const scrollSubscriberRef = useRef<((p: number) => void) | null>(null);
  const leadButterflyRef = useRef<LeadButterflyState>({
    x: 62,
    y: 45,
    vx: 0,
    cursorActive: false,
  });

  // Track reduced motion, mobile breakpoint, and tab visibility
  useEffect(() => {
    const mqMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () =>
      setReducedMotion((prev) => (prev === mqMotion.matches ? prev : mqMotion.matches));
    syncMotion();
    mqMotion.addEventListener('change', syncMotion);

    const mqMobile = window.matchMedia('(max-width: 767px)');
    const syncMobile = () =>
      setIsMobile((prev) => (prev === mqMobile.matches ? prev : mqMobile.matches));
    syncMobile();
    mqMobile.addEventListener('change', syncMobile);

    const syncVisibility = () =>
      setPageHidden((prev) => (prev === document.hidden ? prev : document.hidden));
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);

    return () => {
      mqMotion.removeEventListener('change', syncMotion);
      mqMobile.removeEventListener('change', syncMobile);
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, []);

  // Graceful, snappy opening choreography (no multi-second delay blocking hero greeting)
  useEffect(() => {
    if (reducedMotion) {
      setIntroPhase(3);
      return;
    }

    const revealEarlyOnInteract = () => {
      if (window.scrollY > 24) {
        setIntroPhase(3);
        window.removeEventListener('scroll', revealEarlyOnInteract);
      }
    };

    const mobileFast = window.innerWidth < 768;
    const t2 = window.setTimeout(
      () => setIntroPhase((p) => Math.max(p, 2)),
      mobileFast ? 140 : 260
    );
    const t3 = window.setTimeout(() => {
      setIntroPhase((p) => Math.max(p, 3));
      window.removeEventListener('scroll', revealEarlyOnInteract);
    }, mobileFast ? 320 : 580);

    window.addEventListener('scroll', revealEarlyOnInteract, { passive: true });
    return () => {
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.removeEventListener('scroll', revealEarlyOnInteract);
    };
  }, [reducedMotion]);

  // Section-relative demand-driven scroll progress with ZERO 60Hz React re-renders:
  // - Measures transition distance from #scene-assessment's offsetTop (Hero -> Assessment span),
  //   decoupling storybook progress from Assessment height changes (lazy-load, step switches, report).
  // - Updates cached transition distance only on viewport resize or Hero ResizeObserver (never on body height).
  // - Uses direct single-rAF native scroll on mobile / low profile / reduced motion, and preserves
  //   smooth exponential interpolation on high/balanced desktop.
  const useDirectScroll = performanceBudget.useDirectScroll || reducedMotion;
  useEffect(() => {
    let rafId = 0;
    let lastHeaderScrolled: boolean | null = null;
    let lastCueVisible: boolean | null = null;
    let lastZone: ScrollThoughtZone | null = null;
    let cachedTransitionDistance = Math.max(1, window.innerHeight);

    const refreshTransitionDistance = () => {
      const assessmentTop = assessmentSectionRef.current?.offsetTop ?? 0;
      const heroHeight = heroSectionRef.current?.offsetHeight ?? 0;
      const rawTransition =
        assessmentTop > 0 ? assessmentTop : heroHeight > 0 ? heroHeight : window.innerHeight;
      const maxDocScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      cachedTransitionDistance =
        maxDocScroll > 0 ? Math.max(1, Math.min(rawTransition, maxDocScroll)) : Math.max(1, rawTransition);
    };

    const syncCoarseScrollState = (p: number) => {
      const nextHeaderScrolled = p > 0.03;
      if (nextHeaderScrolled !== lastHeaderScrolled) {
        lastHeaderScrolled = nextHeaderScrolled;
        setIsHeaderScrolled(nextHeaderScrolled);
      }

      const nextCueVisible = p < 0.08;
      if (nextCueVisible !== lastCueVisible) {
        lastCueVisible = nextCueVisible;
        setIsScrollCueVisible(nextCueVisible);
      }

      const nextZone = computeScrollZone(p);
      if (nextZone !== lastZone) {
        lastZone = nextZone;
        setScrollZone(nextZone);
      }
    };

    const tick = () => {
      const diff = targetScrollRef.current - currentScrollRef.current;
      if (useDirectScroll || Math.abs(diff) <= 0.0005) {
        currentScrollRef.current = targetScrollRef.current;
        scrollSubscriberRef.current?.(currentScrollRef.current);
        syncCoarseScrollState(currentScrollRef.current);
        rafId = 0;
        return;
      }

      currentScrollRef.current += diff * 0.16;
      scrollSubscriberRef.current?.(currentScrollRef.current);
      syncCoarseScrollState(currentScrollRef.current);
      rafId = requestAnimationFrame(tick);
    };

    const scheduleTick = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const computeTarget = () => {
      targetScrollRef.current = Math.max(
        0,
        Math.min(1, window.scrollY / cachedTransitionDistance)
      );
      scheduleTick();
    };

    const handleResize = () => {
      refreshTransitionDistance();
      computeTarget();
    };

    let heroResizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && heroSectionRef.current) {
      heroResizeObserver = new ResizeObserver(() => {
        refreshTransitionDistance();
        computeTarget();
      });
      heroResizeObserver.observe(heroSectionRef.current);
    }

    refreshTransitionDistance();
    computeTarget();
    window.addEventListener('scroll', computeTarget, { passive: true });
    window.addEventListener('resize', handleResize, { passive: true });

    return () => {
      heroResizeObserver?.disconnect();
      window.removeEventListener('scroll', computeTarget);
      window.removeEventListener('resize', handleResize);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [useDirectScroll]);

  const scrollToSection = useCallback(
    (id: string) => {
      setIntroPhase(3);
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    },
    [reducedMotion]
  );

  // Observe both the Hero/main breathing section and the actual end-of-page zone
  useEffect(() => {
    const heroEl = heroSectionRef.current;
    const endEl = endAreaRef.current;
    if (!heroEl || !endEl || typeof IntersectionObserver === 'undefined') return;

    let endToggleTimer: number | null = null;

    const heroObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const nextHeroVisible = entry.isIntersecting;
        setIsHeroVisible((prev) => (prev === nextHeroVisible ? prev : nextHeroVisible));
      },
      { threshold: 0.05 }
    );

    const endObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const nextVisible = entry.isIntersecting;
        if (endToggleTimer !== null) {
          window.clearTimeout(endToggleTimer);
        }
        endToggleTimer = window.setTimeout(() => {
          endToggleTimer = null;
          setIsEndAreaVisible((prev) => (prev === nextVisible ? prev : nextVisible));
        }, 90);
      },
      { threshold: 0.35 }
    );

    heroObserver.observe(heroEl);
    endObserver.observe(endEl);

    return () => {
      if (endToggleTimer !== null) {
        window.clearTimeout(endToggleTimer);
      }
      heroObserver.disconnect();
      endObserver.disconnect();
    };
  }, []);

  // Starts slow breathing directly in place — NO page scroll, NO tree transition, NO layout jump
  const startSlowBreathing = slowBreathing.start;
  const handleStartSlowBreathing = useCallback(() => {
    setIntroPhase((prev) => (prev === 3 ? prev : 3));
    startSlowBreathing();
  }, [startSlowBreathing]);

  const openCompanionChat = companionChat.openChat;
  const handleOpenCompanionChat = useCallback(() => {
    if (authStatus !== 'ready') {
      if (authStatus === 'unavailable') {
        setAccountNotice('Your account is temporarily unavailable. Please try again shortly.');
      }
      return;
    }
    if (!user) {
      redirectToSignIn('/');
      return;
    }
    setIntroPhase((prev) => (prev === 3 ? prev : 3));
    setHasMountedChat(true);
    openCompanionChat();
  }, [authStatus, openCompanionChat, user]);

  const handleOpenAssessment = useCallback(() => {
    if (authStatus !== 'ready') {
      if (authStatus === 'unavailable') {
        setAccountNotice('Your account is temporarily unavailable. Please try again shortly.');
      }
      return;
    }
    if (!user) {
      redirectToSignIn('/#scene-assessment');
      return;
    }
    window.history.replaceState(null, '', '/#scene-assessment');
    scrollToSection('scene-assessment');
  }, [authStatus, scrollToSection, user]);

  const isMiniControllerEligible =
    slowBreathing.status === 'active' || slowBreathing.status === 'paused';
  const showEndMiniControls = isMiniControllerEligible && isEndAreaVisible && !isHeroVisible;

  // Pause background stage physics & CSS animations on mobile when covered by the full-screen chat modal
  const isBackgroundSuspended = isMobile && companionChat.isOpen;

  const slowBreathingSnapshot = useMemo(
    () => ({
      status: slowBreathing.status,
      phase: slowBreathing.phase,
      closingStage: slowBreathing.closingStage,
      showCompletionMessage: slowBreathing.showCompletionMessage,
      phaseProgress: slowBreathing.phaseProgress,
      secondsLeft: slowBreathing.secondsLeft,
    }),
    [
      slowBreathing.status,
      slowBreathing.phase,
      slowBreathing.closingStage,
      slowBreathing.showCompletionMessage,
      slowBreathing.phaseProgress,
      slowBreathing.secondsLeft,
    ]
  );

  const showScrollCue = introPhase >= 3 && isScrollCueVisible && !isBreathingOpen;

  const handleSignOut = useCallback(async () => {
    setAccountNotice(null);
    try {
      await signOut();
      companionChat.closeChat();
      companionChat.startNewConversation();
      setHasMountedChat(false);
    } catch (error) {
      setAccountNotice(
        error instanceof Error
          ? error.message
          : 'Sign-out is temporarily unavailable. Your session has not been changed.'
      );
    }
  }, [companionChat, signOut]);

  return (
    <div
      ref={rootRef}
      className={`relative min-h-[100svh] overflow-x-clip text-[#332b25] sm:min-h-screen ${pageHidden ? 'page-hidden' : ''} ${reducedMotion ? 'reduced-motion' : ''}`}
    >
      {/* Fixed full-viewport hand-painted living countryside world */}
      <StorybookWorldStage
        scrollProgressRef={currentScrollRef}
        scrollSubscriberRef={scrollSubscriberRef}
        scrollZone={scrollZone}
        leadButterflyRef={leadButterflyRef}
        introPhase={introPhase}
        slowBreathing={slowBreathingSnapshot}
        onBreathingSpotReached={slowBreathing.markArrived}
        onOpenChat={handleOpenCompanionChat}
        isChatOpen={companionChat.isOpen}
        isMobile={isMobile}
        isBackgroundSuspended={isBackgroundSuspended}
        reducedMotion={reducedMotion}
        performanceBudget={performanceBudget}
        lifecycleRef={lifecycleRef}
        subscribeLifecycle={subscribeLifecycle}
      />

      {/* Charming 3-zone hand-drawn storybook navigation bar */}
      <header
        className={`storybook-header fixed inset-x-0 top-0 z-40 ${
          isHeaderScrolled ? 'storybook-header-scrolled' : ''
        }`}
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-1.5 px-2.5 py-1.5 sm:gap-3 sm:px-8 sm:py-3">
          {/* Left Zone: Single MindScope home button */}
          <div className="flex shrink-0 items-center justify-start">
            <a
              href="#scene-opening"
              aria-label="MindScope home"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('scene-opening');
              }}
              className="btn-storybook btn-storybook-brand btn-shape-a font-editorial group min-h-[32px] shrink-0 gap-1 px-2 py-1 text-[13.5px] font-normal tracking-tight sm:min-h-[42px] sm:gap-1.5 sm:px-4 sm:py-2 sm:text-[19px]"
            >
              <span>MindScope</span>
              <svg
                aria-hidden="true"
                viewBox="0 0 18 16"
                className="h-3 w-3 text-[#5e6f49] opacity-85 transition-transform duration-300 group-hover:rotate-12 sm:h-3.5 sm:w-3.5"
                fill="none"
              >
                <path
                  d="M3 13 C5 7, 10 3, 15.5 2.5 C15 8, 11 12.5, 4.5 13.5 Z"
                  fill="rgba(158, 173, 125, 0.42)"
                  stroke="currentColor"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M2.5 14 C6 10.5, 10 7, 14 4"
                  stroke="currentColor"
                  strokeWidth="1.05"
                  strokeLinecap="round"
                />
              </svg>
            </a>
          </div>

          {/* Right Zone: Chat button positioned right beside Reflect */}
          <nav
            aria-label="Main navigation"
            className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-3.5"
          >
            <button
              type="button"
              onClick={handleOpenCompanionChat}
              aria-haspopup="dialog"
              aria-expanded={companionChat.isOpen}
              className={`btn-storybook btn-shape-a min-h-[32px] shrink-0 gap-1 px-2 py-1 text-[11px] font-medium sm:min-h-[42px] sm:gap-1.5 sm:px-4 sm:py-2 sm:text-sm ${
                companionChat.isOpen
                  ? 'btn-storybook-nav-sage-active'
                  : 'btn-storybook-nav-cream'
              }`}
            >
              <MessageCircle
                className="h-3 w-3 opacity-85 sm:h-3.5 sm:w-3.5"
                aria-hidden="true"
              />
              <span>Chat</span>
            </button>

            <button
              type="button"
              onClick={handleOpenAssessment}
              className="btn-storybook btn-storybook-sage btn-shape-b min-h-[32px] shrink-0 gap-1 px-2.5 py-1 text-[11px] font-medium sm:min-h-[42px] sm:gap-1.5 sm:px-5 sm:py-2 sm:text-sm"
            >
              <Brain className="h-3 w-3 shrink-0 opacity-90 sm:h-3.5 sm:w-3.5" strokeWidth={1.65} aria-hidden="true" />
              <span>Reflect</span>
            </button>
            {user ? (
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <a
                  href="/profile"
                  className="max-w-[76px] truncate text-[10px] font-semibold text-[#4d5f39] hover:underline sm:max-w-[140px] sm:text-sm"
                  aria-label={`Profile for ${user.name}`}
                  title={user.email}
                >
                  {user.name.split(/\s+/)[0]}
                </a>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="btn-storybook btn-storybook-ghost btn-shape-c min-h-[30px] shrink-0 px-2 text-[10px] sm:min-h-[38px] sm:px-3 sm:text-xs"
                >
                  Sign out
                </button>
              </div>
            ) : authStatus === 'unavailable' ? (
              <span className="max-w-[92px] text-right text-[9px] leading-tight text-[#80514c] sm:max-w-none sm:text-xs">
                Account unavailable
              </span>
            ) : (
              <a
                href="/signin"
                className="btn-storybook btn-storybook-brand btn-shape-a min-h-[30px] shrink-0 px-2 text-[10px] sm:min-h-[38px] sm:px-3 sm:text-xs"
              >
                Sign in
              </a>
            )}
          </nav>
        </div>

        {/* Delicate hand-drawn pencil edge along navbar bottom */}
        <div
          aria-hidden="true"
          className="pointer-events-none transition-opacity duration-500"
          style={{ opacity: isHeaderScrolled ? 0.78 : 0.28 }}
        >
          <SketchDivider color="rgba(92, 77, 65, 0.24)" />
        </div>
        {accountNotice && (
          <p
            role="status"
            className="mx-auto max-w-6xl px-4 pb-2 text-center text-xs text-[#754845] sm:text-sm"
          >
            {accountNotice}
          </p>
        )}
      </header>

      {/* Main content */}
      <main className="pointer-events-none relative z-30 flex min-h-[100svh] flex-col sm:min-h-screen">
        {/* ================================================================
            SECTION 01 — HERO
            ================================================================ */}
        <section
          ref={heroSectionRef}
          id="scene-opening"
          aria-label="Enter Khushi's MindScope world"
          onClick={() => {
            if (introPhase < 3) setIntroPhase(3);
          }}
          className="relative flex min-h-[100svh] flex-col justify-start px-3 pt-[3.6rem] pb-14 sm:px-8 sm:pt-24 sm:pb-24 lg:px-14 lg:pt-[11vh]"
        >
          {/* Hero-scoped interactive butterflies: clipped to #scene-opening so they never overlap Assessment */}
          <InteractiveButterflies
            scrollProgressRef={currentScrollRef}
            leadButterflyRef={leadButterflyRef}
            introReady={introPhase >= 1}
            retreatForBreathing={isBreathingOpen}
            reducedMotion={reducedMotion}
            isMobile={isMobile}
            isHeroVisible={isHeroVisible}
            isOverlayActive={isBackgroundSuspended}
            performanceProfile={performanceProfile}
            butterflyCount={performanceBudget.butterflyCount}
            minFrameMs={performanceBudget.butterflyFrameMs}
            lifecycleRef={lifecycleRef}
            subscribeLifecycle={subscribeLifecycle}
          />

          <div className="relative z-10 mx-auto w-full max-w-6xl">
            <div
              className="pointer-events-auto relative w-full min-w-0 max-w-[295px] transition-all duration-700 sm:max-w-[435px] lg:max-w-[465px]"
              style={{
                opacity: introPhase >= 3 ? 1 : 0,
                transform: introPhase >= 3 ? 'translate3d(0, 0, 0)' : 'translate3d(0, 12px, 0)',
              }}
            >
              {/* Soft translucent cream introduction panel blending gently into the watercolor sky */}
              <div className="storybook-intro-panel px-3 py-2.5 sm:px-6 sm:py-5.5">
                <h1 className="font-editorial text-[20px] font-normal leading-[1.15] tracking-[-0.015em] text-[#241d19] sm:text-[clamp(1.6rem,5.2vw,2.75rem)] sm:leading-[1.13]">
                  Hi, I&apos;m Khushi! 🌼
                </h1>

                <p className="mt-1 text-[12px] leading-[1.45] text-[#3a312a] sm:mt-3 sm:text-[16px] sm:leading-[1.65]">
                  My puppy and I love little adventures. Sometimes we pause, take a breath, and talk about how we&apos;re feeling.
                </p>

                <p className="font-editorial mt-1 text-[13px] font-medium text-[#4d5f39] sm:mt-3 sm:text-[18px]">
                  Want to join us?
                </p>

                <div className="mt-2 flex flex-wrap items-center gap-2 sm:mt-5 sm:gap-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStartSlowBreathing();
                    }}
                    aria-pressed={isBreathingOpen}
                    className={`btn-storybook btn-shape-c min-h-[32px] gap-1.5 px-3 py-1 text-xs font-medium sm:min-h-[48px] sm:gap-2 sm:px-6 sm:py-3 sm:text-[15px] ${
                      isBreathingOpen
                        ? 'btn-storybook-secondary-active'
                        : 'btn-storybook-nav-blush'
                    }`}
                  >
                    <Wind className="h-3.5 w-3.5 opacity-85 sm:h-4 sm:w-4" aria-hidden="true" />
                    <span>Breathe</span>
                  </button>
                </div>
              </div>

              {/* Compact in-hero slow breathing control card (lazy-loaded on demand) */}
              {isBreathingOpen && (
                <Suspense fallback={null}>
                  <HeroBreathingPanel
                    breathing={slowBreathing}
                    reducedMotion={reducedMotion}
                  />
                </Suspense>
              )}
            </div>
          </div>

          <div
            className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center px-4 transition-opacity duration-700 sm:bottom-7"
            style={{ opacity: showScrollCue ? 0.88 : 0 }}
          >
            <div
              className="flex flex-col items-center gap-1 text-center text-[11.5px] font-medium text-[#4a3e35] sm:text-xs"
              style={{ textShadow: '0 1px 10px rgba(248, 245, 238, 0.85)' }}
            >
              <span>Scroll down and join our little adventure</span>
              <ChevronDown
                className={`h-4 w-4 ${showScrollCue && !reducedMotion && !isMobile ? 'animate-gentle-float' : ''}`}
                aria-hidden="true"
              />
            </div>
          </div>
        </section>

        {/* ================================================================
            SECTION 02 & 03 — QUESTIONNAIRE & PERSONALIZED REPORT
            ================================================================ */}
        <section
          ref={assessmentSectionRef}
          id="scene-assessment"
          aria-label="Personalized mental wellness assessment"
          className="relative flex min-h-0 flex-col justify-start px-3 pt-16 pb-4 sm:min-h-screen sm:justify-center sm:px-10 sm:pt-24 sm:pb-12 lg:px-16"
        >
          {/* Delicate painted botanical sprig bridging the hero meadow into the quiet reflection space */}
          <div className="mx-auto mb-2.5 flex w-full max-w-6xl justify-start sm:mb-6 lg:mb-8" aria-hidden="true">
            <StorybookSprigDivider className="h-4 w-36 opacity-80 sm:h-7 sm:w-64" />
          </div>

          <div className="mx-auto grid w-full max-w-6xl items-start lg:grid-cols-12">
            <div className="pointer-events-auto min-w-0 lg:col-span-8">
              {user ? (
                <Suspense
                  fallback={
                    <div className="storybook-sheet flex min-h-[380px] items-center justify-center p-6 text-sm text-[#6b5d54] sm:min-h-[420px]">
                      Opening your reflection space…
                    </div>
                  }
                >
                  <WellnessAssessment />
                </Suspense>
              ) : authStatus === 'unavailable' ? (
                <div className="storybook-sheet p-6 text-center text-sm text-[#754845]" role="status">
                  Sign-in is temporarily unavailable. Your personal reflections remain protected.
                </div>
              ) : authStatus === 'loading' ? (
                <div className="storybook-sheet p-6 text-center text-sm text-[#6b5d54]" role="status">
                  Checking your account…
                </div>
              ) : (
                <div className="storybook-sheet p-6 text-center sm:p-8">
                  <h2 className="font-editorial text-xl text-[#332b25]">
                    A private space for your reflections
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#6b5d54]">
                    Sign in to create and revisit your personal assessments and on-page reports.
                  </p>
                  <a
                    href={signInUrl('/#scene-assessment')}
                    className="auth-primary-button mt-5 inline-flex"
                  >
                    Sign in to reflect
                  </a>
                </div>
              )}
            </div>
            {/* Preserves space for the right-side countryside scene beside the questionnaire */}
            <div className="hidden lg:col-span-4 lg:block" aria-hidden="true" />
          </div>
        </section>

        {/* Designated end-of-page resting area above the footer */}
        <div
          ref={endAreaRef}
          className="relative z-30 flex min-h-[168px] w-full shrink-0 items-end justify-start pt-4 pb-3 sm:min-h-[104px] sm:items-center sm:justify-center sm:py-6"
          style={{
            paddingLeft: 'max(0.875rem, env(safe-area-inset-left))',
            paddingRight: 'max(0.875rem, env(safe-area-inset-right))',
          }}
        >
          <div
            aria-hidden={!showEndMiniControls}
            role="region"
            aria-label="Ongoing slow breathing controls"
            className={`storybook-note-card box-border flex w-auto max-w-[min(460px,100%)] flex-wrap items-center justify-center gap-x-2 gap-y-1.5 px-2.5 py-1.5 sm:gap-x-2.5 sm:gap-y-2 sm:px-4 sm:py-2.5 ${
              showEndMiniControls ? 'pointer-events-auto' : 'pointer-events-none select-none'
            }`}
            style={{
              opacity: showEndMiniControls ? 1 : 0,
              transform: showEndMiniControls
                ? 'translate3d(0, 0, 0)'
                : 'translate3d(0, 8px, 0)',
              transition: reducedMotion
                ? 'opacity 200ms ease'
                : 'opacity 420ms ease, transform 420ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <SketchFrame variant="mini" />

            <div className="relative z-10 flex items-center gap-1.5 sm:gap-2">
              <span
                className={`text-[10px] font-semibold tracking-wider uppercase sm:text-[11px] ${
                  slowBreathing.phase === 'inhale'
                    ? 'text-[#4c5f38]'
                    : slowBreathing.phase === 'hold'
                      ? 'text-[#a84744]'
                      : 'text-[#86544e]'
                }`}
              >
                {slowBreathing.status === 'paused' ? 'Paused' : slowBreathing.phase}
              </span>
              <span className="font-handwritten text-lg leading-none font-bold tabular-nums text-[#2b231e] sm:text-2xl">
                {slowBreathing.secondsLeft}
              </span>
            </div>

            <div className="relative z-10 flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                tabIndex={showEndMiniControls ? 0 : -1}
                onClick={
                  slowBreathing.status === 'paused'
                    ? slowBreathing.resume
                    : slowBreathing.pause
                }
                aria-label={
                  slowBreathing.status === 'paused' ? 'Resume breathing' : 'Pause breathing'
                }
                className="btn-storybook btn-storybook-sage btn-shape-a h-7 w-7 shrink-0 sm:h-8 sm:w-8"
              >
                {slowBreathing.status === 'paused' ? (
                  <Play className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                ) : (
                  <Pause className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                tabIndex={showEndMiniControls ? 0 : -1}
                onClick={slowBreathing.toggleMute}
                aria-label={slowBreathing.isMuted ? 'Turn sound on' : 'Mute sound'}
                className="btn-storybook btn-storybook-ghost btn-shape-c h-7 w-7 shrink-0 sm:h-8 sm:w-8"
              >
                {slowBreathing.isMuted ? (
                  <VolumeX className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                tabIndex={showEndMiniControls ? 0 : -1}
                onClick={slowBreathing.stop}
                className="btn-storybook btn-storybook-secondary btn-shape-b h-7 shrink-0 gap-1 px-2 text-[10px] font-semibold sm:h-8 sm:px-2.5 sm:text-[11px]"
              >
                <Square className="h-2 w-2 fill-current sm:h-2.5 sm:w-2.5" aria-hidden="true" />
                STOP
              </button>
            </div>
          </div>
        </div>

        {/* Quiet storybook footer with hand-drawn ink top rule & mobile safe-area inset */}
        <footer
          className="storybook-footer pointer-events-auto relative z-30 mt-auto h-auto min-h-0 w-full shrink-0 overflow-visible opacity-100"
          style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        >
          <SketchDivider color="rgba(92, 77, 65, 0.24)" />
          <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-1.5 px-4 py-3 text-[11px] text-[#5c5047] sm:flex-row sm:items-center sm:gap-4 sm:px-8 sm:py-3.5">
            <p className="font-editorial inline-flex min-w-0 shrink-0 flex-wrap items-center gap-1.5 text-xs text-[#3d332c]">
              <span>MindScope</span>
              <span aria-hidden="true" className="text-[#5e6f49]/75">
                ·
              </span>
              <span className="font-handwritten text-sm text-[#6d5d4e]">
                quiet space for your mind
              </span>
            </p>
            <p className="min-w-0 max-w-lg text-[10.5px] leading-snug text-[#5c5047] sm:text-right sm:text-[11px]">
              MindScope is a peaceful self-reflection and mental wellness space. It is informational only and does not diagnose medical conditions or replace professional mental healthcare.
            </p>
          </div>
        </footer>
      </main>

      {/* Single shared MindScope Companion chat panel (lazy-loaded on first open) */}
      {user && (hasMountedChat || companionChat.isOpen) && (
        <Suspense fallback={null}>
          <CompanionChatWindow chat={companionChat} reducedMotion={reducedMotion} />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  if (pathname === '/signin') return <AuthPage mode="signin" />;
  if (pathname === '/signup') return <AuthPage mode="signup" />;
  if (pathname === '/profile') {
    return (
      <RequireAuth>
        <AccountPage mode="profile" />
      </RequireAuth>
    );
  }
  if (pathname === '/assessments' || pathname === '/reports') {
    return (
      <RequireAuth>
        <AccountPage mode={pathname === '/assessments' ? 'assessments' : 'reports'} />
      </RequireAuth>
    );
  }
  return <MindScopeHome />;
}
