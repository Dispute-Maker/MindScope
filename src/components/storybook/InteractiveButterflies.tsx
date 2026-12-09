import React, { useEffect, useRef } from 'react';
import type {
  AnimationLifecycleListener,
  AnimationLifecycleSnapshot,
} from '../../hooks/useMobileAnimationManager';
import type { PerformanceProfile } from '../../hooks/useAdaptivePerformance';

export interface LeadButterflyState {
  x: number; // scene % (0..100)
  y: number; // scene % (0..100)
  vx: number;
  cursorActive: boolean;
}

interface ButterflyBlueprint {
  id: number;
  role: 'lead' | 'follower' | 'independent';
  depth: 'foreground' | 'midground' | 'distant';
  wingColor: string;
  accentColor: string;
  startX: number;
  startY: number;
  retreatX: number;
  retreatY: number;
  scale: number;
  opacity: number;
  wingDurationSec: number;
  followOffsetX: number;
  followOffsetY: number;
  wanderRadiusX: number;
  wanderRadiusY: number;
  wanderSpeed: number;
  stiffness: number;
  damping: number;
  phase: number;
}

const BUTTERFLY_BLUEPRINTS: ButterflyBlueprint[] = [
  {
    id: 1,
    role: 'lead',
    depth: 'foreground',
    wingColor: '#E9B5AE',
    accentColor: '#FBF2EE',
    startX: 62,
    startY: 45,
    retreatX: 22,
    retreatY: 16,
    scale: 1.14,
    opacity: 0.99,
    wingDurationSec: 0.41,
    followOffsetX: -2.4,
    followOffsetY: -3.4,
    wanderRadiusX: 5.8,
    wanderRadiusY: 4.0,
    wanderSpeed: 1.05,
    stiffness: 2.85,
    damping: 2.95,
    phase: 0.3,
  },
  {
    id: 2,
    role: 'follower',
    depth: 'foreground',
    wingColor: '#ECD394',
    accentColor: '#FCF8E8',
    startX: 46,
    startY: 32,
    retreatX: 12,
    retreatY: 24,
    scale: 0.94,
    opacity: 0.95,
    wingDurationSec: 0.45,
    followOffsetX: 5.8,
    followOffsetY: -6.2,
    wanderRadiusX: 7.2,
    wanderRadiusY: 4.8,
    wanderSpeed: 0.86,
    stiffness: 1.95,
    damping: 2.5,
    phase: 2.1,
  },
  {
    id: 3,
    role: 'follower',
    depth: 'midground',
    wingColor: '#CFC4DF',
    accentColor: '#F5F1FA',
    startX: 74,
    startY: 31,
    retreatX: 38,
    retreatY: 14,
    scale: 0.84,
    opacity: 0.9,
    wingDurationSec: 0.5,
    followOffsetX: -6.4,
    followOffsetY: 4.6,
    wanderRadiusX: 6.4,
    wanderRadiusY: 4.4,
    wanderSpeed: 0.92,
    stiffness: 1.5,
    damping: 2.25,
    phase: 4.0,
  },
  {
    id: 4,
    role: 'independent',
    depth: 'distant',
    wingColor: '#B8D0DB',
    accentColor: '#F2F7F9',
    startX: 24,
    startY: 28,
    retreatX: 10,
    retreatY: 15,
    scale: 0.72,
    opacity: 0.82,
    wingDurationSec: 0.64,
    followOffsetX: 0,
    followOffsetY: 0,
    wanderRadiusX: 15,
    wanderRadiusY: 7.5,
    wanderSpeed: 0.42,
    stiffness: 1.05,
    damping: 2.0,
    phase: 1.3,
  },
  {
    id: 5,
    role: 'independent',
    depth: 'distant',
    wingColor: '#F0CFC9',
    accentColor: '#FCF7F3',
    startX: 83,
    startY: 24,
    retreatX: 52,
    retreatY: 12,
    scale: 0.68,
    opacity: 0.78,
    wingDurationSec: 0.7,
    followOffsetX: 0,
    followOffsetY: 0,
    wanderRadiusX: 13,
    wanderRadiusY: 6.8,
    wanderSpeed: 0.36,
    stiffness: 0.98,
    damping: 2.0,
    phase: 3.4,
  },
];

// Stable pre-sliced blueprint arrays so activeBlueprints never churns references on re-renders
const BLUEPRINTS_BY_COUNT: Record<number, ButterflyBlueprint[]> = {
  1: BUTTERFLY_BLUEPRINTS.slice(0, 1),
  2: BUTTERFLY_BLUEPRINTS.slice(0, 2),
  3: BUTTERFLY_BLUEPRINTS.slice(0, 3),
  4: BUTTERFLY_BLUEPRINTS.slice(0, 4),
  5: BUTTERFLY_BLUEPRINTS,
};

interface ButterflyBody {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  smoothTilt: number;
  hoverTimer: number;
  isHovering: boolean;
  hoverAnchorX: number;
  hoverAnchorY: number;
  noiseSeed: number;
  lastTransform: string;
}

interface InteractiveButterfliesProps {
  scrollProgressRef: React.MutableRefObject<number>;
  leadButterflyRef: React.MutableRefObject<LeadButterflyState>;
  introReady: boolean;
  /** True while slow breathing is active/paused so butterflies drift gently to calm corners */
  retreatForBreathing: boolean;
  reducedMotion: boolean;
  isMobile?: boolean;
  /** True when the Hero scene is currently intersecting the viewport */
  isHeroVisible: boolean;
  /** True when a mobile overlay fully obscures the Hero */
  isOverlayActive?: boolean;
  /** Adaptive performance profile and frame pacing budget */
  performanceProfile?: PerformanceProfile;
  butterflyCount?: number;
  minFrameMs?: number;
  /** Authoritative animation lifecycle ref & subscriber */
  lifecycleRef: React.MutableRefObject<AnimationLifecycleSnapshot>;
  subscribeLifecycle: (listener: AnimationLifecycleListener) => () => void;
}

/**
 * Hero-contained hand-painted interactive butterflies.
 *
 * Architectural guarantees:
 * - Mounted exclusively inside `#scene-opening` (`absolute inset-0 z-0 overflow-hidden`)
 *   so butterflies physically scroll with the Hero meadow and can NEVER overlap the
 *   Assessment questions, answer options, or footer.
 * - Uses container-relative pixel transforms derived from ResizeObserver dimensions
 *   (exact scene coordinate space with zero layout reflows during pointer or flight updates).
 * - Completely hidden (`opacity: 0; visibility: hidden`) and rAF-stopped whenever the Hero
 *   scene is out of view, eliminating frozen ghost butterflies.
 * - Preserves simulated body positions across pause/resume transitions (scroll settle, chat
 *   modal, tab switch) and resumes smoothly with clamped `dt`.
 */
export const InteractiveButterflies: React.FC<InteractiveButterfliesProps> = React.memo(
  ({
    scrollProgressRef,
    leadButterflyRef,
    introReady,
    retreatForBreathing,
    reducedMotion,
    isMobile = false,
    isHeroVisible,
    isOverlayActive = false,
    performanceProfile = 'high',
    butterflyCount = 5,
    minFrameMs = 0,
    lifecycleRef,
    subscribeLifecycle,
  }) => {
    const clampedCount = Math.max(1, Math.min(5, butterflyCount));
    const activeBlueprints = BLUEPRINTS_BY_COUNT[clampedCount] ?? BUTTERFLY_BLUEPRINTS;

    const containerRef = useRef<HTMLDivElement | null>(null);
    const nodeRefs = useRef<(HTMLDivElement | null)[]>([]);
    const retreatRef = useRef(retreatForBreathing);
    const minFrameMsRef = useRef(minFrameMs);
    minFrameMsRef.current = minFrameMs;

    // Persist simulated body state across pause/resume & count changes so flight resumes in place
    const bodiesByIdRef = useRef<Map<number, ButterflyBody>>(new Map());

    const applyStaticPositions = (
      blueprints: ButterflyBlueprint[],
      width: number,
      height: number,
      retreat: boolean
    ) => {
      const safeW = Math.max(1, width);
      const safeH = Math.max(1, height);
      for (let idx = 0; idx < blueprints.length; idx++) {
        const b = blueprints[idx];
        const el = nodeRefs.current[idx];
        if (!el) continue;
        const x = retreat ? b.retreatX : b.startX;
        const y = retreat ? b.retreatY : b.startY;
        const px = (x / 100) * safeW;
        const py = (y / 100) * safeH;
        el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%) rotate(-8deg) scale(${b.scale})`;
      }
    };

    useEffect(() => {
      retreatRef.current = retreatForBreathing;
      if (reducedMotion && containerRef.current) {
        applyStaticPositions(
          activeBlueprints,
          containerRef.current.clientWidth || window.innerWidth,
          containerRef.current.clientHeight || window.innerHeight,
          retreatForBreathing
        );
      }
    }, [retreatForBreathing, reducedMotion, activeBlueprints]);

    useEffect(() => {
      const containerEl = containerRef.current;
      if (!containerEl) return;

      let cachedW = Math.max(1, containerEl.clientWidth || window.innerWidth);
      let cachedH = Math.max(1, containerEl.clientHeight || window.innerHeight);
      let cachedOffsetTop = 0;

      const measureContainer = () => {
        cachedW = Math.max(1, containerEl.clientWidth || window.innerWidth);
        cachedH = Math.max(1, containerEl.clientHeight || window.innerHeight);
        // Compute document-relative top once on layout/resize (zero per-pointermove reflows)
        const rect = containerEl.getBoundingClientRect();
        cachedOffsetTop = rect.top + window.scrollY;
      };
      measureContainer();

      if (reducedMotion) {
        applyStaticPositions(activeBlueprints, cachedW, cachedH, retreatRef.current);
        const leadState = leadButterflyRef.current;
        leadState.x = 62;
        leadState.y = 45;
        leadState.vx = 0;
        leadState.cursorActive = false;

        const onReducedResize = () => {
          measureContainer();
          applyStaticPositions(activeBlueprints, cachedW, cachedH, retreatRef.current);
        };
        window.addEventListener('resize', onReducedResize, { passive: true });
        return () => {
          window.removeEventListener('resize', onReducedResize);
        };
      }

      const pointer = {
        x: 62,
        y: 46,
        lastActiveAt: 0,
        hasMoved: false,
      };

      const updatePointerFromClient = (clientX: number, clientY: number) => {
        const localY = clientY + window.scrollY - cachedOffsetTop;
        // Ignore pointer events outside the Hero vertical bounds
        if (localY < 0 || localY > cachedH) return;
        pointer.x = Math.max(4, Math.min(96, (clientX / cachedW) * 100));
        pointer.y = Math.max(10, Math.min(84, (localY / cachedH) * 100));
        pointer.lastActiveAt = performance.now();
        pointer.hasMoved = true;
      };

      const onPointerMove = (e: PointerEvent) => {
        if (e.pointerType !== 'touch' && lifecycleRef.current.isHeroVisible) {
          updatePointerFromClient(e.clientX, e.clientY);
        }
      };

      // React to intentional Hero taps without interfering with scrolling
      const onTouchTap = (e: TouchEvent) => {
        const life = lifecycleRef.current;
        if (!life.isHeroVisible || life.isScrolling || life.isChatOverlayActive) return;
        if (scrollProgressRef.current > 0.35) return;
        const touch = e.touches[0];
        if (!touch) return;
        updatePointerFromClient(touch.clientX, touch.clientY);
      };

      const bodies: ButterflyBody[] = activeBlueprints.map((b) => {
        const existing = bodiesByIdRef.current.get(b.id);
        if (existing) {
          existing.lastTransform = '';
          return existing;
        }
        const created: ButterflyBody = {
          id: b.id,
          x: b.startX,
          y: b.startY,
          vx: 0,
          vy: 0,
          facing: 1,
          smoothTilt: -6,
          hoverTimer: 3.5 + b.phase * 1.4,
          isHovering: false,
          hoverAnchorX: b.startX,
          hoverAnchorY: b.startY,
          noiseSeed: b.phase * 1.7 + Math.random() * 2,
          lastTransform: '',
        };
        bodiesByIdRef.current.set(b.id, created);
        return created;
      });

      const writeBodyTransform = (bp: ButterflyBlueprint, body: ButterflyBody, el: HTMLDivElement, depthBobScale: number) => {
        const px = (body.x / 100) * cachedW;
        const py = (body.y / 100) * cachedH;
        const nextTransform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${body.smoothTilt.toFixed(1)}deg) scale(${(depthBobScale * body.facing).toFixed(3)}, ${depthBobScale.toFixed(3)})`;
        if (nextTransform !== body.lastTransform) {
          body.lastTransform = nextTransform;
          el.style.transform = nextTransform;
        }
      };

      // Paint initial pixel-space transforms immediately so there is never a (0, 0) flash
      for (let idx = 0; idx < activeBlueprints.length; idx++) {
        const el = nodeRefs.current[idx];
        if (el) {
          writeBodyTransform(activeBlueprints[idx], bodies[idx], el, activeBlueprints[idx].scale);
        }
      }

      const handleContainerResize = () => {
        measureContainer();
        for (let idx = 0; idx < activeBlueprints.length; idx++) {
          bodies[idx].lastTransform = '';
          const el = nodeRefs.current[idx];
          if (el) {
            writeBodyTransform(activeBlueprints[idx], bodies[idx], el, activeBlueprints[idx].scale);
          }
        }
      };

      let resizeObserver: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(handleContainerResize);
        resizeObserver.observe(containerEl);
      }

      window.addEventListener('resize', handleContainerResize, { passive: true });
      if (!isMobile) {
        window.addEventListener('pointermove', onPointerMove, { passive: true });
      }
      window.addEventListener('touchstart', onTouchTap, { passive: true });

      let rafId = 0;
      let lastTime = performance.now();
      let lastRenderTime = 0;

      const stopLoop = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      };

      const step = (now: number) => {
        if (!lifecycleRef.current.canRunButterflies) {
          rafId = 0;
          return;
        }

        const frameBudgetMs = minFrameMsRef.current;
        if (frameBudgetMs > 0 && now - lastRenderTime < frameBudgetMs) {
          rafId = requestAnimationFrame(step);
          return;
        }
        lastRenderTime = now;

        const dt = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
        lastTime = now;
        const t = now * 0.001;
        const p = scrollProgressRef.current;
        const isRetreating = retreatRef.current;
        const inUpperRetreat = p > 0.45;

        // Active pointer guidance anywhere across the Hero meadow
        const pointerFresh =
          pointer.hasMoved &&
          now - pointer.lastActiveAt < 7500 &&
          !isRetreating &&
          !inUpperRetreat;

        // Playful figure-eight meadow flight across the hero when pointer is idle
        const autoHeroLeadX = 62 + Math.sin(t * 0.4) * 20 + Math.cos(t * 0.82) * 5;
        const autoHeroLeadY = 46 + Math.sin(t * 0.66) * 8 + Math.cos(t * 1.08) * 2.8;

        for (let idx = 0; idx < activeBlueprints.length; idx++) {
          const bp = activeBlueprints[idx];
          const body = bodies[idx];
          const el = nodeRefs.current[idx];
          if (!el) continue;

          // Organic occasional mid-air hover pauses (disabled while actively following cursor or retreating)
          if (pointerFresh || isRetreating || inUpperRetreat) {
            body.isHovering = false;
          } else {
            body.hoverTimer -= dt;
            if (body.hoverTimer <= 0) {
              if (body.isHovering) {
                body.isHovering = false;
                body.hoverTimer = 5.5 + Math.random() * 5.0;
              } else if (bp.role !== 'lead' || Math.random() < 0.35) {
                body.isHovering = true;
                body.hoverAnchorX = body.x;
                body.hoverAnchorY = body.y;
                body.hoverTimer = 1.4 + Math.random() * 1.6;
              } else {
                body.hoverTimer = 4.2 + Math.random() * 3.0;
              }
            }
          }

          const wanderX =
            Math.cos(t * bp.wanderSpeed + body.noiseSeed) * bp.wanderRadiusX +
            Math.sin(t * bp.wanderSpeed * 1.73 + bp.phase) * (bp.wanderRadiusX * 0.42);
          const wanderY =
            Math.sin(t * bp.wanderSpeed * 1.24 + body.noiseSeed) * bp.wanderRadiusY +
            Math.cos(t * bp.wanderSpeed * 2.05 + bp.phase) * (bp.wanderRadiusY * 0.36);

          let targetX: number;
          let targetY: number;

          if (isRetreating || inUpperRetreat) {
            targetX = bp.retreatX + wanderX * 0.65;
            targetY = bp.retreatY + wanderY * 0.55;
          } else if (body.isHovering) {
            targetX = body.hoverAnchorX + Math.sin(t * 1.9 + bp.phase) * 1.3;
            targetY = body.hoverAnchorY + Math.cos(t * 2.3 + bp.phase) * 1.4;
          } else if (bp.role === 'independent') {
            targetX = bp.startX + wanderX - p * 6;
            targetY = bp.startY + wanderY;
          } else if (pointerFresh) {
            const clampedCursorX = Math.max(4, Math.min(96, pointer.x));
            const clampedCursorY = Math.max(10, Math.min(84, pointer.y));
            const edgeOffsetScaleX =
              clampedCursorX < 10 || clampedCursorX > 90 ? 0.35 : 1;
            targetX = clampedCursorX + bp.followOffsetX * edgeOffsetScaleX + wanderX * 0.62;
            targetY = clampedCursorY + bp.followOffsetY + wanderY * 0.62;
          } else {
            targetX = autoHeroLeadX + bp.followOffsetX * 1.25 + wanderX * 0.72;
            targetY = autoHeroLeadY + bp.followOffsetY * 1.08 + wanderY * 0.72;
          }

          // Keep butterflies comfortably within Hero scene visual boundaries
          targetX = Math.max(4, Math.min(96, targetX));
          targetY = Math.max(10, Math.min(84, targetY));

          const dx = targetX - body.x;
          const dy = targetY - body.y;
          const distSq = dx * dx + dy * dy;

          // Gentle spring acceleration + smooth perpendicular arc for graceful curved flight
          const stiffness = body.isHovering
            ? bp.stiffness * 0.45
            : isRetreating
              ? bp.stiffness * 0.52
              : bp.stiffness;
          const curveStrength =
            distSq > 12.25 && !isRetreating && !body.isHovering
              ? Math.sin(t * 1.85 + bp.phase) * 0.28
              : 0;
          const perpX = curveStrength !== 0 ? -dy * curveStrength : 0;
          const perpY = curveStrength !== 0 ? dx * curveStrength : 0;

          const ax = (dx + perpX) * stiffness;
          const ay = (dy + perpY) * stiffness;

          const effectiveDamping = body.isHovering ? bp.damping * 1.45 : bp.damping;
          const dampFactor = Math.exp(-effectiveDamping * dt);
          body.vx = (body.vx + ax * dt) * dampFactor;
          body.vy = (body.vy + ay * dt) * dampFactor;

          const maxSpeed = body.isHovering
            ? 8
            : isRetreating
              ? 20
              : bp.role === 'lead'
                ? 40
                : bp.depth === 'distant'
                  ? 22
                  : 33;
          const speedSq = body.vx * body.vx + body.vy * body.vy;
          if (speedSq > maxSpeed * maxSpeed) {
            const invScale = maxSpeed / Math.sqrt(speedSq);
            body.vx *= invScale;
            body.vy *= invScale;
          }

          body.x = Math.max(2, Math.min(98, body.x + body.vx * dt));
          body.y = Math.max(8, Math.min(88, body.y + body.vy * dt));

          // Velocity-hysteresis facing prevents rapid left/right flickering
          if (body.vx < -3.8) {
            body.facing = -1;
          } else if (body.vx > 3.8) {
            body.facing = 1;
          }

          const rawTilt = Math.max(
            -24,
            Math.min(24, body.vx * 1.05 + Math.sin(t * 2.1 + bp.phase) * 5.2)
          );
          body.smoothTilt += (rawTilt - body.smoothTilt) * Math.min(1, dt * 8.5);

          const depthBobScale =
            bp.scale * (1 + Math.sin(t * 1.4 + bp.phase) * (bp.depth === 'foreground' ? 0.035 : 0.02));

          writeBodyTransform(bp, body, el, depthBobScale);

          if (bp.role === 'lead') {
            const leadState = leadButterflyRef.current;
            leadState.x = body.x;
            leadState.y = body.y;
            leadState.vx = body.vx;
            leadState.cursorActive = pointerFresh;
          }
        }

        rafId = requestAnimationFrame(step);
      };

      const startLoop = () => {
        if (rafId || !lifecycleRef.current.canRunButterflies) return;
        lastTime = performance.now();
        lastRenderTime = 0;
        rafId = requestAnimationFrame(step);
      };

      const unsubscribeLifecycle = subscribeLifecycle((snapshot) => {
        if (snapshot.canRunButterflies) {
          startLoop();
        } else {
          stopLoop();
        }
      });

      startLoop();

      return () => {
        unsubscribeLifecycle();
        stopLoop();
        resizeObserver?.disconnect();
        window.removeEventListener('resize', handleContainerResize);
        if (!isMobile) {
          window.removeEventListener('pointermove', onPointerMove);
        }
        window.removeEventListener('touchstart', onTouchTap);
      };
    }, [
      reducedMotion,
      scrollProgressRef,
      leadButterflyRef,
      activeBlueprints,
      isMobile,
      lifecycleRef,
      subscribeLifecycle,
    ]);

    const isVisuallyHidden = !introReady || !isHeroVisible;
    const isPausedContainer = !isHeroVisible || isOverlayActive;
    const promoteLayer = performanceProfile === 'high' && !isMobile;

    return (
      <div
        ref={containerRef}
        className={`pointer-events-none absolute inset-0 z-0 overflow-hidden transition-opacity duration-500 ${
          isPausedContainer ? 'animations-paused' : ''
        }`}
        style={{
          opacity: isVisuallyHidden ? 0 : retreatForBreathing ? 0.62 : 0.98,
          visibility: isHeroVisible ? 'visible' : 'hidden',
        }}
        aria-hidden="true"
      >
        {activeBlueprints.map((b, idx) => (
          <div
            key={b.id}
            ref={(el) => {
              nodeRefs.current[idx] = el;
            }}
            className={`absolute left-0 top-0 ${promoteLayer ? 'will-change-transform' : ''}`}
            style={{
              opacity: b.opacity,
            }}
          >
            <svg width="42" height="34" viewBox="0 0 42 34" className="overflow-visible">
              <g
                className={`storybook-decorative-anim ${
                  b.depth === 'distant' ? 'animate-wing-flutter-glide' : 'animate-wing-flutter'
                }`}
                style={{
                  animationDuration: `${b.wingDurationSec}s`,
                  animationDelay: `${b.id * 0.13}s`,
                }}
              >
                {/* Left upper & lower wings */}
                <path
                  d="M20 17 C13 6, 2 7, 4 16 C6 21, 14 20, 20 18 Z"
                  fill={b.wingColor}
                  stroke="#4A3D35"
                  strokeWidth={b.depth === 'distant' ? '0.75' : '0.9'}
                  opacity="0.94"
                />
                <path
                  d="M20 18 C13 20, 7 26, 12 29 C16 31, 19 25, 20 19 Z"
                  fill={b.wingColor}
                  stroke="#4A3D35"
                  strokeWidth={b.depth === 'distant' ? '0.7' : '0.85'}
                  opacity="0.86"
                />
                <circle cx="10.5" cy="14" r="2.2" fill={b.accentColor} opacity="0.84" />
                {b.depth === 'foreground' && (
                  <path
                    d="M16.5 14.5 C12.5 10.5, 7.5 11.2, 6.8 14.4"
                    fill="none"
                    stroke="#FFFBF3"
                    strokeWidth="0.95"
                    strokeLinecap="round"
                    opacity="0.62"
                  />
                )}

                {/* Right upper & lower wings */}
                <path
                  d="M22 17 C29 6, 40 7, 38 16 C36 21, 28 20, 22 18 Z"
                  fill={b.wingColor}
                  stroke="#4A3D35"
                  strokeWidth={b.depth === 'distant' ? '0.75' : '0.9'}
                  opacity="0.94"
                />
                <path
                  d="M22 18 C29 20, 35 26, 30 29 C26 31, 23 25, 22 19 Z"
                  fill={b.wingColor}
                  stroke="#4A3D35"
                  strokeWidth={b.depth === 'distant' ? '0.7' : '0.85'}
                  opacity="0.86"
                />
                <circle cx="31.5" cy="14" r="2.2" fill={b.accentColor} opacity="0.84" />
                {b.depth === 'foreground' && (
                  <path
                    d="M25.5 14.5 C29.5 10.5, 34.5 11.2, 35.2 14.4"
                    fill="none"
                    stroke="#FFFBF3"
                    strokeWidth="0.95"
                    strokeLinecap="round"
                    opacity="0.62"
                  />
                )}
              </g>

              <path d="M21 12 L21 24" stroke="#3C312B" strokeWidth="1.6" strokeLinecap="round" />
              <path
                d="M20.5 12 Q18 7.5 16.2 7.5 M21.5 12 Q24 7.5 25.8 7.5"
                stroke="#3C312B"
                strokeWidth="0.85"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </div>
        ))}
      </div>
    );
  }
);
InteractiveButterflies.displayName = 'InteractiveButterflies';
