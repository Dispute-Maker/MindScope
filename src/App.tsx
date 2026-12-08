import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { StorybookWorldStage } from './components/storybook/StorybookWorldStage';
import { StorybookSprigDivider } from './components/storybook/NatureElements';
import {
  InteractiveButterflies,
  type LeadButterflyState,
} from './components/storybook/InteractiveButterflies';
import { HeroBreathingPanel } from './components/breathing/HeroBreathingPanel';
import { WellnessAssessment } from './components/assessment/WellnessAssessment';
import { CompanionChatWindow } from './components/chat/CompanionChatWindow';
import { SketchDivider, SketchFrame } from './components/ui/ScribbleChrome';
import { useSlowBreathing } from './hooks/useSlowBreathing';
import { useCompanionChat } from './hooks/useCompanionChat';

export default function App() {
  const [reducedMotion, setReducedMotion] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);
  const [introPhase, setIntroPhase] = useState(0); // 0 -> 1 (landscape) -> 2 (characters) -> 3 (hero copy & buttons)
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isHeroVisible, setIsHeroVisible] = useState(true);
  const [isEndAreaVisible, setIsEndAreaVisible] = useState(false);

  const heroSectionRef = useRef<HTMLElement | null>(null);
  const endAreaRef = useRef<HTMLDivElement | null>(null);

  // Single authoritative slow-breathing state at root — continues smoothly across scrolling
  const slowBreathing = useSlowBreathing();
  // Single authoritative MindScope Companion chat instance shared by both girl & navbar
  const companionChat = useCompanionChat();

  const targetScrollRef = useRef(0);
  const currentScrollRef = useRef(0);
  const lastStateScrollRef = useRef(0);
  const leadButterflyRef = useRef<LeadButterflyState>({
    x: 62,
    y: 45,
    vx: 0,
    cursorActive: false,
  });

  // Respect prefers-reduced-motion & pause nonessential CSS animations when tab is hidden
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPreference = () =>
      setReducedMotion((prev) => (prev === mq.matches ? prev : mq.matches));
    syncPreference();
    mq.addEventListener('change', syncPreference);

    const syncVisibility = () =>
      setPageHidden((prev) => (prev === document.hidden ? prev : document.hidden));
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);

    return () => {
      mq.removeEventListener('change', syncPreference);
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, []);

  // Preserved gentle opening choreography
  useEffect(() => {
    if (reducedMotion) {
      setIntroPhase(3);
      return;
    }

    const t1 = window.setTimeout(() => setIntroPhase((p) => Math.max(p, 1)), 120);
    const t2 = window.setTimeout(() => setIntroPhase((p) => Math.max(p, 2)), 1800);
    const t3 = window.setTimeout(() => setIntroPhase((p) => Math.max(p, 3)), 3400);

    const revealEarlyOnInteract = () => {
      if (window.scrollY > 24) {
        setIntroPhase(3);
      }
    };

    window.addEventListener('scroll', revealEarlyOnInteract, { passive: true });
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.removeEventListener('scroll', revealEarlyOnInteract);
    };
  }, [reducedMotion]);

  // Demand-driven smooth scroll progress (0.0 Hero -> 1.0 Questionnaire) — zero idle rAF burn
  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      const diff = targetScrollRef.current - currentScrollRef.current;
      if (reducedMotion || Math.abs(diff) <= 0.0003) {
        currentScrollRef.current = targetScrollRef.current;
        if (Math.abs(currentScrollRef.current - lastStateScrollRef.current) > 0.0001) {
          lastStateScrollRef.current = currentScrollRef.current;
          setScrollProgress(currentScrollRef.current);
        }
        rafId = 0;
        return;
      }

      currentScrollRef.current += diff * 0.12;
      if (Math.abs(currentScrollRef.current - lastStateScrollRef.current) >= 0.002) {
        lastStateScrollRef.current = currentScrollRef.current;
        setScrollProgress(currentScrollRef.current);
      }
      rafId = requestAnimationFrame(tick);
    };

    const scheduleTick = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const computeTarget = () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      targetScrollRef.current =
        docHeight <= 0 ? 0 : Math.max(0, Math.min(1, window.scrollY / docHeight));
      scheduleTick();
    };

    computeTarget();
    window.addEventListener('scroll', computeTarget, { passive: true });
    window.addEventListener('resize', computeTarget, { passive: true });

    return () => {
      window.removeEventListener('scroll', computeTarget);
      window.removeEventListener('resize', computeTarget);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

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
  // via IntersectionObserver (no arbitrary scroll percentages; debounced to prevent edge flicker)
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
        // Small hysteresis delay prevents flickering right at the viewport boundary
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
    setIntroPhase((prev) => (prev === 3 ? prev : 3));
    openCompanionChat();
  }, [openCompanionChat]);

  const isBreathingOpen = slowBreathing.status !== 'idle';
  const isMiniControllerEligible =
    slowBreathing.status === 'active' || slowBreathing.status === 'paused';
  const showEndMiniControls = isMiniControllerEligible && isEndAreaVisible && !isHeroVisible;

  return (
    <div
      className={`relative min-h-screen overflow-x-clip text-[#332b25] ${pageHidden ? 'page-hidden' : ''}`}
    >
      {/* Fixed full-viewport hand-painted living countryside world */}
      <StorybookWorldStage
        scrollProgress={scrollProgress}
        scrollProgressRef={currentScrollRef}
        leadButterflyRef={leadButterflyRef}
        introPhase={introPhase}
        slowBreathing={{
          status: slowBreathing.status,
          phase: slowBreathing.phase,
          closingStage: slowBreathing.closingStage,
          showCompletionMessage: slowBreathing.showCompletionMessage,
          phaseProgress: slowBreathing.phaseProgress,
          secondsLeft: slowBreathing.secondsLeft,
        }}
        onBreathingSpotReached={slowBreathing.markArrived}
        onOpenChat={handleOpenCompanionChat}
        isChatOpen={companionChat.isOpen}
        reducedMotion={reducedMotion}
      />

      {/* Interactive butterflies: responsive from extreme left to extreme right across the entire Hero */}
      <InteractiveButterflies
        scrollProgressRef={currentScrollRef}
        leadButterflyRef={leadButterflyRef}
        introReady={introPhase >= 1}
        retreatForBreathing={isBreathingOpen}
        reducedMotion={reducedMotion}
      />

      {/* Charming 3-zone hand-drawn storybook navigation bar (single deduplicated controls) */}
      <header
        className="fixed inset-x-0 top-0 z-40 transition-all duration-500"
        style={{
          backgroundColor:
            scrollProgress > 0.03 ? 'rgba(247, 243, 234, 0.86)' : 'rgba(247, 243, 234, 0.28)',
          backdropFilter: scrollProgress > 0.03 ? 'blur(11px)' : 'blur(4px)',
          WebkitBackdropFilter: scrollProgress > 0.03 ? 'blur(11px)' : 'blur(4px)',
        }}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-8 sm:py-3">
          {/* Left Zone: Single MindScope home button */}
          <div className="flex shrink-0 items-center justify-start">
            <a
              href="#scene-opening"
              aria-label="MindScope home"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('scene-opening');
              }}
              className="btn-storybook btn-storybook-brand btn-shape-a font-editorial group min-h-[40px] shrink-0 gap-1.5 px-3.5 py-1.5 text-base font-normal tracking-tight sm:px-4 sm:py-2 sm:text-[19px]"
            >
              <span>MindScope</span>
              <svg
                aria-hidden="true"
                viewBox="0 0 18 16"
                className="h-3.5 w-3.5 text-[#5e6f49] opacity-85 transition-transform duration-300 group-hover:rotate-12"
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

          {/* Right Zone: Chat button positioned right beside Check in */}
          <nav
            aria-label="Main navigation"
            className="flex shrink-0 items-center justify-end gap-2.5 sm:gap-3.5"
          >
            <button
              type="button"
              onClick={handleOpenCompanionChat}
              aria-haspopup="dialog"
              aria-expanded={companionChat.isOpen}
              className={`btn-storybook btn-shape-a min-h-[40px] shrink-0 gap-1.5 px-3.5 py-1.5 text-xs font-medium sm:px-4 sm:py-2 sm:text-sm ${
                companionChat.isOpen
                  ? 'btn-storybook-nav-sage-active'
                  : 'btn-storybook-nav-cream'
              }`}
            >
              <MessageCircle
                className="h-3.5 w-3.5 opacity-85"
                aria-hidden="true"
              />
              <span>Chat</span>
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('scene-assessment')}
              className="btn-storybook btn-storybook-sage btn-shape-b min-h-[40px] shrink-0 gap-1.5 px-3.5 py-1.5 text-xs font-medium sm:px-5 sm:py-2 sm:text-sm"
            >
              <Brain className="h-3.5 w-3.5 shrink-0 opacity-90" strokeWidth={1.65} aria-hidden="true" />
              <span>Reflect</span>
            </button>
          </nav>
        </div>

        {/* Delicate hand-drawn pencil edge along navbar bottom */}
        <div
          aria-hidden="true"
          className="pointer-events-none transition-opacity duration-500"
          style={{ opacity: scrollProgress > 0.03 ? 0.78 : 0.28 }}
        >
          <SketchDivider color="rgba(92, 77, 65, 0.24)" />
        </div>
      </header>

      {/* Main content:
          SECTION 01 — HERO (Full-width butterfly interaction + in-place two-phase slow breathing)
          SECTION 02 & 03 — QUESTIONNAIRE & PERSONALIZED REPORT
          Open countryside regions pass pointer events through so the living girl stays interactive */}
      <main className="pointer-events-none relative z-30">
        {/* ================================================================
            SECTION 01 — HERO
            ================================================================ */}
        <section
          ref={heroSectionRef}
          id="scene-opening"
          aria-label="Enter the MindScope world"
          onClick={() => {
            if (introPhase < 3) setIntroPhase(3);
          }}
          className="relative flex min-h-screen flex-col justify-start px-5 pt-24 pb-28 sm:px-10 sm:pt-28 lg:px-16 lg:pt-[12vh]"
        >
          <div className="mx-auto grid w-full max-w-6xl items-start lg:grid-cols-12">
            <div
              className="pointer-events-auto relative min-w-0 w-full max-w-[430px] transition-all duration-1000 lg:col-span-5 lg:max-w-[475px]"
              style={{
                opacity: introPhase >= 3 ? 1 : 0,
                transform: introPhase >= 3 ? 'translate3d(0, 0, 0)' : 'translate3d(0, 14px, 0)',
              }}
            >
              {/* Feather-soft invisible-edge sky mist for crisp readability without any opaque box */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-10 -inset-y-8 -z-10"
                style={{
                  background:
                    'radial-gradient(ellipse 72% 68% at 40% 42%, rgba(248, 245, 238, 0.84) 0%, rgba(248, 245, 238, 0.46) 54%, rgba(248, 245, 238, 0) 84%)',
                }}
              />

              <div className="p-1 sm:p-0">
                <h1
                  className="font-editorial text-[clamp(2rem,3.8vw,3.35rem)] font-normal leading-[1.13] tracking-[-0.015em] text-[#241d19]"
                  style={{ textShadow: '0 1px 14px rgba(248, 245, 238, 0.9)' }}
                >
                  A little space to understand your mind. 🌿
                </h1>

                <p
                  className="mt-2.5 text-sm font-semibold tracking-[0.04em] text-[#5c6d47] sm:mt-3 sm:text-[15px]"
                  style={{ textShadow: '0 1px 10px rgba(248, 245, 238, 0.92)' }}
                >
                  Check in. Breathe. Reflect.
                </p>

                <p
                  className="mt-3 max-w-md text-[14.5px] leading-relaxed text-[#382f28] sm:mt-3.5 sm:text-[16.5px]"
                  style={{ textShadow: '0 1px 12px rgba(248, 245, 238, 0.92)' }}
                >
                  MindScope helps you understand your mood, check your stress, and find a moment of calm through gentle mental wellness activities.
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3.5 sm:gap-4">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStartSlowBreathing();
                    }}
                    aria-pressed={isBreathingOpen}
                    className={`btn-storybook btn-shape-c min-h-[48px] gap-2 px-5 py-3 text-sm font-medium backdrop-blur-[4px] sm:px-6 sm:text-[15px] ${
                      isBreathingOpen
                        ? 'btn-storybook-secondary-active'
                        : 'btn-storybook-nav-blush'
                    }`}
                  >
                    <Wind className="h-4 w-4 opacity-85" aria-hidden="true" />
                    <span>Breathe</span>
                  </button>
                </div>

                {/* Compact in-hero slow breathing control card */}
                <HeroBreathingPanel
                  breathing={slowBreathing}
                  reducedMotion={reducedMotion}
                />
              </div>
            </div>
          </div>

          <div
            className="pointer-events-none absolute inset-x-0 bottom-7 flex justify-center transition-opacity duration-1000"
            style={{ opacity: introPhase >= 3 && scrollProgress < 0.08 ? 0.85 : 0 }}
          >
            <div className="flex flex-col items-center gap-1 text-xs font-medium text-[#4a3e35]">
              <span>Scroll down to check in with yourself</span>
              <ChevronDown className="h-4 w-4 animate-gentle-float" aria-hidden="true" />
            </div>
          </div>
        </section>

        {/* ================================================================
            SECTION 02 & 03 — QUESTIONNAIRE & PERSONALIZED REPORT
            ================================================================ */}
        <section
          id="scene-assessment"
          aria-label="Personalized mental wellness assessment"
          className="relative flex min-h-screen flex-col justify-center px-5 pt-24 pb-12 sm:px-10 lg:px-16"
        >
          {/* Delicate painted botanical sprig bridging the hero meadow into the quiet reflection space */}
          <div className="mx-auto mb-6 flex w-full max-w-6xl justify-start lg:mb-8" aria-hidden="true">
            <StorybookSprigDivider className="h-7 w-56 opacity-80 sm:w-64" />
          </div>

          <div className="mx-auto grid w-full max-w-6xl items-start lg:grid-cols-12">
            <div className="pointer-events-auto lg:col-span-8">
              <WellnessAssessment />
            </div>
            {/* Preserves space for the right-side countryside scene beside the questionnaire */}
            <div className="hidden lg:col-span-4 lg:block" aria-hidden="true" />
          </div>
        </section>

        {/* Designated end-of-page resting area above the footer:
            Hosts the discreet centered breathing mini-controller ONLY when the visitor
            reaches the end of the page while breathing is active or paused, ensuring
            zero overlap with hero copy, assessment cards, illustrations, or footer. */}
        <div
          ref={endAreaRef}
          className="relative z-30 flex min-h-[104px] w-full items-center justify-center py-6"
          style={{
            paddingLeft: 'max(0.875rem, env(safe-area-inset-left))',
            paddingRight: 'max(0.875rem, env(safe-area-inset-right))',
          }}
        >
          <div
            aria-hidden={!showEndMiniControls}
            role="region"
            aria-label="Ongoing slow breathing controls"
            className={`storybook-note-card box-border flex w-auto max-w-[min(460px,100%)] flex-wrap items-center justify-center gap-x-2.5 gap-y-2 px-3.5 py-2.5 sm:px-4 ${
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

            <div className="relative z-10 flex items-center gap-2">
              <span
                className={`text-[11px] font-semibold tracking-wider uppercase ${
                  slowBreathing.phase === 'inhale'
                    ? 'text-[#4c5f38]'
                    : slowBreathing.phase === 'hold'
                      ? 'text-[#a84744]'
                      : 'text-[#86544e]'
                }`}
              >
                {slowBreathing.status === 'paused' ? 'Paused' : slowBreathing.phase}
              </span>
              <span className="font-handwritten text-2xl leading-none font-bold tabular-nums text-[#2b231e]">
                {slowBreathing.secondsLeft}
              </span>
            </div>

            <div className="relative z-10 flex items-center gap-2">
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
                className="btn-storybook btn-storybook-sage btn-shape-a h-8 w-8 shrink-0"
              >
                {slowBreathing.status === 'paused' ? (
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                tabIndex={showEndMiniControls ? 0 : -1}
                onClick={slowBreathing.toggleMute}
                aria-label={slowBreathing.isMuted ? 'Turn sound on' : 'Mute sound'}
                className="btn-storybook btn-storybook-ghost btn-shape-c h-8 w-8 shrink-0"
              >
                {slowBreathing.isMuted ? (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                tabIndex={showEndMiniControls ? 0 : -1}
                onClick={slowBreathing.stop}
                className="btn-storybook btn-storybook-secondary btn-shape-b h-8 shrink-0 gap-1 px-2.5 text-[11px] font-semibold"
              >
                <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                STOP
              </button>
            </div>
          </div>
        </div>

        {/* Quiet storybook footer with hand-drawn ink top rule & mobile safe-area inset */}
        <footer
          className="pointer-events-auto relative z-30 bg-[#f7f3ea]/88 backdrop-blur-sm"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <SketchDivider color="rgba(92, 77, 65, 0.24)" />
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-6 py-8 text-xs text-[#6f6257] sm:flex-row sm:items-center sm:px-10">
            <p className="font-editorial inline-flex items-center gap-1.5 text-sm text-[#3d332c]">
              <span>MindScope</span>
              <span aria-hidden="true" className="text-[#5e6f49]/75">
                ·
              </span>
              <span className="font-handwritten text-base text-[#6d5d4e]">
                quiet space for your mind
              </span>
            </p>
            <p className="max-w-xl leading-relaxed sm:text-right">
              MindScope is a peaceful self-reflection and mental wellness space. It is informational only and does not diagnose medical conditions or replace professional mental healthcare.
            </p>
          </div>
        </footer>
      </main>

      {/* Single shared MindScope Companion chat panel opened via the girl or navbar Chat */}
      <CompanionChatWindow chat={companionChat} reducedMotion={reducedMotion} />
    </div>
  );
}
