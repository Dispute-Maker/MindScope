import React, { useEffect, useRef } from 'react';

export interface LeadButterflyState {
  x: number; // viewport % (0..100)
  y: number; // viewport % (0..100)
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

const MOBILE_BUTTERFLY_BLUEPRINTS: ButterflyBlueprint[] = BUTTERFLY_BLUEPRINTS.slice(0, 3);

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
  /** True while slow breathing is active/paused so butterflies drift away gently for calm focus */
  retreatForBreathing: boolean;
  reducedMotion: boolean;
  /** Narrow mobile viewport renders 3 curated butterflies instead of 5 for crisp performance */
  isMobile?: boolean;
  /** Suspends rAF physics & wing flutter when covered by a mobile overlay or off-hero */
  isSuspended?: boolean;
  /** Ref tracking active mobile touch scrolling so butterfly physics pause smoothly mid-scroll */
  isMobileScrollingRef?: React.MutableRefObject<boolean>;
  /** Subscribe to mobile scroll start/stop transitions to suspend & resume without resetting state */
  subscribeMobileScrolling?: (listener: (isScrolling: boolean) => void) => () => void;
}

/**
 * Interactive hand-painted butterflies powered by a smooth, zero-React-thrashing physics loop.
 * - Curved organic flight paths with velocity-hysteresis direction changes (zero flicker)
 * - Occasional gentle mid-air hover pauses before gliding gracefully onward
 * - Subtle foreground vs distant depth separation (scale, opacity, sunlit highlights, wing cadence)
 * - Visibility-aware, viewport-aware & mobile-scroll-aware rAF loop that pauses cleanly and resumes in place
 */
export const InteractiveButterflies: React.FC<InteractiveButterfliesProps> = React.memo(
  ({
    scrollProgressRef,
    leadButterflyRef,
    introReady,
    retreatForBreathing,
    reducedMotion,
    isMobile = false,
    isSuspended = false,
    isMobileScrollingRef,
    subscribeMobileScrolling,
  }) => {
    const activeBlueprints = isMobile ? MOBILE_BUTTERFLY_BLUEPRINTS : BUTTERFLY_BLUEPRINTS;
    const nodeRefs = useRef<(HTMLDivElement | null)[]>([]);
    const retreatRef = useRef(retreatForBreathing);
    // Persist simulated body state across pause/resume cycles so butterflies resume naturally in place
    const bodiesByIdRef = useRef<Map<number, ButterflyBody>>(new Map());

    useEffect(() => {
      retreatRef.current = retreatForBreathing;
      if (reducedMotion) {
        activeBlueprints.forEach((b, idx) => {
          const el = nodeRefs.current[idx];
          if (!el) return;
          const x = retreatForBreathing ? b.retreatX : b.startX;
          const y = retreatForBreathing ? b.retreatY : b.startY;
          el.style.transform = `translate3d(${x}vw, ${y}vh, 0) translate(-50%, -50%) rotate(-8deg) scale(${b.scale})`;
        });
      }
    }, [retreatForBreathing, reducedMotion, activeBlueprints]);

    useEffect(() => {
      if (reducedMotion) {
        activeBlueprints.forEach((b, idx) => {
          const el = nodeRefs.current[idx];
          if (!el) return;
          const x = retreatRef.current ? b.retreatX : b.startX;
          const y = retreatRef.current ? b.retreatY : b.startY;
          el.style.transform = `translate3d(${x}vw, ${y}vh, 0) translate(-50%, -50%) rotate(-8deg) scale(${b.scale})`;
        });
        const leadState = leadButterflyRef.current;
        leadState.x = 62;
        leadState.y = 45;
        leadState.vx = 0;
        leadState.cursorActive = false;
        return;
      }

      if (isSuspended) {
        return;
      }

      const pointer = {
        x: 62,
        y: 46,
        lastActiveAt: 0,
        hasMoved: false,
      };

      let cachedVw = Math.max(1, window.innerWidth);
      let cachedVh = Math.max(1, window.innerHeight);

      const onResize = () => {
        cachedVw = Math.max(1, window.innerWidth);
        cachedVh = Math.max(1, window.innerHeight);
      };

      const updatePointerFromClient = (clientX: number, clientY: number) => {
        pointer.x = Math.max(0, Math.min(100, (clientX / cachedVw) * 100));
        pointer.y = Math.max(0, Math.min(100, (clientY / cachedVh) * 100));
        pointer.lastActiveAt = performance.now();
        pointer.hasMoved = true;
      };

      const onPointerMove = (e: PointerEvent) => {
        if (e.pointerType !== 'touch') {
          updatePointerFromClient(e.clientX, e.clientY);
        }
      };

      // React to intentional taps without hijacking continuous mobile scroll frames
      const onTouchTap = (e: TouchEvent) => {
        if (scrollProgressRef.current > 0.2) return;
        if (isMobile && isMobileScrollingRef?.current) return;
        const touch = e.touches[0];
        if (!touch) return;
        updatePointerFromClient(touch.clientX, touch.clientY);
      };

      window.addEventListener('resize', onResize, { passive: true });
      if (!isMobile) {
        window.addEventListener('pointermove', onPointerMove, { passive: true });
      }
      window.addEventListener('touchstart', onTouchTap, { passive: true });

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

      let rafId = 0;
      let lastTime = performance.now();
      let lastRenderTime = 0;
      // On mobile viewports, pace butterfly physics smoothly (~33fps) to leave generous touch/scroll headroom
      const minFrameMs = isMobile ? 30 : 0;

      const step = (now: number) => {
        if (document.hidden || (isMobile && isMobileScrollingRef?.current)) {
          rafId = 0;
          return;
        }

        if (minFrameMs > 0 && now - lastRenderTime < minFrameMs) {
          rafId = requestAnimationFrame(step);
          return;
        }
        lastRenderTime = now;

        const dt = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
        lastTime = now;
        const t = now * 0.001;
        const p = scrollProgressRef.current;
        const isRetreating = retreatRef.current;
        const inQuestionnaire = p > 0.35;

        // Active pointer guidance anywhere across the entire Hero (0% left -> 100% right)
        const pointerFresh =
          pointer.hasMoved &&
          now - pointer.lastActiveAt < 7500 &&
          !isRetreating &&
          !inQuestionnaire;

        // Playful figure-eight meadow flight across the hero when pointer is idle
        const autoHeroLeadX = 62 + Math.sin(t * 0.4) * 20 + Math.cos(t * 0.82) * 5;
        const autoHeroLeadY = 46 + Math.sin(t * 0.66) * 8 + Math.cos(t * 1.08) * 2.8;

        for (let idx = 0; idx < activeBlueprints.length; idx++) {
          const bp = activeBlueprints[idx];
          const body = bodies[idx];
          const el = nodeRefs.current[idx];
          if (!el) continue;

          // Organic occasional mid-air hover pauses (disabled while actively following cursor or retreating)
          if (pointerFresh || isRetreating || inQuestionnaire) {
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

          if (isRetreating || inQuestionnaire) {
            targetX = bp.retreatX + wanderX * 0.65;
            targetY = bp.retreatY + wanderY * 0.55;
          } else if (body.isHovering) {
            // Dreamy mid-air hover with gentle buoyant figure-8 micro-drift
            targetX = body.hoverAnchorX + Math.sin(t * 1.9 + bp.phase) * 1.3;
            targetY = body.hoverAnchorY + Math.cos(t * 2.3 + bp.phase) * 1.4;
          } else if (bp.role === 'independent') {
            targetX = bp.startX + wanderX - p * 6;
            targetY = bp.startY + wanderY;
          } else if (pointerFresh) {
            const clampedCursorX = Math.max(2, Math.min(98, pointer.x));
            const clampedCursorY = Math.max(8, Math.min(84, pointer.y));

            const edgeOffsetScaleX =
              clampedCursorX < 10 ? 0.35 : clampedCursorX > 90 ? 0.35 : 1;
            targetX = clampedCursorX + bp.followOffsetX * edgeOffsetScaleX + wanderX * 0.62;
            targetY = clampedCursorY + bp.followOffsetY + wanderY * 0.62;
          } else {
            targetX = autoHeroLeadX + bp.followOffsetX * 1.25 + wanderX * 0.72;
            targetY = autoHeroLeadY + bp.followOffsetY * 1.08 + wanderY * 0.72;
          }

          targetX = Math.max(2, Math.min(98, targetX));
          targetY = Math.max(6, Math.min(86, targetY));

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

          body.x += body.vx * dt;
          body.y += body.vy * dt;

          // Velocity-hysteresis facing prevents any rapid left/right flickering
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

          // Subtle depth breathing scale modulation as butterflies bank smoothly through space
          const depthBobScale =
            bp.scale * (1 + Math.sin(t * 1.4 + bp.phase) * (bp.depth === 'foreground' ? 0.035 : 0.02));

          const nextTransform = `translate3d(${body.x.toFixed(2)}vw, ${body.y.toFixed(2)}vh, 0) translate(-50%, -50%) rotate(${body.smoothTilt.toFixed(1)}deg) scale(${(depthBobScale * body.facing).toFixed(3)}, ${depthBobScale.toFixed(3)})`;
          if (nextTransform !== body.lastTransform) {
            body.lastTransform = nextTransform;
            el.style.transform = nextTransform;
          }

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

      const stopLoop = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      };

      const startLoop = () => {
        if (rafId || document.hidden || (isMobile && isMobileScrollingRef?.current)) return;
        lastTime = performance.now();
        lastRenderTime = 0;
        rafId = requestAnimationFrame(step);
      };

      const handleVisibility = () => {
        if (document.hidden) {
          stopLoop();
        } else {
          startLoop();
        }
      };

      const unsubscribeScrollActivity =
        isMobile && subscribeMobileScrolling
          ? subscribeMobileScrolling((scrolling) => {
              if (scrolling) {
                stopLoop();
              } else {
                startLoop();
              }
            })
          : undefined;

      document.addEventListener('visibilitychange', handleVisibility);
      startLoop();

      return () => {
        unsubscribeScrollActivity?.();
        document.removeEventListener('visibilitychange', handleVisibility);
        stopLoop();
        window.removeEventListener('resize', onResize);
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
      isSuspended,
      isMobileScrollingRef,
      subscribeMobileScrolling,
    ]);

    return (
      <div
        className={`pointer-events-none fixed inset-0 z-[35] overflow-hidden transition-opacity duration-700 ${
          isSuspended ? 'animations-paused' : ''
        }`}
        style={{
          opacity: introReady ? (isSuspended ? 0.28 : retreatForBreathing ? 0.62 : 0.98) : 0,
        }}
        aria-hidden="true"
      >
        {activeBlueprints.map((b, idx) => (
          <div
            key={b.id}
            ref={(el) => {
              nodeRefs.current[idx] = el;
            }}
            className="absolute left-0 top-0 will-change-transform"
            style={{
              opacity: b.opacity,
              transform: `translate3d(${b.startX}vw, ${b.startY}vh, 0) translate(-50%, -50%) scale(${b.scale})`,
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
