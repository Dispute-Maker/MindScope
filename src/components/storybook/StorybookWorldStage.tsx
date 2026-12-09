import React, { useCallback, useEffect, useRef, useState } from 'react';
import { WatercolorDefs } from './WatercolorDefs';
import {
  StorybookGirl,
  StorybookPuppy,
  type GirlPose,
  type PuppyPose,
} from './Characters';
import {
  BlossomTree,
  CanopyFloweringTree,
  DistantSkyBirds,
  HillsideVillage,
  PathsideVegetation,
  WatercolorClouds,
  WildflowerMeadowLayer,
} from './NatureElements';
import { ThoughtBubble } from './ThoughtBubble';
import { BreathingCountdownBubble } from './BreathingCountdownBubble';
import type { LeadButterflyState } from './InteractiveButterflies';
import type {
  ClosingStage,
  SlowBreathPhase,
  SlowBreathStatus,
} from '../../hooks/useSlowBreathing';
import type { PerformanceBudget } from '../../hooks/useAdaptivePerformance';
import type {
  AnimationLifecycleListener,
  AnimationLifecycleSnapshot,
} from '../../hooks/useMobileAnimationManager';

interface SlowBreathingStageSnapshot {
  status: SlowBreathStatus;
  phase: SlowBreathPhase;
  closingStage: ClosingStage;
  showCompletionMessage: boolean;
  phaseProgress: number;
  secondsLeft: number;
}

export type ScrollThoughtZone = 'top' | 'mid' | 'tree' | 'settled' | 'bottom';

interface StorybookWorldStageProps {
  scrollProgressRef: React.MutableRefObject<number>;
  scrollSubscriberRef: React.MutableRefObject<((p: number) => void) | null>;
  scrollZone: ScrollThoughtZone;
  leadButterflyRef: React.MutableRefObject<LeadButterflyState>;
  introPhase: number;
  slowBreathing: SlowBreathingStageSnapshot;
  onBreathingSpotReached: () => void;
  onOpenChat: () => void;
  isChatOpen: boolean;
  isMobile: boolean;
  isBackgroundSuspended: boolean;
  reducedMotion: boolean;
  performanceBudget: PerformanceBudget;
  lifecycleRef: React.MutableRefObject<AnimationLifecycleSnapshot>;
  subscribeLifecycle: (listener: AnimationLifecycleListener) => () => void;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

const MOBILE_STAGE_VH_UNIT =
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  CSS.supports('height', '100lvh')
    ? 'lvh'
    : 'vh';

/**
 * Computes safe horizontal max vw coordinates on desktop so Khushi and her puppy
 * stay visibly in the open area to the left of the floating CompanionChatWindow
 * (sm:right-6 sm:w-[min(400px,calc(100vw-3rem))]) ONLY while chat is open.
 */
function getDesktopChatSafeBounds(vw: number): {
  maxGirlX: number;
  maxPuppyX: number;
} {
  const safeVw = Math.max(1, vw);
  const chatWidthPx = Math.min(400, Math.max(0, safeVw - 48));
  const chatLeftPx = safeVw - 24 - chatWidthPx;
  const girlHalfPx = Math.max(52, Math.min(83, safeVw * 0.056));
  const puppyHalfPx = Math.max(37, Math.min(60, safeVw * 0.04));

  return {
    maxGirlX: Math.max(18, ((chatLeftPx - girlHalfPx - 24) / safeVw) * 100),
    maxPuppyX: Math.max(14, ((chatLeftPx - puppyHalfPx - 20) / safeVw) * 100),
  };
}

const SKY_PETALS = [
  { x: 110, y: 80, r: 3.2, c: '#F8F4EE', d: 0 },
  { x: 240, y: 120, r: 2.8, c: '#E6B2AA', d: 1.2 },
  { x: 380, y: 65, r: 3.4, c: '#FBF7F2', d: 2.5 },
  { x: 520, y: 145, r: 2.6, c: '#C6D4DB', d: 0.7 },
  { x: 670, y: 92, r: 3.0, c: '#E8BBB4', d: 3.1 },
  { x: 820, y: 135, r: 2.8, c: '#F9F4ED', d: 1.8 },
  { x: 960, y: 78, r: 3.5, c: '#E3A79F', d: 4.0 },
  { x: 1110, y: 118, r: 2.9, c: '#FBF6F0', d: 2.2 },
  { x: 1265, y: 88, r: 3.3, c: '#E8B7B0', d: 0.9 },
  { x: 460, y: 210, r: 2.4, c: '#E9C9A0', d: 3.5 },
  { x: 890, y: 205, r: 2.6, c: '#E5B2AB', d: 1.5 },
  { x: 1350, y: 168, r: 2.8, c: '#F8F3EC', d: 2.8 },
];

const MOBILE_SKY_PETALS = SKY_PETALS.filter((_, idx) => idx % 2 === 0);

const HERO_CHASE_THOUGHTS = [
  'Look how pretty! 🌸',
  'Wait for me! 🦋',
  'Puppy, look over there!',
  "I wonder where they're going? 💭",
];

const HERO_FALLING_PETALS = [
  { left: '8%', sizeW: 7, sizeH: 4.5, color: '#E8A49B', dur: 14.5, delay: 0.5, dir: 'right', mobileHide: false },
  { left: '22%', sizeW: 6, sizeH: 4, color: '#FFF7F0', dur: 17.2, delay: 4.2, dir: 'left', mobileHide: true },
  { left: '46%', sizeW: 6.5, sizeH: 4, color: '#E3978E', dur: 15.8, delay: 8.6, dir: 'right', mobileHide: true },
  { left: '66%', sizeW: 7.5, sizeH: 5, color: '#FCF4EC', dur: 13.6, delay: 1.8, dir: 'left', mobileHide: false },
  { left: '78%', sizeW: 6.5, sizeH: 4.5, color: '#EAACA4', dur: 16.4, delay: 6.1, dir: 'right', mobileHide: false },
  { left: '91%', sizeW: 7, sizeH: 4.5, color: '#D98C83', dur: 14.9, delay: 10.4, dir: 'left', mobileHide: true },
] as const;

const MOBILE_HERO_FALLING_PETALS = HERO_FALLING_PETALS.filter((p) => !p.mobileHide);

const SUNLIT_MOTES = [
  { left: '18%', top: '58%', size: 4, delay: 0.4, dur: 9.2, mobileHide: true },
  { left: '42%', top: '64%', size: 3.5, delay: 2.8, dur: 11.4, mobileHide: true },
  { left: '62%', top: '54%', size: 4.5, delay: 1.2, dur: 8.8, mobileHide: false },
  { left: '74%', top: '66%', size: 3.5, delay: 4.5, dur: 10.6, mobileHide: false },
  { left: '86%', top: '52%', size: 4, delay: 3.1, dur: 9.8, mobileHide: true },
] as const;

const MOBILE_SUNLIT_MOTES = SUNLIT_MOTES.filter((m) => !m.mobileHide);

const SKY_GRADIENTS = [
  'radial-gradient(ellipse 64% 44% at 22% 20%, rgba(255, 248, 218, 0.62) 0%, rgba(255, 244, 210, 0.16) 44%, rgba(255, 248, 224, 0) 74%), linear-gradient(180deg, #A3CBE0 0%, #E1ECE9 49%, #FBEED8 100%)',
  'radial-gradient(ellipse 64% 44% at 22% 20%, rgba(255, 248, 218, 0.62) 0%, rgba(255, 244, 210, 0.16) 44%, rgba(255, 248, 224, 0) 74%), linear-gradient(180deg, #BCC6DD 0%, #F3E2D8 49%, #FBEED8 100%)',
  'radial-gradient(ellipse 64% 44% at 22% 20%, rgba(255, 248, 218, 0.62) 0%, rgba(255, 244, 210, 0.16) 44%, rgba(255, 248, 224, 0) 74%), linear-gradient(180deg, #C5B8D8 0%, #F3D7CC 49%, #FCE5CE 100%)',
] as const;

interface PanoramicBackdropProps {
  scrollProgressRef: React.MutableRefObject<number>;
  backdropApplyRef: React.MutableRefObject<((p: number) => void) | null>;
  breatheGlow: number;
  reducedMotion: boolean;
  performanceBudget: PerformanceBudget;
}

/**
 * Memoized hand-painted panoramic countryside background.
 * Scroll parallax & canopy arrival are applied directly to SVG <g> DOM nodes via refs
 * with exact per-attribute diff caching, eliminating redundant SVG invalidations and
 * 100% of scroll-triggered React re-renders across the entire landscape.
 */
const PanoramicBackdrop = React.memo<PanoramicBackdropProps>(
  ({ scrollProgressRef, backdropApplyRef, breatheGlow, reducedMotion, performanceBudget }) => {
    const skyDivRef = useRef<HTMLDivElement | null>(null);
    const sunGroupRef = useRef<SVGGElement | null>(null);
    const sunCircleRef = useRef<SVGCircleElement | null>(null);
    const mountainsRef = useRef<SVGGElement | null>(null);
    const hillsRef = useRef<SVGGElement | null>(null);
    const villageGroupRef = useRef<SVGGElement | null>(null);
    const treesRef = useRef<SVGGElement | null>(null);
    const meadowRef = useRef<SVGGElement | null>(null);
    const canopyGroupRef = useRef<SVGGElement | null>(null);
    const foregroundFlowersRef = useRef<SVGGElement | null>(null);
    const bloomFlowersRef = useRef<SVGGElement | null>(null);
    const lastSkyTierRef = useRef<number>(0);
    const breatheGlowRef = useRef(breatheGlow);
    breatheGlowRef.current = breatheGlow;
    const enableParallaxRef = useRef(performanceBudget.enableParallax);
    enableParallaxRef.current = performanceBudget.enableParallax;

    const lastAttrRef = useRef({
      sunT: 'translate(0.0, 0.0)',
      sunR: '',
      sunOpacity: '',
      mountainsT: 'translate(0.0, 0)',
      mountainsO: '1.000',
      hillsT: 'translate(0.0, 0)',
      villageO: '0.960',
      treesT: 'translate(0.0, 0)',
      treesO: '1.000',
      meadowT: 'translate(0.0, 0)',
      canopyO: '0.000',
      fgFlowersT: 'translate(0.0, 0)',
      bloomT: 'translate(26.0, 16)',
      bloomO: '0.000',
    });

    const applyScrollVisuals = useCallback((rawP: number) => {
      // On mobile (enableParallax === false), lock the painted countryside cleanly at p = 0
      // so scrolling performs zero SVG attribute mutations and never shifts alignment.
      const p = enableParallaxRef.current ? clamp01(rawP) : 0;
      const cache = lastAttrRef.current;

      const scrollCanopy = smoothstep(0.2, 0.78, p);
      const villageFade = 1 - smoothstep(0.18, 0.66, p) * 0.85;
      const meadowBloom = smoothstep(0.16, 0.62, p);
      const eveningWarmth = smoothstep(0.45, 0.96, p);

      const mountainShiftX = -p * 42;
      const hillShiftX = -p * 110;
      const foregroundShiftX = -p * 165;

      const skyTier = eveningWarmth > 0.25 ? 2 : meadowBloom > 0.35 ? 1 : 0;
      if (skyDivRef.current && skyTier !== lastSkyTierRef.current) {
        lastSkyTierRef.current = skyTier;
        skyDivRef.current.style.background = SKY_GRADIENTS[skyTier];
      }

      if (sunGroupRef.current) {
        const sunDx = (lerp(290, 920, scrollCanopy) - 290).toFixed(1);
        const sunDy = (lerp(175, 225, scrollCanopy) - 175).toFixed(1);
        const sunT = `translate(${sunDx}, ${sunDy})`;
        if (sunT !== cache.sunT) {
          cache.sunT = sunT;
          sunGroupRef.current.setAttribute('transform', sunT);
        }
      }

      if (sunCircleRef.current) {
        const glow = breatheGlowRef.current;
        const sunR = (lerp(280, 355, scrollCanopy) + glow * 36).toFixed(1);
        if (sunR !== cache.sunR) {
          cache.sunR = sunR;
          sunCircleRef.current.setAttribute('r', sunR);
        }
      }

      if (mountainsRef.current) {
        const mountainsT = `translate(${mountainShiftX.toFixed(1)}, 0)`;
        const mountainsO = (1 - scrollCanopy * 0.28).toFixed(3);
        if (mountainsT !== cache.mountainsT) {
          cache.mountainsT = mountainsT;
          mountainsRef.current.setAttribute('transform', mountainsT);
        }
        if (mountainsO !== cache.mountainsO) {
          cache.mountainsO = mountainsO;
          mountainsRef.current.setAttribute('opacity', mountainsO);
        }
      }

      if (hillsRef.current) {
        const hillsT = `translate(${(hillShiftX * 0.55).toFixed(1)}, 0)`;
        if (hillsT !== cache.hillsT) {
          cache.hillsT = hillsT;
          hillsRef.current.setAttribute('transform', hillsT);
        }
      }

      if (villageGroupRef.current) {
        const villageO = (villageFade * 0.96).toFixed(3);
        if (villageO !== cache.villageO) {
          cache.villageO = villageO;
          villageGroupRef.current.setAttribute('opacity', villageO);
        }
      }

      if (treesRef.current) {
        const treesT = `translate(${(hillShiftX * 0.72).toFixed(1)}, 0)`;
        const treesO = (1 - scrollCanopy * 0.25).toFixed(3);
        if (treesT !== cache.treesT) {
          cache.treesT = treesT;
          treesRef.current.setAttribute('transform', treesT);
        }
        if (treesO !== cache.treesO) {
          cache.treesO = treesO;
          treesRef.current.setAttribute('opacity', treesO);
        }
      }

      if (meadowRef.current) {
        const meadowT = `translate(${(foregroundShiftX * 0.25).toFixed(1)}, 0)`;
        if (meadowT !== cache.meadowT) {
          cache.meadowT = meadowT;
          meadowRef.current.setAttribute('transform', meadowT);
        }
      }

      if (canopyGroupRef.current) {
        const canopyO = scrollCanopy.toFixed(3);
        if (canopyO !== cache.canopyO) {
          cache.canopyO = canopyO;
          canopyGroupRef.current.setAttribute('opacity', canopyO);
        }
      }

      if (foregroundFlowersRef.current) {
        const fgFlowersT = `translate(${(foregroundShiftX * 0.16).toFixed(1)}, 0)`;
        if (fgFlowersT !== cache.fgFlowersT) {
          cache.fgFlowersT = fgFlowersT;
          foregroundFlowersRef.current.setAttribute('transform', fgFlowersT);
        }
      }

      if (bloomFlowersRef.current) {
        const bloomT = `translate(${(foregroundShiftX * 0.08 + 26).toFixed(1)}, 16)`;
        const bloomO = (meadowBloom * 0.72).toFixed(3);
        if (bloomT !== cache.bloomT) {
          cache.bloomT = bloomT;
          bloomFlowersRef.current.setAttribute('transform', bloomT);
        }
        if (bloomO !== cache.bloomO) {
          cache.bloomO = bloomO;
          bloomFlowersRef.current.setAttribute('opacity', bloomO);
        }
      }
    }, []);

    useEffect(() => {
      backdropApplyRef.current = applyScrollVisuals;
      applyScrollVisuals(scrollProgressRef.current);
      return () => {
        if (backdropApplyRef.current === applyScrollVisuals) {
          backdropApplyRef.current = null;
        }
      };
    }, [applyScrollVisuals, backdropApplyRef, scrollProgressRef, performanceBudget.enableParallax]);

    useEffect(() => {
      if (sunCircleRef.current) {
        const scrollCanopy = enableParallaxRef.current
          ? smoothstep(0.2, 0.78, scrollProgressRef.current)
          : 0;
        const sunR = (lerp(280, 355, scrollCanopy) + breatheGlow * 36).toFixed(1);
        const sunOpacity = (0.78 + breatheGlow * 0.14).toFixed(3);
        const cache = lastAttrRef.current;
        if (sunR !== cache.sunR) {
          cache.sunR = sunR;
          sunCircleRef.current.setAttribute('r', sunR);
        }
        if (sunOpacity !== cache.sunOpacity) {
          cache.sunOpacity = sunOpacity;
          sunCircleRef.current.setAttribute('opacity', sunOpacity);
        }
      }
    }, [breatheGlow, scrollProgressRef, performanceBudget.enableParallax]);

    const animateSecondaryDetails = !reducedMotion && performanceBudget.animateSecondaryDetails;
    const animatePrimaryTrees = !reducedMotion && performanceBudget.animateTreeSway;
    const animateMeadow = !reducedMotion && performanceBudget.animateMeadowWaves;
    const animateSunShimmer = !reducedMotion && performanceBudget.animateAmbientSunlight;
    const compactLandscape = performanceBudget.compactLandscape;

    return (
      <>
        {/* Living atmospheric watercolor sky wash with subtle warm upper-left morning sunlight */}
        <div
          ref={skyDivRef}
          className="absolute inset-0 transition-colors duration-700"
          style={{ background: SKY_GRADIENTS[0] }}
        />

        {/* Main panoramic storybook canvas — preserves the exact Hero countryside artwork */}
        <svg
          viewBox="0 0 1440 860"
          preserveAspectRatio="xMidYMax slice"
          className="absolute inset-0 h-full w-full"
          style={{ contain: 'layout paint' }}
        >
          <WatercolorDefs />

          {/* Soft morning / sanctuary sunlight: outer <g> handles scroll translation, inner <g> handles optional CSS shimmer so transforms & opacity never collide */}
          <g ref={sunGroupRef} transform="translate(0.0, 0.0)">
            <g className={animateSunShimmer ? 'animate-ambient-sunlight' : undefined}>
              <circle
                ref={sunCircleRef}
                cx="290"
                cy="175"
                r={280 + breatheGlow * 36}
                fill="url(#sunlight-glow)"
                opacity={0.78 + breatheGlow * 0.14}
              />
            </g>
          </g>

          {/* Slowly drifting soft watercolor sky clouds */}
          <WatercolorClouds
            reducedMotion={reducedMotion || !performanceBudget.animateSkyClouds}
            compact={compactLandscape}
          />

          {/* Delicate floating painted petals in the sky */}
          <g opacity={0.82}>
            {(compactLandscape ? MOBILE_SKY_PETALS : SKY_PETALS).map((dot, idx) => (
              <circle
                key={idx}
                cx={dot.x}
                cy={dot.y}
                r={dot.r}
                fill={dot.c}
                opacity={0.75}
              />
            ))}
          </g>

          {/* Occasional distant storybook birds gliding across the far hills */}
          <DistantSkyBirds
            reducedMotion={reducedMotion || !performanceBudget.animateSkyBirds}
            compact={compactLandscape}
          />

          {/* LAYER 1: Distant misty pale-blue mountain ridge with sunlit crest & valley mist */}
          <g ref={mountainsRef} transform="translate(0, 0)" opacity={1}>
            <path
              d="M-120 435 C120 400, 310 328, 520 278 C640 248, 760 226, 865 245 C1015 272, 1180 356, 1580 380 L1580 540 L-120 540 Z"
              fill="url(#distant-mountain-wash)"
            />
            <path
              d="M210 364 C350 320, 490 282, 650 248 C745 229, 825 236, 910 256"
              fill="none"
              stroke="#FFF8E2"
              strokeWidth="4.8"
              strokeLinecap="round"
              opacity="0.54"
            />
            <path
              d="M840 375 C1040 318, 1245 278, 1590 315 L1590 540 L840 540 Z"
              fill="url(#distant-ridge-right)"
            />
            <rect x="-120" y="335" width="1740" height="120" fill="url(#valley-mist-wash)" />
          </g>

          {/* LAYER 2: Rolling countryside hills + quaint hillside village cottages */}
          <g ref={hillsRef} transform="translate(0, 0)">
            <path
              d="M-160 470 C140 398, 390 368, 665 362 C920 356, 1150 408, 1620 448 L1620 720 L-160 720 Z"
              fill="url(#mid-hill-wash)"
            />
            <path
              d="M-140 468 C145 397, 392 368, 665 362 C915 357, 1145 408, 1595 446"
              fill="none"
              stroke="#E9ECAA"
              strokeWidth="4"
              strokeLinecap="round"
              opacity="0.46"
            />
            <g>
              <ellipse cx="470" cy="435" rx="285" ry="62" fill="url(#hill-sun-patch)" />
              <ellipse cx="965" cy="462" rx="270" ry="56" fill="url(#hill-sun-patch)" opacity="0.78" />
              <ellipse cx="185" cy="510" rx="250" ry="66" fill="url(#hill-shadow-patch)" />
              <ellipse cx="765" cy="505" rx="280" ry="62" fill="url(#hill-shadow-patch)" opacity="0.82" />
              <ellipse cx="1290" cy="518" rx="260" ry="68" fill="url(#hill-shadow-patch)" opacity="0.88" />
              <path
                d="M-40 492 C200 452, 390 442, 560 462"
                fill="none"
                stroke="#6E8A4C"
                strokeWidth="12"
                strokeLinecap="round"
                opacity="0.26"
              />
              <path
                d="M790 445 C980 434, 1180 456, 1460 486"
                fill="none"
                stroke="#718D4F"
                strokeWidth="11"
                strokeLinecap="round"
                opacity="0.24"
              />
            </g>

            <g ref={villageGroupRef} opacity={0.96}>
              <HillsideVillage opacity={1} animateSmoke={animateSecondaryDetails} />
            </g>

            {/* Winding pale stone countryside path */}
            <path
              d="M652 432 C664 468, 636 498, 594 528 C550 560, 520 595, 570 645 C630 704, 810 725, 960 782"
              fill="none"
              stroke="#6F8650"
              strokeWidth="36"
              strokeLinecap="round"
              opacity="0.38"
            />
            <path
              d="M652 432 C664 468, 636 498, 594 528 C550 560, 520 595, 570 645 C630 704, 810 725, 960 782"
              fill="none"
              stroke="url(#stone-path-wash)"
              strokeWidth="26"
              strokeLinecap="round"
              opacity="0.88"
            />
            <path
              d="M652 432 C664 468, 636 498, 594 528 C550 560, 520 595, 570 645"
              fill="none"
              stroke="#91836E"
              strokeWidth="1.35"
              strokeDasharray="6 9"
              opacity="0.42"
            />
          </g>

          {/* LAYER 3: Midground row of soft pink blossom trees (foreground framing trees sway on capable tiers) */}
          <g ref={treesRef} transform="translate(0, 0)" opacity={1}>
            <BlossomTree x={85} y={625} scale={1.55} opacity={0.94} swayDelay={0.2} swayVariant="a" animate={animatePrimaryTrees} />
            <BlossomTree x={215} y={592} scale={1.15} flip opacity={0.88} swayDelay={1.6} swayVariant="b" animate={animateSecondaryDetails} />
            <BlossomTree x={335} y={580} scale={0.88} opacity={0.78} swayDelay={3.1} swayVariant="a" animate={animateSecondaryDetails} />
            <BlossomTree x={455} y={575} scale={0.72} flip opacity={0.68} swayDelay={0.9} swayVariant="b" animate={animateSecondaryDetails} />
            <BlossomTree x={965} y={585} scale={0.84} opacity={0.8} swayDelay={2.4} swayVariant="a" animate={animateSecondaryDetails} />
            <BlossomTree x={1115} y={602} scale={1.12} flip opacity={0.9} swayDelay={0.6} swayVariant="b" animate={animateSecondaryDetails} />
            <BlossomTree x={1355} y={625} scale={1.58} opacity={0.96} swayDelay={2.0} swayVariant="a" animate={animatePrimaryTrees} />
          </g>

          {/* LAYER 4: Rolling warm sunlit meadow ground plane + pathside stones & wildflower tufts */}
          <g ref={meadowRef} transform="translate(0, 0)">
            <path
              d="M-120 622 C180 582, 460 594, 760 618 C1050 640, 1290 595, 1620 578 L1620 880 L-120 880 Z"
              fill="url(#foreground-meadow-wash)"
            />
            <path
              d="M-100 620 C180 582, 460 594, 760 618 C1050 640, 1290 595, 1600 580"
              fill="none"
              stroke="#ECEEA9"
              strokeWidth="3.5"
              strokeLinecap="round"
              opacity="0.48"
            />
            <g>
              <ellipse cx="440" cy="656" rx="320" ry="52" fill="#E3E48F" opacity="0.54" />
              <ellipse cx="980" cy="672" rx="300" ry="50" fill="#D5DD84" opacity="0.5" />
              <ellipse cx="290" cy="705" rx="280" ry="48" fill="#89A95A" opacity="0.46" />
              <ellipse cx="940" cy="720" rx="330" ry="54" fill="#81A254" opacity="0.46" />
              <ellipse cx="140" cy="804" rx="360" ry="74" fill="#5D7D3D" opacity="0.4" />
              <ellipse cx="1290" cy="794" rx="380" ry="78" fill="#5A7A3A" opacity="0.42" />
              <ellipse cx="135" cy="642" rx="152" ry="28" fill="url(#tree-ground-shadow)" />
              <ellipse cx="1285" cy="644" rx="178" ry="30" fill="url(#tree-ground-shadow)" />
              <ellipse cx="345" cy="692" rx="46" ry="12" fill="#F0D06E" opacity="0.34" />
              <ellipse cx="675" cy="672" rx="54" ry="13" fill="#F0B5AC" opacity="0.32" />
              <ellipse cx="835" cy="744" rx="50" ry="13" fill="#9EC2D8" opacity="0.32" />
              <ellipse cx="1115" cy="696" rx="56" ry="14" fill="#EDCC6C" opacity="0.32" />
              <ellipse cx="520" cy="768" rx="58" ry="15" fill="#EEB4AA" opacity="0.3" />
            </g>
            {/* Preserved sunlit foreground walking path */}
            <path
              d="M-40 735 C220 715, 420 755, 675 745 C895 735, 1020 758, 1185 772"
              fill="none"
              stroke="#799156"
              strokeWidth="66"
              strokeLinecap="round"
              opacity="0.32"
            />
            <path
              d="M-40 735 C220 715, 420 755, 675 745 C895 735, 1020 758, 1185 772"
              fill="none"
              stroke="#F5ECDA"
              strokeWidth="54"
              strokeLinecap="round"
              opacity="0.7"
            />
            <path
              d="M-30 733 C220 714, 420 753, 675 743 C895 733, 1020 756, 1175 770"
              fill="none"
              stroke="#FFF9EC"
              strokeWidth="20"
              strokeLinecap="round"
              opacity="0.32"
            />
            <PathsideVegetation opacity={0.9} animate={animateSecondaryDetails} />
          </g>

          {/* LAYER 5: Large Pink Flowering Canopy Tree (appears smoothly when scrolling to Questionnaire) */}
          <g ref={canopyGroupRef} opacity={0}>
            <CanopyFloweringTree opacity={1} breatheGlow={breatheGlow} animate={animatePrimaryTrees} />
          </g>

          {/* LAYER 6: Swaying foreground wildflower meadow (batched into 3 shared sway groups) */}
          <g ref={foregroundFlowersRef} transform="translate(0, 0)">
            <WildflowerMeadowLayer
              density={0.94}
              compact={compactLandscape}
              animate={animateMeadow}
            />
          </g>
          {!compactLandscape && (
            <g ref={bloomFlowersRef} transform="translate(26, 16)" opacity={0}>
              <WildflowerMeadowLayer density={0.85} animate={animateMeadow} />
            </g>
          )}
        </svg>
      </>
    );
  }
);
PanoramicBackdrop.displayName = 'PanoramicBackdrop';

interface AmbientPetalsOverlayProps {
  introVisible: boolean;
  showCanopyPetals: boolean;
  isMobile: boolean;
  reducedMotion: boolean;
  performanceBudget: PerformanceBudget;
}

const AmbientPetalsOverlay = React.memo<AmbientPetalsOverlayProps>(
  ({ introVisible, showCanopyPetals, isMobile, reducedMotion, performanceBudget }) => {
    if (reducedMotion || !introVisible || !performanceBudget.showAmbientPetals) return null;

    const useCompactParticles = isMobile || performanceBudget.profile !== 'high';
    const promoteLayerClass =
      performanceBudget.profile === 'high' && !isMobile ? 'will-change-transform' : '';
    const heroPetals = useCompactParticles ? MOBILE_HERO_FALLING_PETALS : HERO_FALLING_PETALS;
    const motes = useCompactParticles ? MOBILE_SUNLIT_MOTES : SUNLIT_MOTES;

    return (
      <>
        <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden="true">
          {heroPetals.map((petal, idx) => (
            <span
              key={idx}
              className={`storybook-decorative-anim absolute block ${promoteLayerClass}`}
              style={{
                left: petal.left,
                top: '-4vh',
                width: `${petal.sizeW}px`,
                height: `${petal.sizeH}px`,
                backgroundColor: petal.color,
                borderRadius: '62% 38% 65% 35%',
                animation: `${petal.dir === 'right' ? 'petalDrift' : 'petalDriftLeft'} ${petal.dur}s linear infinite`,
                animationDelay: `${petal.delay}s`,
              }}
            />
          ))}

          {/* Tiny sunlit pollen motes hovering warmly across the countryside meadow */}
          {motes.map((mote, idx) => (
            <span
              key={`mote-${idx}`}
              className={`storybook-decorative-anim animate-mote-float absolute block rounded-full ${promoteLayerClass}`}
              style={{
                left: mote.left,
                top: mote.top,
                width: `${mote.size}px`,
                height: `${mote.size}px`,
                backgroundColor: '#FBF5E4',
                boxShadow: '0 0 5px rgba(247, 232, 186, 0.68)',
                animationDuration: `${mote.dur}s`,
                animationDelay: `${mote.delay}s`,
              }}
            />
          ))}
        </div>

        {/* Extra soft falling pink petals when resting beneath the large flowering canopy tree */}
        {showCanopyPetals && !useCompactParticles && (
          <div className="absolute inset-0 z-20 overflow-hidden opacity-70 transition-opacity duration-700">
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <span
                key={idx}
                className={`storybook-decorative-anim absolute block rounded-full ${promoteLayerClass}`}
                style={{
                  left: `${14 + idx * 14.5}%`,
                  top: '-4vh',
                  width: `${6 + (idx % 3) * 3}px`,
                  height: `${4 + (idx % 2) * 3}px`,
                  backgroundColor: idx % 3 === 0 ? '#F9F3EC' : idx % 2 === 0 ? '#E8B8B2' : '#DF9E96',
                  borderRadius: '60% 40% 65% 35%',
                  animation: `petalDrift ${11.5 + (idx % 3) * 2.4}s linear infinite`,
                  animationDelay: `${idx * 1.9}s`,
                }}
              />
            ))}
          </div>
        )}
      </>
    );
  }
);
AmbientPetalsOverlay.displayName = 'AmbientPetalsOverlay';

/**
 * Full-viewport hand-painted countryside world uniting:
 * 1) Hero live butterfly chasing across the meadow
 * 2) Guided breathing anchored permanently on the RIGHT SIDE beneath the existing flowering tree
 *    (~66% hero width, grounded ~18% above the bottom, puppy seated slightly to her right).
 *    Girl smoothly walks there, sits down, and ONLY then starts 4-phase slow breathing.
 * 3) Separate scroll-driven relaxation ONLY when breathing is idle.
 */
export const StorybookWorldStage: React.FC<StorybookWorldStageProps> = React.memo(
  ({
    scrollProgressRef,
    scrollSubscriberRef,
    scrollZone,
    leadButterflyRef,
    introPhase,
    slowBreathing,
    onBreathingSpotReached,
    onOpenChat,
    isChatOpen,
    isMobile,
    isBackgroundSuspended,
    reducedMotion,
    performanceBudget,
    lifecycleRef,
    subscribeLifecycle,
  }) => {
    const girlContainerRef = useRef<HTMLDivElement | null>(null);
    const puppyContainerRef = useRef<HTMLDivElement | null>(null);
    const backdropApplyRef = useRef<((p: number) => void) | null>(null);
    const girlXRef = useRef(75);
    const resumePhysicsLoopRef = useRef<(() => void) | null>(null);
    const performanceBudgetRef = useRef(performanceBudget);
    performanceBudgetRef.current = performanceBudget;

    const breathingStatusRef = useRef<SlowBreathStatus>(slowBreathing.status);
    useEffect(() => {
      breathingStatusRef.current = slowBreathing.status;
      if (lifecycleRef.current.canRunCharacterPhysics) {
        resumePhysicsLoopRef.current?.();
      }
    }, [slowBreathing.status, lifecycleRef]);

    const onBreathingSpotReachedRef = useRef(onBreathingSpotReached);
    useEffect(() => {
      onBreathingSpotReachedRef.current = onBreathingSpotReached;
    }, [onBreathingSpotReached]);

    const introPhaseRef = useRef(introPhase);
    useEffect(() => {
      introPhaseRef.current = introPhase;
      if (introPhase >= 2 && lifecycleRef.current.canRunCharacterPhysics) {
        resumePhysicsLoopRef.current?.();
      }
    }, [introPhase, lifecycleRef]);

    const isChatOpenRef = useRef(isChatOpen);
    useEffect(() => {
      isChatOpenRef.current = isChatOpen;
      if (lifecycleRef.current.canRunCharacterPhysics) {
        resumePhysicsLoopRef.current?.();
      }
    }, [isChatOpen, lifecycleRef]);

    // Fan out scroll updates to the SVG backdrop, and wake the auto-sleeping character physics loop
    // ONLY when desktop chase physics are active and character targets can actually move.
    useEffect(() => {
      let lastScrollP = scrollProgressRef.current;

      const onScrollUpdate = (p: number) => {
        const prevP = lastScrollP;
        lastScrollP = p;

        if (performanceBudgetRef.current.enableParallax) {
          backdropApplyRef.current?.(p);
        }

        if (
          performanceBudgetRef.current.enableCharacterChase &&
          Math.abs(p - prevP) > 0.0004 &&
          lifecycleRef.current.canRunCharacterPhysics &&
          introPhaseRef.current >= 2 &&
          breathingStatusRef.current === 'idle' &&
          !(prevP >= 0.8 && p >= 0.8)
        ) {
          resumePhysicsLoopRef.current?.();
        }
      };

      scrollSubscriberRef.current = onScrollUpdate;
      backdropApplyRef.current?.(scrollProgressRef.current);
      return () => {
        if (scrollSubscriberRef.current === onScrollUpdate) {
          scrollSubscriberRef.current = null;
        }
      };
    }, [scrollSubscriberRef, scrollProgressRef, lifecycleRef]);

    const [girlPose, setGirlPose] = useState<GirlPose>('curious');
    const [puppyPose, setPuppyPose] = useState<PuppyPose>('curious');
    const [girlFacing, setGirlFacing] = useState<'left' | 'right'>('left');
    const [puppyFacing, setPuppyFacing] = useState<'left' | 'right'>('left');
    const [walkPhase, setWalkPhase] = useState(0);
    const [puppyWalkPhase, setPuppyWalkPhase] = useState(0);
    const [puppyJumpArc, setPuppyJumpArc] = useState(0);
    const [headTilt, setHeadTilt] = useState(0);
    const [isBlinking, setIsBlinking] = useState(false);
    const [isPuppyBlinking, setIsPuppyBlinking] = useState(false);
    const [girlAnchorX, setGirlAnchorX] = useState(75);
    const [isGirlHovered, setIsGirlHovered] = useState(false);
    const [isGirlFocusVisible, setIsGirlFocusVisible] = useState(false);

    // Selective cute thought bubble state (hidden whenever slow breathing is active/paused/approaching)
    const [activeThought, setActiveThought] = useState<string | null>(null);
    const [thoughtVisible, setThoughtVisible] = useState(false);
    const thoughtVisibleRef = useRef(false);
    const thoughtTimerRef = useRef<number | null>(null);
    const chaseThoughtIndexRef = useRef(0);
    const scrollTreeThoughtShownRef = useRef(false);

    const hideThought = useCallback(() => {
      if (thoughtTimerRef.current !== null) {
        window.clearTimeout(thoughtTimerRef.current);
        thoughtTimerRef.current = null;
      }
      if (thoughtVisibleRef.current) {
        thoughtVisibleRef.current = false;
        setThoughtVisible(false);
      }
    }, []);

    const triggerThought = useCallback((message: string, durationMs = 3400) => {
      if (thoughtTimerRef.current !== null) {
        window.clearTimeout(thoughtTimerRef.current);
      }
      // Sync current horizontal position right as the thought bubble opens
      const nextAnchor = Math.round(girlXRef.current);
      setGirlAnchorX((prev) => (prev === nextAnchor ? prev : nextAnchor));
      setActiveThought(message);
      if (!thoughtVisibleRef.current) {
        thoughtVisibleRef.current = true;
        setThoughtVisible(true);
      }
      thoughtTimerRef.current = window.setTimeout(() => {
        thoughtTimerRef.current = null;
        if (thoughtVisibleRef.current) {
          thoughtVisibleRef.current = false;
          setThoughtVisible(false);
        }
      }, durationMs);
    }, []);

    useEffect(() => {
      return () => {
        if (thoughtTimerRef.current !== null) {
          window.clearTimeout(thoughtTimerRef.current);
          thoughtTimerRef.current = null;
        }
      };
    }, []);

    const isNearHeroTop = scrollZone === 'top';
    const scrollThoughtZone = scrollZone;

    const isMobileRef = useRef(isMobile);

    useEffect(() => {
      isMobileRef.current = isMobile;
    }, [isMobile]);

  // Occasional selective thoughts during Hero butterfly chasing (strictly suppressed during breathing)
  useEffect(() => {
    if (reducedMotion || introPhase < 3) return;
    if (slowBreathing.status !== 'idle') {
      hideThought();
      return;
    }

    if (!isNearHeroTop) return;

    const firstTimer = window.setTimeout(() => {
      if (
        !lifecycleRef.current.isPageHidden &&
        !lifecycleRef.current.isChatOverlayActive &&
        breathingStatusRef.current === 'idle' &&
        scrollProgressRef.current < 0.16
      ) {
        const line = HERO_CHASE_THOUGHTS[chaseThoughtIndexRef.current % HERO_CHASE_THOUGHTS.length];
        chaseThoughtIndexRef.current += 1;
        triggerThought(line, 3300);
      }
    }, 3200);

    const intervalId = window.setInterval(() => {
      if (
        !lifecycleRef.current.isPageHidden &&
        !lifecycleRef.current.isChatOverlayActive &&
        breathingStatusRef.current === 'idle' &&
        scrollProgressRef.current < 0.16
      ) {
        const line = HERO_CHASE_THOUGHTS[chaseThoughtIndexRef.current % HERO_CHASE_THOUGHTS.length];
        chaseThoughtIndexRef.current += 1;
        triggerThought(line, 3300);
      }
    }, 10500);

    return () => {
      window.clearTimeout(firstTimer);
      window.clearInterval(intervalId);
    };
  }, [
    introPhase,
    slowBreathing.status,
    isNearHeroTop,
    reducedMotion,
    scrollProgressRef,
    lifecycleRef,
    triggerThought,
    hideThought,
  ]);

  // One sweet thought when scrolling DOWN toward the Questionnaire tree (desktop only, never on scroll-up back to Hero)
  const prevThoughtZoneRef = useRef<ScrollThoughtZone>(scrollThoughtZone);
  useEffect(() => {
    const prevZone = prevThoughtZoneRef.current;
    prevThoughtZoneRef.current = scrollThoughtZone;

    if (slowBreathing.status !== 'idle') {
      hideThought();
      return;
    }
    if (scrollThoughtZone === 'top') {
      scrollTreeThoughtShownRef.current = false;
      return;
    }
    if (
      !isMobile &&
      scrollThoughtZone === 'tree' &&
      (prevZone === 'top' || prevZone === 'mid') &&
      !scrollTreeThoughtShownRef.current
    ) {
      scrollTreeThoughtShownRef.current = true;
      triggerThought("I'll rest beneath the tree... 💭", 3000);
      return;
    }
    if (scrollThoughtZone === 'bottom' || isMobile) {
      hideThought();
    }
  }, [scrollThoughtZone, slowBreathing.status, isMobile, triggerThought, hideThought]);

  // Natural gentle eye blinking (independent cadences for girl & puppy; skipped while hidden, overlaid, or actively scrolling)
  useEffect(() => {
    if (reducedMotion || isBackgroundSuspended) return;
    let blinkTimeout = 0;
    let openTimeout = 0;
    let puppyBlinkTimeout = 0;
    let puppyOpenTimeout = 0;

    const canBlinkNow = () => {
      const life = lifecycleRef.current;
      return (
        !life.isPageHidden &&
        !life.isChatOverlayActive &&
        !(life.isScrolling && life.pauseDecorationsOnScroll)
      );
    };

    const scheduleGirlBlink = () => {
      blinkTimeout = window.setTimeout(() => {
        if (canBlinkNow()) {
          setIsBlinking(true);
          openTimeout = window.setTimeout(() => {
            setIsBlinking(false);
            scheduleGirlBlink();
          }, 150);
        } else {
          scheduleGirlBlink();
        }
      }, 3200 + Math.random() * 2900);
    };

    const schedulePuppyBlink = () => {
      puppyBlinkTimeout = window.setTimeout(() => {
        if (canBlinkNow()) {
          setIsPuppyBlinking(true);
          puppyOpenTimeout = window.setTimeout(() => {
            setIsPuppyBlinking(false);
            schedulePuppyBlink();
          }, 140);
        } else {
          schedulePuppyBlink();
        }
      }, 2600 + Math.random() * 3400);
    };

    scheduleGirlBlink();
    schedulePuppyBlink();
    return () => {
      window.clearTimeout(blinkTimeout);
      window.clearTimeout(openTimeout);
      window.clearTimeout(puppyBlinkTimeout);
      window.clearTimeout(puppyOpenTimeout);
    };
  }, [reducedMotion, isBackgroundSuspended, lifecycleRef]);

  const useStaticCharacterTransitions = reducedMotion || !performanceBudget.enableCharacterChase;

  // Lightweight zero-rAF character positioning for mobile devices & prefers-reduced-motion:
  // - Uses static `svh` vertical coordinates on mobile so Chrome's dynamic address bar NEVER
  //   shifts characters down behind the footer or misaligns them during scrolling.
  // - Smoothly glides between Hero / Breathing / Assessment via compositor-only CSS transitions
  //   with 0% continuous JavaScript physics overhead.
  useEffect(() => {
    if (!useStaticCharacterTransitions) return;

    let approachTimer: number | null = null;

    const applyDiscretePositions = () => {
      const vw = window.innerWidth;
      const isCompact = vw < 1024;
      const isNarrowMobile = vw < 640;
      const bStatus = slowBreathing.status;
      const isInBreathingMode = bStatus !== 'idle';

      // Mobile profile: 3 crisp, stable lvh-anchored states locked 1:1 to the static 100lvh
      // painted stage so Khushi & Puppy stay visibly grounded on the sunlit walking path
      // (below the Assessment card and clear above the footer, with zero URL-bar drift).
      if (isMobile) {
        let gx = 68;
        let gy = 77.5;
        let gScale = 0.92;
        let px = 48;
        let py = 83;
        let pScale = 0.82;
        let nextGPose: GirlPose = 'curious';
        let nextPPose: PuppyPose = 'curious';

        if (isInBreathingMode) {
          gx = 66;
          gy = 77.5;
          gScale = 0.9;
          px = 82;
          py = 82;
          pScale = 0.8;
          nextGPose = bStatus === 'approaching' ? 'resting' : 'slow_breathing';
          nextPPose = 'sitting';
        } else if (
          scrollZone === 'tree' ||
          scrollZone === 'settled' ||
          scrollZone === 'bottom'
        ) {
          gx = 74;
          gy = 77.5;
          gScale = 0.86;
          px = 52;
          py = 83;
          pScale = 0.76;
          nextGPose = 'reflecting';
          nextPPose = 'sleeping';
        }

        if (girlContainerRef.current) {
          girlContainerRef.current.style.transform = `translate3d(${gx.toFixed(1)}vw, ${gy.toFixed(1)}${MOBILE_STAGE_VH_UNIT}, 0) translate(-50%, -50%) scale(${gScale.toFixed(3)})`;
        }
        if (puppyContainerRef.current) {
          puppyContainerRef.current.style.transform = `translate3d(${px.toFixed(1)}vw, ${py.toFixed(1)}${MOBILE_STAGE_VH_UNIT}, 0) translate(-50%, -50%) scale(${pScale.toFixed(3)})`;
        }

        girlXRef.current = gx;
        setGirlPose(nextGPose);
        setPuppyPose(nextPPose);
        setGirlFacing('left');
        setPuppyFacing('left');
        setGirlAnchorX(Math.round(gx));
        setHeadTilt(0);
        setPuppyJumpArc(0);

        if (bStatus === 'approaching') {
          if (reducedMotion) {
            onBreathingSpotReachedRef.current();
          } else {
            if (approachTimer !== null) window.clearTimeout(approachTimer);
            approachTimer = window.setTimeout(() => {
              approachTimer = null;
              onBreathingSpotReachedRef.current();
            }, 650);
          }
        }
        return;
      }

      // Desktop prefers-reduced-motion behavior (preserved unchanged)
      const currentP = scrollProgressRef.current;
      const isScrollingToQuiz = !isInBreathingMode && currentP >= 0.14;

      let gx = 75;
      let gy = isCompact ? 76 : 71;
      let gScale = isCompact ? 0.94 : 1.04;
      let px = 63.5;
      let py = gy + 6.5;
      let pScale = gScale * 0.9;
      let nextGPose: GirlPose = 'curious';
      let nextPPose: PuppyPose = 'curious';

      if (isInBreathingMode) {
        gx = 66;
        gy = isNarrowMobile ? 76.5 : isCompact ? 74.5 : 71.5;
        gScale = isNarrowMobile ? 0.92 : isCompact ? 0.96 : 1.05;
        px = isNarrowMobile ? 81.5 : isCompact ? 79.5 : 76.8;
        py = isNarrowMobile ? 80.5 : isCompact ? 79.0 : 77.4;
        pScale = isNarrowMobile ? 0.82 : isCompact ? 0.86 : 0.94;
        nextGPose = bStatus === 'approaching' ? 'resting' : 'slow_breathing';
        nextPPose = 'sitting';
      } else if (isScrollingToQuiz) {
        const walkProgress = smoothstep(0.14, isNarrowMobile ? 0.65 : 0.78, currentP);
        const quizTreeGirlX = isNarrowMobile ? 78 : isCompact ? 84 : 85.5;
        const quizTreeGirlY = isNarrowMobile ? 75.5 : isCompact ? 84 : 76.5;
        const quizTreePuppyX = isNarrowMobile ? 56 : isCompact ? 68 : 75;
        const quizTreePuppyY = isNarrowMobile ? 80.5 : isCompact ? 88 : 82;

        gx = lerp(75, quizTreeGirlX, walkProgress);
        gy = lerp(71, quizTreeGirlY, walkProgress);
        gScale = lerp(1.03, isCompact ? 0.82 : 0.93, walkProgress);
        px = lerp(63.5, quizTreePuppyX, walkProgress);
        py = lerp(77.5, quizTreePuppyY, walkProgress);
        pScale = lerp(0.92, isCompact ? 0.74 : 0.85, walkProgress);
        const sitThreshold = isNarrowMobile ? 0.58 : 0.68;
        nextGPose = currentP >= sitThreshold ? 'reflecting' : 'idle';
        nextPPose = currentP >= sitThreshold ? 'sleeping' : 'sitting';
      }

      if (isChatOpen) {
        const chatBounds = getDesktopChatSafeBounds(vw);
        gx = Math.min(gx, chatBounds.maxGirlX);
        if (px > chatBounds.maxPuppyX) {
          px = Math.max(12, Math.min(chatBounds.maxPuppyX, gx - 10.5));
        }
      }

      if (girlContainerRef.current) {
        girlContainerRef.current.style.transform = `translate3d(${gx.toFixed(2)}vw, ${gy.toFixed(2)}vh, 0) translate(-50%, -50%) scale(${gScale.toFixed(3)})`;
      }
      if (puppyContainerRef.current) {
        puppyContainerRef.current.style.transform = `translate3d(${px.toFixed(2)}vw, ${py.toFixed(2)}vh, 0) translate(-50%, -50%) scale(${pScale.toFixed(3)})`;
      }

      girlXRef.current = gx;
      setGirlPose(nextGPose);
      setPuppyPose(nextPPose);
      setGirlFacing('left');
      setPuppyFacing('left');
      setGirlAnchorX(Math.round(gx));
      setHeadTilt(0);
      setPuppyJumpArc(0);

      if (bStatus === 'approaching') {
        onBreathingSpotReachedRef.current();
      }
    };

    applyDiscretePositions();
    if (!isMobile) {
      window.addEventListener('resize', applyDiscretePositions, { passive: true });
    }
    return () => {
      if (approachTimer !== null) {
        window.clearTimeout(approachTimer);
      }
      if (!isMobile) {
        window.removeEventListener('resize', applyDiscretePositions);
      }
    };
  }, [useStaticCharacterTransitions, isMobile, isChatOpen, reducedMotion, slowBreathing.status, scrollZone, scrollProgressRef]);

  // Unified continuous physics loop (desktop only — GPU compositor transforms + isolated stride updates,
  // auto-sleeps with 0% CPU when characters have settled under the tree or during seated breathing,
  // and wakes cleanly on scroll, breathing, intro, resize, or visibility changes)
  useEffect(() => {
    if (useStaticCharacterTransitions) return;

    let cachedVw = window.innerWidth;
    let rafId = 0;
    let lastTime = performance.now();
    let lastFrameAt = 0;
    let lastGirlTransform = '';
    let lastPuppyTransform = '';

    // Initialize character coordinates from current scroll position (handles browser scroll restoration cleanly)
    const initCompact = cachedVw < 1024;
    const initNarrow = cachedVw < 640;
    const initProg = scrollProgressRef.current;
    const initScrollingToQuiz = breathingStatusRef.current === 'idle' && initProg >= 0.14;
    const initWalk = initScrollingToQuiz
      ? smoothstep(0.14, initNarrow ? 0.65 : 0.78, initProg)
      : 0;
    const initSitThreshold = initNarrow ? 0.58 : 0.68;
    const initSeated = initScrollingToQuiz && initProg >= initSitThreshold;

    const initGirlX = initScrollingToQuiz
      ? lerp(75, initNarrow ? 78 : initCompact ? 84 : 85.5, initWalk)
      : 75;
    const initGirlY = initScrollingToQuiz
      ? lerp(initCompact ? 76 : 71, initNarrow ? 75.5 : initCompact ? 84 : 76.5, initWalk)
      : initCompact
        ? 76
        : 71;
    const initGirlScale = initScrollingToQuiz
      ? lerp(1.03, initCompact ? 0.82 : 0.93, initWalk)
      : initCompact
        ? 0.94
        : 1.04;
    const initPuppyX = initScrollingToQuiz
      ? lerp(63.5, initNarrow ? 56 : initCompact ? 68 : 75, initWalk)
      : 63.5;
    const initPuppyY = initScrollingToQuiz
      ? lerp(77.5, initNarrow ? 80.5 : initCompact ? 88 : 82, initWalk)
      : initGirlY + 6.5;
    const initPuppyScale = initScrollingToQuiz
      ? lerp(0.92, initCompact ? 0.74 : 0.85, initWalk)
      : initGirlScale * 0.9;

    const girl = {
      x: initGirlX,
      y: initGirlY,
      vx: 0,
      scale: initGirlScale,
      facing: 'left' as 'left' | 'right',
      stride: 0,
      headTilt: 0,
      seatedAtTree: initSeated,
      departureX: 75,
      departureY: initCompact ? 76 : 71,
      wasScrollingToQuiz: initScrollingToQuiz,
      settleTimer: 0,
      arrivalNotified: false,
    };

    const puppy = {
      x: initPuppyX,
      y: initPuppyY,
      vx: 0,
      scale: initPuppyScale,
      facing: 'left' as 'left' | 'right',
      stride: 0,
      playTimer: 1.8,
      playAction: 'follow' as 'follow' | 'sniff' | 'jump' | 'dash',
      jumpProgress: 0,
      seatedAtTree: initSeated,
      departureX: 63.5,
      departureY: 77.5,
    };

    let committedGirlPose: GirlPose = 'curious';
    let committedPuppyPose: PuppyPose = 'curious';
    let committedGirlFacing: 'left' | 'right' = 'left';
    let committedPuppyFacing: 'left' | 'right' = 'left';
    let committedWalkPhase = 0;
    let committedPuppyWalkPhase = 0;
    let committedAnchorX = Math.round(initGirlX);
    let committedHeadTilt = 0;
    let committedJumpArc = 0;

    const tick = (now: number) => {
      const life = lifecycleRef.current;
      if (!life.canRunCharacterPhysics) {
        rafId = 0;
        return;
      }

      const budget = performanceBudgetRef.current;
      const mobileNow = isMobileRef.current;
      const isActivelyScrolling = life.isScrolling && life.pauseDecorationsOnScroll;
      const minIntervalMs =
        budget.characterFrameMs > 0
          ? isActivelyScrolling
            ? budget.characterFrameMs + 4
            : budget.characterFrameMs
          : 0;
      if (minIntervalMs > 0 && lastFrameAt > 0 && now - lastFrameAt < minIntervalMs) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      lastFrameAt = now;

      const dt = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      const prog = scrollProgressRef.current;
      const bStatus = breathingStatusRef.current;
      const isApproaching = bStatus === 'approaching';
      const isBreathingSeated =
        bStatus === 'active' ||
        bStatus === 'paused' ||
        bStatus === 'closing' ||
        bStatus === 'completed';
      const isInBreathingMode = bStatus !== 'idle';
      const lead = leadButterflyRef.current;
      const vw = cachedVw;
      const isCompact = vw < 1024;
      const isNarrowMobile = vw < 640;

      const restrictForDesktopChat = isChatOpenRef.current && !mobileNow;
      const chatBounds = restrictForDesktopChat ? getDesktopChatSafeBounds(vw) : null;

      // PERMANENT RESPONSIVE RIGHT-SIDE BREATHING ANCHOR BENEATH THE EXISTING FLOWERING TREE:
      // - Girl: ~66% across hero width, seated feet/ground shadow resting ~18% above bottom (82vh)
      // - Puppy: seated naturally beside her, slightly to her right (shifts left of her if desktop chat is open)
      const breatheGirlX = chatBounds ? Math.min(66, chatBounds.maxGirlX) : 66;
      const breatheGirlY = isNarrowMobile ? 76.5 : isCompact ? 74.5 : 71.5;
      const breatheGirlScale = isNarrowMobile ? 0.92 : isCompact ? 0.96 : 1.05;

      const rawBreathePuppyX = isNarrowMobile ? 81.5 : isCompact ? 79.5 : 76.8;
      const breathePuppyX =
        chatBounds && rawBreathePuppyX > chatBounds.maxPuppyX
          ? Math.max(12, Math.min(chatBounds.maxPuppyX, breatheGirlX - 10.5))
          : rawBreathePuppyX;
      const breathePuppyY = isNarrowMobile ? 80.5 : isCompact ? 79.0 : 77.4;
      const breathePuppyScale = isNarrowMobile ? 0.82 : isCompact ? 0.86 : 0.94;

      // Separate scroll-driven questionnaire tree coordinates (used ONLY when breathing is idle)
      const rawQuizTreeGirlX = isNarrowMobile ? 78 : isCompact ? 84 : 85.5;
      const quizTreeGirlX = chatBounds
        ? Math.min(rawQuizTreeGirlX, chatBounds.maxGirlX)
        : rawQuizTreeGirlX;
      const quizTreeGirlY = isNarrowMobile ? 75.5 : isCompact ? 84 : 76.5;
      const rawQuizTreePuppyX = isNarrowMobile ? 56 : isCompact ? 68 : 75;
      const quizTreePuppyX = chatBounds
        ? Math.max(12, Math.min(rawQuizTreePuppyX, chatBounds.maxPuppyX, quizTreeGirlX - 10.5))
        : rawQuizTreePuppyX;
      const quizTreePuppyY = isNarrowMobile ? 80.5 : isCompact ? 88 : 82;

      if (!isApproaching) {
        girl.settleTimer = 0;
        girl.arrivalNotified = false;
      }

      // Separate scroll-to-tree progression ONLY runs when breathing is completely idle
      const isScrollingToQuiz = !isInBreathingMode && prog >= 0.14;

      if (isScrollingToQuiz && !girl.wasScrollingToQuiz) {
        girl.departureX = girl.x;
        girl.departureY = girl.y;
        puppy.departureX = puppy.x;
        puppy.departureY = puppy.y;
        girl.wasScrollingToQuiz = true;
      } else if (!isScrollingToQuiz) {
        girl.wasScrollingToQuiz = false;
      }

      // Hysteresis-protected unseating prevents pose flicker near the sit threshold,
      // and smoothly stands up to walk if desktop chat shifts the resting spot horizontally.
      const sitThreshold = isNarrowMobile ? 0.58 : 0.68;
      if (prog < sitThreshold - 0.08 && !isInBreathingMode) {
        girl.seatedAtTree = false;
        puppy.seatedAtTree = false;
      } else if (isScrollingToQuiz) {
        if (Math.abs(quizTreeGirlX - girl.x) > 5.0) {
          girl.seatedAtTree = false;
        }
        if (Math.abs(quizTreePuppyX - puppy.x) > 5.5) {
          puppy.seatedAtTree = false;
        }
      }

      let targetGirlX = 75;
      let targetGirlY = 71;
      let targetGirlScale = 1.04;
      let targetPuppyX = 63.5;
      let targetPuppyY = 77.5;
      let targetPuppyScale = 0.94;

      if (isInBreathingMode) {
        targetGirlX = breatheGirlX;
        targetGirlY = breatheGirlY;
        targetGirlScale = breatheGirlScale;

        targetPuppyX = breathePuppyX;
        targetPuppyY = breathePuppyY;
        targetPuppyScale = breathePuppyScale;
      } else if (isScrollingToQuiz) {
        const walkProgress = smoothstep(0.14, isNarrowMobile ? 0.65 : 0.78, prog);

        targetGirlX = lerp(girl.departureX, quizTreeGirlX, walkProgress);
        targetGirlY = lerp(girl.departureY, quizTreeGirlY, walkProgress);
        targetGirlScale = lerp(1.03, isCompact ? 0.82 : 0.93, walkProgress);

        targetPuppyX = lerp(puppy.departureX, quizTreePuppyX, walkProgress);
        targetPuppyY = lerp(puppy.departureY, quizTreePuppyY, walkProgress);
        targetPuppyScale = lerp(0.92, isCompact ? 0.74 : 0.85, walkProgress);

        if (chatBounds) {
          targetGirlX = Math.min(targetGirlX, chatBounds.maxGirlX);
          targetPuppyX = Math.min(targetPuppyX, chatBounds.maxPuppyX);
        }
      } else {
        girl.seatedAtTree = false;

        if (introPhaseRef.current < 2) {
          targetGirlX = chatBounds ? Math.min(75, chatBounds.maxGirlX) : 75;
          targetGirlY = 71;
          targetGirlScale = 1.04;
          targetPuppyX = chatBounds ? Math.min(63.5, chatBounds.maxPuppyX) : 63.5;
          targetPuppyY = 77.5;
          targetPuppyScale = 0.94;
        } else {
          const minChaseX = chatBounds ? (isCompact ? 12 : 16) : isCompact ? 16 : 24;
          const baseMaxChaseX = isCompact ? 84 : 86;
          const maxChaseX = chatBounds
            ? Math.max(minChaseX, Math.min(baseMaxChaseX, chatBounds.maxGirlX))
            : baseMaxChaseX;

          const desiredX = lead.cursorActive
            ? Math.max(minChaseX, Math.min(maxChaseX, lead.x))
            : Math.max(minChaseX, Math.min(maxChaseX, lead.x * 0.94 + 3));

          const distToLead = Math.abs(desiredX - girl.x);
          targetGirlX = Math.max(
            minChaseX,
            Math.min(maxChaseX, distToLead < 3.4 ? girl.x : desiredX)
          );
          targetGirlY = (isCompact ? 76 : 71) + Math.sin((girl.x - 50) * 0.08) * 1.6;
          targetGirlScale = isCompact ? 0.94 : 1.04;

          // Puppy playful companion behaviors right on the Hero page
          puppy.playTimer -= dt;
          if (puppy.playTimer <= 0) {
            const roll = Math.random();
            if (roll < 0.24) {
              puppy.playAction = 'jump';
              puppy.jumpProgress = 0;
              puppy.playTimer = 0.85;
            } else if (roll < 0.46) {
              puppy.playAction = 'sniff';
              puppy.playTimer = 1.9;
            } else if (roll < 0.72) {
              puppy.playAction = 'dash';
              puppy.playTimer = 2.0;
            } else {
              puppy.playAction = 'follow';
              puppy.playTimer = 2.1;
            }
          }

          const dirSign = girl.facing === 'left' ? -1 : 1;
          const minPuppyX = isCompact ? 10 : 14;
          const baseMaxPuppyX = isCompact ? 90 : 92;
          const maxPuppyX = chatBounds
            ? Math.max(minPuppyX, Math.min(baseMaxPuppyX, chatBounds.maxPuppyX))
            : baseMaxPuppyX;

          if (puppy.playAction === 'dash') {
            let desiredPuppyX = targetGirlX + dirSign * 13;
            if (chatBounds && desiredPuppyX > maxPuppyX) {
              desiredPuppyX = targetGirlX - 11.5;
            }
            targetPuppyX = Math.max(minPuppyX, Math.min(maxPuppyX, desiredPuppyX));
            targetPuppyY = targetGirlY + 5.6;
          } else if (puppy.playAction === 'sniff') {
            targetPuppyX = Math.max(minPuppyX, Math.min(maxPuppyX, puppy.x));
            targetPuppyY = targetGirlY + 6.4;
          } else {
            let desiredPuppyX = targetGirlX + dirSign * 9.8;
            if (chatBounds && desiredPuppyX > maxPuppyX) {
              desiredPuppyX = targetGirlX - 9.8;
            }
            targetPuppyX = Math.max(minPuppyX, Math.min(maxPuppyX, desiredPuppyX));
            targetPuppyY = targetGirlY + 6.0;
          }
          targetPuppyScale = targetGirlScale * 0.9;
        }
      }

      // Smooth velocity-capped interpolation (natural walk pace, synchronized scroll arrival)
      const girlSmooth = reducedMotion
        ? 14
        : isBreathingSeated
          ? 5.0
          : isApproaching
            ? 2.4
            : isScrollingToQuiz
              ? 2.2
              : 2.15;
      const girlMaxSpeed = isBreathingSeated
        ? 14
        : isApproaching
          ? 20
          : isScrollingToQuiz
            ? 19
            : 23;

      const dxGirl = targetGirlX - girl.x;
      const desiredVxGirl = Math.max(-girlMaxSpeed, Math.min(girlMaxSpeed, dxGirl * girlSmooth));
      girl.vx = reducedMotion
        ? dxGirl / dt
        : girl.vx + (desiredVxGirl - girl.vx) * Math.min(1, dt * 6.0);

      girl.x += girl.vx * dt;
      girl.y += (targetGirlY - girl.y) * Math.min(1, dt * (reducedMotion ? 14 : 3.8));
      girl.scale += (targetGirlScale - girl.scale) * Math.min(1, dt * (reducedMotion ? 14 : 3.6));

      const puppySmooth = reducedMotion
        ? 14
        : isBreathingSeated
          ? 4.0
          : isApproaching
            ? 2.5
            : isScrollingToQuiz
              ? 2.2
              : puppy.playAction === 'dash'
                ? 3.1
                : 2.3;
      const puppyMaxSpeed = isBreathingSeated
        ? 16
        : isApproaching
          ? 22
          : isScrollingToQuiz
            ? 19
            : puppy.playAction === 'dash'
              ? 28
              : 22;

      const dxPuppy = targetPuppyX - puppy.x;
      const desiredVxPuppy = Math.max(
        -puppyMaxSpeed,
        Math.min(puppyMaxSpeed, dxPuppy * puppySmooth)
      );
      puppy.vx = reducedMotion
        ? dxPuppy / dt
        : puppy.vx + (desiredVxPuppy - puppy.vx) * Math.min(1, dt * 6.0);

      puppy.x += puppy.vx * dt;
      puppy.y += (targetPuppyY - puppy.y) * Math.min(1, dt * (reducedMotion ? 14 : 4.0));
      puppy.scale +=
        (targetPuppyScale - puppy.scale) * Math.min(1, dt * (reducedMotion ? 14 : 3.6));

      const girlSpeed = Math.abs(girl.vx);
      const puppySpeed = Math.abs(puppy.vx);

      // Hysteresis-protected facing direction
      if (isApproaching) {
        if (Math.abs(dxGirl) > 2.2 && girlSpeed > 1.2) {
          girl.facing = girl.vx > 0 ? 'right' : 'left';
        } else {
          girl.facing = 'left';
        }
        if (Math.abs(dxPuppy) > 2.2 && puppySpeed > 1.2) {
          puppy.facing = puppy.vx > 0 ? 'right' : 'left';
        } else {
          puppy.facing = 'left';
        }
      } else if (isBreathingSeated) {
        girl.facing = 'left';
        puppy.facing = 'left';
      } else if (isScrollingToQuiz) {
        const distToTree = Math.abs(quizTreeGirlX - girl.x);
        if (distToTree > 3 && girl.vx > 1.2) girl.facing = 'right';
        else if (distToTree > 3 && girl.vx < -1.2) girl.facing = 'left';
        else girl.facing = 'left';

        const puppyDistToTree = Math.abs(quizTreePuppyX - puppy.x);
        if (puppyDistToTree > 3 && puppy.vx > 1.2) puppy.facing = 'right';
        else if (puppyDistToTree > 3 && puppy.vx < -1.2) puppy.facing = 'left';
        else puppy.facing = 'left';
      } else {
        if (girl.vx < -1.8) girl.facing = 'left';
        else if (girl.vx > 1.8) girl.facing = 'right';
        else {
          if (lead.x < girl.x - 4.5) girl.facing = 'left';
          else if (lead.x > girl.x + 4.5) girl.facing = 'right';
        }

        if (puppy.vx < -1.8) puppy.facing = 'left';
        else if (puppy.vx > 1.8) puppy.facing = 'right';
      }

      // Compute authentic pose from state and movement
      let nextGirlPose: GirlPose = 'curious';
      let nextPuppyPose: PuppyPose = 'curious';
      let girlStepping = false;
      let puppyStepping = false;

      if (isApproaching) {
        const distGirlToSpot = Math.hypot(breatheGirlX - girl.x, breatheGirlY - girl.y);
        const girlReached = distGirlToSpot < 1.3 && girlSpeed < 2.2;

        if (girlReached || reducedMotion) {
          nextGirlPose = 'resting';
          nextPuppyPose = puppySpeed > 2.0 ? 'trotting' : 'sitting';
          if (puppySpeed > 2.0) {
            puppy.stride += dt * Math.max(4.6, puppySpeed * 0.54);
            puppyStepping = true;
          }

          girl.settleTimer += dt;
          if (!girl.arrivalNotified && (reducedMotion || girl.settleTimer >= 0.32)) {
            girl.arrivalNotified = true;
            onBreathingSpotReachedRef.current();
          }
        } else {
          nextGirlPose = girlSpeed > 1.2 ? 'walking' : 'idle';
          nextPuppyPose = puppySpeed > 1.4 ? 'trotting' : 'sitting';
          if (girlSpeed > 1.2) {
            girl.stride += dt * Math.max(4.4, girlSpeed * 0.52);
            girlStepping = true;
          }
          if (puppySpeed > 1.4) {
            puppy.stride += dt * Math.max(5.0, puppySpeed * 0.58);
            puppyStepping = true;
          }
        }
      } else if (isBreathingSeated) {
        // Keep centered seated pose throughout breathing, closing relaxation, and quiet completion
        // so her facial expression gently softens to her normal open-eyed smile with zero position snap
        nextGirlPose = 'slow_breathing';
        nextPuppyPose = puppySpeed > 2.0 ? 'trotting' : 'sitting';
        if (puppySpeed > 2.0) {
          puppy.stride += dt * Math.max(4.4, puppySpeed * 0.52);
          puppyStepping = true;
        }
      } else if (isScrollingToQuiz) {
        const arrivedAtQuizTree =
          girl.seatedAtTree ||
          (prog >= sitThreshold &&
            Math.abs(quizTreeGirlX - girl.x) < (isNarrowMobile ? 5.5 : 3.6) &&
            girlSpeed < (isNarrowMobile ? 4.5 : 3.2));
        const puppyArrived =
          puppy.seatedAtTree ||
          (prog >= sitThreshold &&
            Math.abs(quizTreePuppyX - puppy.x) < (isNarrowMobile ? 6.0 : 4.5) &&
            puppySpeed < (isNarrowMobile ? 4.5 : 3.2));

        if (arrivedAtQuizTree) {
          girl.seatedAtTree = true;
          nextGirlPose = 'reflecting';
          if (puppyArrived) {
            puppy.seatedAtTree = true;
            nextPuppyPose = 'sleeping';
          } else {
            nextPuppyPose = 'trotting';
            puppy.stride += dt * Math.max(4.6, puppySpeed * 0.56);
            puppyStepping = true;
          }
        } else {
          nextGirlPose = girlSpeed > 1.4 ? 'walking' : 'idle';
          nextPuppyPose = puppySpeed > 1.4 ? 'trotting' : 'sitting';
          if (girlSpeed > 1.4) {
            girl.stride += dt * Math.max(3.8, girlSpeed * 0.48);
            girlStepping = true;
          }
          if (puppySpeed > 1.4) {
            puppy.stride += dt * Math.max(4.6, puppySpeed * 0.56);
            puppyStepping = true;
          }
        }
      } else {
        if (introPhaseRef.current < 2) {
          nextGirlPose = 'curious';
          nextPuppyPose = 'curious';
        } else {
          if (girlSpeed > 12.5) {
            nextGirlPose = 'running';
            girl.stride += dt * Math.min(12.5, girlSpeed * 0.55);
            girlStepping = true;
          } else if (girlSpeed > 1.8) {
            nextGirlPose = 'walking';
            girl.stride += dt * Math.max(4.0, girlSpeed * 0.46);
            girlStepping = true;
          } else {
            nextGirlPose = 'curious';
          }

          if (puppy.playAction === 'jump' && puppy.jumpProgress < 1) {
            puppy.jumpProgress = Math.min(1, puppy.jumpProgress + dt * 1.6);
            nextPuppyPose = 'jumping';
          } else if (puppy.playAction === 'sniff' && puppySpeed < 3.2) {
            nextPuppyPose = 'sniffing';
          } else if (puppySpeed > 13) {
            nextPuppyPose = 'running';
            puppy.stride += dt * Math.min(14, puppySpeed * 0.62);
            puppyStepping = true;
          } else if (puppySpeed > 1.8) {
            nextPuppyPose = 'trotting';
            puppy.stride += dt * Math.max(4.8, puppySpeed * 0.54);
            puppyStepping = true;
          } else {
            nextPuppyPose = 'curious';
          }
        }
      }

      // Smoothly interpolate head tilt toward butterfly (zero snapping)
      const verticalDelta = lead.y - girl.y;
      const targetHeadTilt =
        isInBreathingMode || isScrollingToQuiz
          ? 0
          : Math.max(-7, Math.min(5, verticalDelta * 0.16));
      girl.headTilt += (targetHeadTilt - girl.headTilt) * Math.min(1, dt * 6.5);
      girlXRef.current = girl.x;

      // Apply GPU compositor-only transforms directly to character containers (skip redundant DOM writes)
      if (girlContainerRef.current) {
        const nextGirlTransform = `translate3d(${girl.x.toFixed(2)}vw, ${girl.y.toFixed(2)}vh, 0) translate(-50%, -50%) scale(${girl.scale.toFixed(3)})`;
        if (nextGirlTransform !== lastGirlTransform) {
          lastGirlTransform = nextGirlTransform;
          girlContainerRef.current.style.transform = nextGirlTransform;
        }
      }
      if (puppyContainerRef.current) {
        const nextPuppyTransform = `translate3d(${puppy.x.toFixed(2)}vw, ${puppy.y.toFixed(2)}vh, 0) translate(-50%, -50%) scale(${puppy.scale.toFixed(3)})`;
        if (nextPuppyTransform !== lastPuppyTransform) {
          lastPuppyTransform = nextPuppyTransform;
          puppyContainerRef.current.style.transform = nextPuppyTransform;
        }
      }

      // Sync ONLY changed React props — full 60fps on desktop, reduced-churn cadence on mobile,
      // and ZERO React updates when characters are stationary/idle (CSS GPU animations handle idle life)
      if (nextGirlPose !== committedGirlPose) {
        committedGirlPose = nextGirlPose;
        setGirlPose(nextGirlPose);
      }
      if (nextPuppyPose !== committedPuppyPose) {
        committedPuppyPose = nextPuppyPose;
        setPuppyPose(nextPuppyPose);
      }
      if (girl.facing !== committedGirlFacing) {
        committedGirlFacing = girl.facing;
        setGirlFacing(girl.facing);
      }
      if (puppy.facing !== committedPuppyFacing) {
        committedPuppyFacing = puppy.facing;
        setPuppyFacing(puppy.facing);
      }

      const strideStep = isActivelyScrolling
        ? budget.characterScrollingStrideStep
        : budget.characterStrideStep;
      if (girlStepping && Math.abs(girl.stride - committedWalkPhase) >= strideStep) {
        committedWalkPhase = girl.stride;
        setWalkPhase(girl.stride);
      }
      if (puppyStepping && Math.abs(puppy.stride - committedPuppyWalkPhase) >= strideStep) {
        committedPuppyWalkPhase = puppy.stride;
        setPuppyWalkPhase(puppy.stride);
      }

      const nextJumpArc = nextPuppyPose === 'jumping' ? puppy.jumpProgress : 0;
      const jumpStep = budget.characterJumpStep;
      if (Math.abs(nextJumpArc - committedJumpArc) > jumpStep) {
        committedJumpArc = nextJumpArc;
        setPuppyJumpArc(nextJumpArc);
      }

      // On mobile, only commit anchorX while a thought bubble is visible (hover bubble is desktop-only)
      if (!mobileNow || thoughtVisibleRef.current) {
        const roundedAnchorX = Math.round(girl.x);
        if (Math.abs(roundedAnchorX - committedAnchorX) >= (mobileNow ? 5 : 2)) {
          committedAnchorX = roundedAnchorX;
          setGirlAnchorX(roundedAnchorX);
        }
      }

      const roundedHeadTilt = Number(girl.headTilt.toFixed(1));
      const headTiltStep = budget.characterHeadTiltStep;
      if (
        Math.abs(roundedHeadTilt - committedHeadTilt) >= headTiltStep ||
        (targetHeadTilt === 0 && committedHeadTilt !== 0 && Math.abs(roundedHeadTilt) < 0.1)
      ) {
        committedHeadTilt =
          targetHeadTilt === 0 && Math.abs(roundedHeadTilt) < 0.1 ? 0 : roundedHeadTilt;
        setHeadTilt(committedHeadTilt);
      }

      // Auto-sleep the physics loop when characters have completely settled into a stationary state
      // (questionnaire tree rest, seated breathing, or pre-character intro). Wakes cleanly on state/scroll change.
      const girlSettled =
        Math.abs(dxGirl) < 0.12 &&
        Math.abs(targetGirlY - girl.y) < 0.12 &&
        Math.abs(targetGirlScale - girl.scale) < 0.004 &&
        girlSpeed < 0.12;
      const puppySettled =
        Math.abs(dxPuppy) < 0.12 &&
        Math.abs(targetPuppyY - puppy.y) < 0.12 &&
        Math.abs(targetPuppyScale - puppy.scale) < 0.004 &&
        puppySpeed < 0.12;
      const headSettled = Math.abs(targetHeadTilt - girl.headTilt) < 0.12 && committedHeadTilt === 0;
      const shouldSleep =
        introPhaseRef.current < 2 ||
        (isBreathingSeated && girlSettled && puppySettled && headSettled) ||
        (isScrollingToQuiz &&
          girl.seatedAtTree &&
          puppy.seatedAtTree &&
          nextPuppyPose === 'sleeping' &&
          girlSettled &&
          puppySettled &&
          headSettled);

      if (shouldSleep) {
        // Snap sub-pixel residuals cleanly onto exact targets before resting so transforms never drift
        if (introPhaseRef.current >= 2) {
          girl.x = targetGirlX;
          girl.y = targetGirlY;
          girl.scale = targetGirlScale;
          girl.vx = 0;
          girl.headTilt = targetHeadTilt;
          puppy.x = targetPuppyX;
          puppy.y = targetPuppyY;
          puppy.scale = targetPuppyScale;
          puppy.vx = 0;
          girlXRef.current = girl.x;

          if (girlContainerRef.current) {
            const finalGirlT = `translate3d(${girl.x.toFixed(2)}vw, ${girl.y.toFixed(2)}vh, 0) translate(-50%, -50%) scale(${girl.scale.toFixed(3)})`;
            if (finalGirlT !== lastGirlTransform) {
              lastGirlTransform = finalGirlT;
              girlContainerRef.current.style.transform = finalGirlT;
            }
          }
          if (puppyContainerRef.current) {
            const finalPuppyT = `translate3d(${puppy.x.toFixed(2)}vw, ${puppy.y.toFixed(2)}vh, 0) translate(-50%, -50%) scale(${puppy.scale.toFixed(3)})`;
            if (finalPuppyT !== lastPuppyTransform) {
              lastPuppyTransform = finalPuppyT;
              puppyContainerRef.current.style.transform = finalPuppyT;
            }
          }
        }
        rafId = 0;
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const startLoop = () => {
      if (rafId || !lifecycleRef.current.canRunCharacterPhysics) return;
      lastTime = performance.now();
      lastFrameAt = 0;
      rafId = requestAnimationFrame(tick);
    };

    resumePhysicsLoopRef.current = startLoop;

    const onResize = () => {
      cachedVw = window.innerWidth;
      startLoop();
    };
    window.addEventListener('resize', onResize, { passive: true });

    let prevCanRun = lifecycleRef.current.canRunCharacterPhysics;
    const unsubscribeLifecycle = subscribeLifecycle((snapshot) => {
      if (!snapshot.canRunCharacterPhysics) {
        prevCanRun = false;
        stopLoop();
        return;
      }

      // Resume when returning from hidden tab / mobile chat overlay, or when Hero becomes active
      if (!prevCanRun || (snapshot.isHeroVisible && !snapshot.isScrolling && breathingStatusRef.current === 'idle')) {
        prevCanRun = true;
        startLoop();
      }
    });

    startLoop();

    return () => {
      resumePhysicsLoopRef.current = null;
      unsubscribeLifecycle();
      window.removeEventListener('resize', onResize);
      stopLoop();
    };
  }, [useStaticCharacterTransitions, reducedMotion, scrollProgressRef, leadButterflyRef, lifecycleRef, subscribeLifecycle]);

  const showCanopyPetals =
    scrollZone === 'tree' || scrollZone === 'settled' || scrollZone === 'bottom';
  const easedBreath = 0.5 - Math.cos(slowBreathing.phaseProgress * Math.PI) / 2;
  const rawBreatheGlow =
    slowBreathing.status === 'active' || slowBreathing.status === 'paused'
      ? slowBreathing.phase === 'inhale'
        ? 0.2 + easedBreath * 0.55
        : slowBreathing.phase === 'hold'
          ? 0.78
          : slowBreathing.phase === 'exhale'
            ? 0.75 - easedBreath * 0.55
            : 0.2
      : 0.15;

  // Quantize ambient sky glow lightly so PanoramicBackdrop avoids unnecessary 60Hz SVG diffs
  const quantizedBreatheGlow = Math.round(rawBreatheGlow * 25) / 25;

  const charactersVisible = introPhase >= 2;
  const isInBreathingMode = slowBreathing.status !== 'idle';
  const showChatInviteBubble =
    charactersVisible && !isChatOpen && (isGirlHovered || isGirlFocusVisible);

  // Keep the hover invitation bubble cleanly inside the viewport near left/right edges
  const inviteHorizontalShift =
    girlAnchorX >= 80 ? '-74%' : girlAnchorX <= 22 ? '-22%' : '-50%';

  const promoteCharacterLayer =
    !isMobile && performanceBudget.profile !== 'low' ? 'will-change-transform' : '';
  const mobileCharacterTransition =
    !performanceBudget.enableCharacterChase && !reducedMotion
      ? 'transition-transform duration-700 ease-out'
      : '';

  return (
    <div
      className={`storybook-stage-fixed pointer-events-none z-0 overflow-hidden select-none transition-opacity duration-500 ${
        isBackgroundSuspended ? 'animations-paused' : ''
      }`}
      style={{ opacity: introPhase >= 1 ? 1 : 0 }}
    >
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <PanoramicBackdrop
          scrollProgressRef={scrollProgressRef}
          backdropApplyRef={backdropApplyRef}
          breatheGlow={quantizedBreatheGlow}
          reducedMotion={reducedMotion}
          performanceBudget={performanceBudget}
        />
      </div>

      {/* LIVING CHARACTERS + ANCHORED BUBBLES (Always layered in front of trees & foreground flowers) */}
      <div
        className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-1000"
        style={{ opacity: charactersVisible ? 1 : 0 }}
      >
        {/* Fluffy White Puppy Companion */}
        <div
          ref={puppyContainerRef}
          aria-hidden="true"
          className={`pointer-events-none absolute left-0 top-0 z-10 ${promoteCharacterLayer} ${mobileCharacterTransition}`}
          style={{
            width: 'clamp(74px, 8vw, 120px)',
            transform: isMobile
              ? `translate3d(48vw, 83${MOBILE_STAGE_VH_UNIT}, 0) translate(-50%, -50%) scale(0.82)`
              : 'translate3d(63.5vw, 77.5vh, 0) translate(-50%, -50%) scale(0.94)',
          }}
        >
          <StorybookPuppy
            pose={puppyPose}
            facing={puppyFacing}
            walkPhase={puppyWalkPhase}
            jumpArc={puppyJumpArc}
            isBlinking={isPuppyBlinking}
            reducedMotion={reducedMotion}
          />
        </div>

        {/* The Girl — preserved illustration & positioning, now interactive entry point to MindScope Companion */}
        <div
          ref={girlContainerRef}
          className={`pointer-events-none absolute left-0 top-0 z-20 ${promoteCharacterLayer} ${mobileCharacterTransition}`}
          style={{
            width: 'clamp(104px, 11.2vw, 166px)',
            transform: isMobile
              ? `translate3d(68vw, 77.5${MOBILE_STAGE_VH_UNIT}, 0) translate(-50%, -50%) scale(0.92)`
              : 'translate3d(75vw, 71vh, 0) translate(-50%, -50%) scale(1.04)',
          }}
        >
          <BreathingCountdownBubble
            status={slowBreathing.status}
            phase={slowBreathing.phase}
            secondsLeft={slowBreathing.secondsLeft}
            phaseProgress={slowBreathing.phaseProgress}
            showCompletionMessage={slowBreathing.showCompletionMessage}
            reducedMotion={reducedMotion}
          />
          <ThoughtBubble
            text={activeThought}
            visible={thoughtVisible && !isInBreathingMode && !showChatInviteBubble}
            anchorXPercent={girlAnchorX}
            isMobile={isMobile}
          />

          {/* Subtle warm cream & sage speech bubble shown ONLY on desktop hover or keyboard focus */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute z-30 select-none ${
              isInBreathingMode ? 'left-[78%] bottom-[64%]' : 'left-1/2 bottom-[89%]'
            }`}
            style={{
              transform: `translate3d(${inviteHorizontalShift}, ${
                showChatInviteBubble ? '0px' : '8px'
              }, 0) scale(${showChatInviteBubble ? 1 : 0.94})`,
              opacity: showChatInviteBubble ? 1 : 0,
              transition: reducedMotion
                ? 'opacity 180ms ease'
                : 'opacity 260ms cubic-bezier(0.22, 1, 0.36, 1), transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <div className="relative whitespace-nowrap rounded-[16px_12px_18px_13px/13px_16px_12px_15px] border-[1.4px] border-[#68794F]/55 bg-[#FFFCF5]/96 px-3.5 py-2 text-[13px] font-medium tracking-[0.01em] text-[#302E26] shadow-[2.5px_3.5px_0_rgba(104,121,79,0.18),0_8px_18px_-10px_rgba(48,46,38,0.28)]">
              <span className="inline-flex items-center gap-1">
                <span>Do you wanna talk?</span>
                <span aria-hidden="true">🌿</span>
              </span>
              {/* Soft matching rounded speech tail */}
              <span className="absolute -bottom-[6px] left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 rounded-br-[3px] border-r-[1.4px] border-b-[1.4px] border-[#68794F]/55 bg-[#FFFCF5]" />
            </div>
          </div>

          <button
            type="button"
            tabIndex={charactersVisible ? 0 : -1}
            aria-label="Talk with MindScope Companion"
            aria-haspopup="dialog"
            aria-expanded={isChatOpen}
            onClick={(e) => {
              e.stopPropagation();
              setIsGirlHovered(false);
              setIsGirlFocusVisible(false);
              onOpenChat();
            }}
            onPointerEnter={(e) => {
              if (e.pointerType !== 'touch') {
                setIsGirlHovered(true);
              }
            }}
            onPointerLeave={() => {
              setIsGirlHovered(false);
            }}
            onFocus={(e) => {
              if (e.target.matches(':focus-visible')) {
                setIsGirlFocusVisible(true);
              }
            }}
            onBlur={() => {
              setIsGirlFocusVisible(false);
            }}
            className={`group block w-full cursor-pointer border-0 bg-transparent p-0 text-left focus-visible:rounded-[26px] focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-offset-4 focus-visible:outline-[#68794F] ${
              charactersVisible ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <StorybookGirl
              pose={girlPose}
              facing={girlFacing}
              walkPhase={walkPhase}
              headTilt={headTilt}
              isBlinking={isBlinking}
              breathPhase={
                slowBreathing.status === 'completed' ? 'rest' : slowBreathing.phase
              }
              breathProgress={
                slowBreathing.status === 'completed' ? 1 : slowBreathing.phaseProgress
              }
              isRelaxedCompletion={
                slowBreathing.status === 'completed' ||
                (slowBreathing.status === 'closing' && slowBreathing.phase === 'rest')
              }
              reducedMotion={reducedMotion}
            />
          </button>
        </div>
      </div>

      {/* Occasional falling petals & sunlit motes (memoized so character ticks never reconcile them) */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <AmbientPetalsOverlay
          introVisible={introPhase >= 1}
          showCanopyPetals={showCanopyPetals}
          isMobile={isMobile}
          reducedMotion={reducedMotion}
          performanceBudget={performanceBudget}
        />
      </div>

      {/* Pre-baked lightweight cotton paper grain overlay (skipped on mobile & low-performance devices) */}
      {performanceBudget.profile !== 'low' && (
        <div
          className="watercolor-paper-grain pointer-events-none absolute inset-0 hidden opacity-[0.38] md:block"
          aria-hidden="true"
        />
      )}
    </div>
  );
  }
);
StorybookWorldStage.displayName = 'StorybookWorldStage';
