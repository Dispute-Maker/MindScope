import React from 'react';
import type { SlowBreathPhase } from '../../hooks/useSlowBreathing';

export type GirlPose =
  | 'curious'
  | 'idle'
  | 'walking'
  | 'running'
  | 'slow_breathing'
  | 'resting'
  | 'reflecting';

export type PuppyPose =
  | 'curious'
  | 'trotting'
  | 'running'
  | 'jumping'
  | 'sniffing'
  | 'sitting'
  | 'sleeping';

interface GirlProps {
  pose: GirlPose;
  facing?: 'left' | 'right';
  walkPhase?: number;
  headTilt?: number;
  isBlinking?: boolean;
  breathPhase?: SlowBreathPhase;
  breathProgress?: number; // 0..1 within current INHALE or EXHALE phase
  isRelaxedCompletion?: boolean;
  reducedMotion?: boolean;
  className?: string;
}

/**
 * The Girl — consistent hand-painted storybook character across every scene.
 * Preserves her exact hero identity (soft dark bob with loose strands, rosy cheeks,
 * sage-cream linen tunic, muted-rose collar tie, dusty-slate trousers, brown shoes).
 *
 * When pose === 'slow_breathing', she stays standing naturally in her Hero spot and
 * visibly performs gentle two-phase INHALE / EXHALE slow breathing (no HOLD phase,
 * no sitting down, no strained or red face).
 */
export const StorybookGirl: React.FC<GirlProps> = React.memo(({
  pose,
  facing = 'left',
  walkPhase = 0,
  headTilt = 0,
  isBlinking = false,
  breathPhase = 'inhale',
  breathProgress = 0,
  isRelaxedCompletion = false,
  reducedMotion = false,
  className = '',
}) => {
  const isSlowBreathing = pose === 'slow_breathing';
  const isSeated = pose === 'resting' || pose === 'reflecting' || isSlowBreathing;
  const isMoving = pose === 'walking' || pose === 'running';
  const isRunning = pose === 'running';

  // Articulated limb choreography (idle subtle breathing & hair sway run smoothly on GPU via CSS)
  const strideWave = isMoving ? Math.sin(walkPhase) : 0;
  const strideCos = isMoving ? Math.cos(walkPhase) : 0;
  const bobY = isMoving ? Math.abs(strideWave) * (isRunning ? -5.8 : -3.2) : 0;

  const legSwing = strideWave * (isRunning ? 26 : 15);
  const armSwing = strideWave * (isRunning ? 24 : 13);
  const torsoLean = isRunning ? -6 : pose === 'walking' ? -2.2 : 0;
  const tunicFlare = strideWave * (isRunning ? 4.2 : 2.1);
  const hairDrift = isMoving
    ? (isRunning ? 5.0 : 2.4) + strideCos * (isRunning ? 2.2 : 1.1)
    : 0;

  // Synchronized 4-phase INHALE -> HOLD -> EXHALE -> REST breathing curves:
  // 1. INHALE: chest rises smoothly, face stays completely relaxed & natural
  // 2. HOLD: chest stays held full, cheeks gradually become rosy-red with cute puffed-cheek effort
  // 3. EXHALE: rosy redness & puffiness gradually fade back to normal as shoulders soften
  // 4. REST: calm relaxed smile & normal expression before the next breath
  const easedPhase = 0.5 - Math.cos(breathProgress * Math.PI) / 2;
  const breathDepth = isSlowBreathing
    ? breathPhase === 'inhale'
      ? easedPhase
      : breathPhase === 'hold'
        ? 1
        : breathPhase === 'exhale'
          ? 1 - easedPhase
          : 0
    : 0;

  // Smooth rosy flush & puffed-cheek intensity: ONLY builds during HOLD and gradually fades during EXHALE
  const holdFlush = isSlowBreathing
    ? breathPhase === 'hold'
      ? 1 - Math.pow(1 - breathProgress, 1.7)
      : breathPhase === 'exhale'
        ? Math.max(0, Math.pow(1 - Math.min(1, breathProgress * 1.45), 1.4))
        : 0
    : 0;

  const shoulderLift = isSlowBreathing ? -4.8 * breathDepth : 0;
  const chestScaleX = isSlowBreathing ? 1 + 0.056 * breathDepth : 1;
  const chestScaleY = isSlowBreathing ? 1 + 0.032 * breathDepth : 1;
  const armBreathLift = isSlowBreathing ? 5.2 * breathDepth : 0;
  const cheekPuff = holdFlush;
  const exhaleFloat = isSlowBreathing && breathPhase === 'exhale' ? breathProgress : 0;

  // Smooth RGB color blend for cheeks: soft peach-pink (#E39B94) -> warm rosy-red (#DA5355) during HOLD
  const cheekR = Math.round(227 + (218 - 227) * holdFlush);
  const cheekG = Math.round(155 + (83 - 155) * holdFlush);
  const cheekB = Math.round(148 + (85 - 148) * holdFlush);
  const cheekFill = `rgb(${cheekR}, ${cheekG}, ${cheekB})`;
  const rosyOpacity = isSlowBreathing ? 0.46 + 0.44 * holdFlush : 0.5;

  const flipX = isSlowBreathing ? 1 : facing === 'right' ? -1 : 1;

  return (
    <svg
      viewBox="0 0 140 190"
      className={`overflow-visible ${className}`}
      role="img"
      aria-label={
        isSlowBreathing
          ? `The girl seated beneath the flowering tree, ${
              breathPhase === 'inhale'
                ? 'breathing in slowly'
                : breathPhase === 'hold'
                  ? 'holding her breath gently with rosy puffed cheeks'
                  : breathPhase === 'exhale'
                    ? 'breathing out slowly'
                    : 'resting peacefully'
            }`
          : isSeated
            ? 'The girl relaxing peacefully beneath the pink flowering tree'
            : 'The girl following butterflies through the countryside meadow'
      }
    >
      {/* Delicate expanding/softening watercolor breath halo behind the seated girl during slow breathing */}
      {isSlowBreathing && (
        <g
          style={{ transition: 'opacity 1200ms ease-out' }}
          opacity={isRelaxedCompletion ? 0 : 0.44 + breathDepth * 0.34}
        >
          <circle
            cx="70"
            cy="112"
            r={40 + breathDepth * 24}
            fill="url(#blossom-cloud-pink)"
          />
          <circle
            cx="70"
            cy="112"
            r={25 + breathDepth * 15}
            fill="url(#sunlight-glow)"
          />
        </g>
      )}

      <g
        transform={`translate(70, ${isSeated ? 105 : 95 + bobY}) scale(${flipX}, 1) rotate(${torsoLean}) translate(-70, -95)`}
      >
        {/* Grounded 2-layer watercolor contact shadow (soft ambient penumbra + crisp shoe/seated contact) */}
        <ellipse
          cx="70"
          cy={isSeated ? 168.5 : 176.5}
          rx={isSeated ? 43 : isRunning ? 22 : 27}
          ry={isSeated ? 9.5 : 6.8}
          fill="#455635"
          opacity={isRunning ? 0.2 : 0.28}
        />
        <ellipse
          cx="70"
          cy={isSeated ? 167.2 : 174.6}
          rx={isSeated ? 31 : isRunning ? 14 : 18}
          ry={isSeated ? 5.2 : 3.6}
          fill="#2F3B23"
          opacity={isRunning ? 0.19 : 0.28}
        />

        {isSeated ? (
          /* SEATED POSE — grounded legs & feet with visibly breathing chest, shoulders & arms during slow_breathing */
          <g>
            {/* Folded seated legs & brown shoes clearly visible on the foreground path */}
            <path
              d="M52 142 C40 146, 36 161, 51 166 C66 170, 89 169, 97 161 C104 154, 96 144, 84 142 Z"
              fill="#61737E"
              stroke="#3B312B"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <ellipse
              cx="45"
              cy="163"
              rx="8.5"
              ry="4.8"
              transform="rotate(-12 45 163)"
              fill="#6E513F"
              stroke="#3B312B"
              strokeWidth="1.4"
            />
            <ellipse
              cx="94"
              cy="162"
              rx="8.5"
              ry="4.8"
              transform="rotate(10 94 162)"
              fill="#6E513F"
              stroke="#3B312B"
              strokeWidth="1.4"
            />

            {/* Seated upper body: chest & shoulders gently rise on INHALE and relax on EXHALE */}
            <g
              className={
                isRelaxedCompletion && !reducedMotion ? 'animate-idle-breathe' : undefined
              }
            >
            <g
              transform={
                isSlowBreathing
                  ? `translate(70, 152) scale(${chestScaleX}, ${chestScaleY}) translate(-70, ${-152 + shoulderLift})`
                  : undefined
              }
            >
              <path
                d="M54 96 C47 115, 43 136, 45 152 C57 157, 84 157, 96 151 C96 135, 91 114, 84 96 C76 92, 62 92, 54 96 Z"
                fill="url(#girl-tunic-wash)"
                stroke="#3B312B"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              {/* Subtle 2D watercolor tunic shading along lower hem & sunlit upper shoulder */}
              <path
                d="M46 144 C59 149, 82 149, 95 143 L96 151 C84 157, 57 157, 45 152 Z"
                fill="#7D8D6A"
                opacity="0.3"
              />
              <path
                d="M56 98 C64 95, 76 95, 83 98"
                fill="none"
                stroke="#FFFDF7"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.62"
              />
              <path
                d="M61 95 C67 101, 74 101, 79 95"
                fill="none"
                stroke="#C7817A"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <path
                d="M64 108 C62 124, 61 138, 62 150 M77 109 C79 124, 80 138, 79 149"
                stroke="#7B8A68"
                strokeWidth="1.15"
                strokeLinecap="round"
                opacity="0.62"
                fill="none"
              />
              {/* Left arm gently lifting slightly with each inhale and softening on exhale */}
              <g transform={isSlowBreathing ? `rotate(${armBreathLift} 53 103)` : undefined}>
                <path
                  d="M53 103 C46 119, 47 134, 60 139"
                  fill="none"
                  stroke="#3B312B"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                />
                <path
                  d="M53 103 C46 119, 47 134, 60 139"
                  fill="none"
                  stroke="#ECE6D7"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                />
                <circle cx="62" cy="139" r="3.6" fill="#F6E2D1" stroke="#3B312B" strokeWidth="1.2" />
              </g>
              {/* Right arm gently lifting slightly with each inhale and softening on exhale */}
              <g transform={isSlowBreathing ? `rotate(${-armBreathLift} 85 103)` : undefined}>
                <path
                  d="M85 103 C92 119, 91 134, 78 139"
                  fill="none"
                  stroke="#3B312B"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                />
                <path
                  d="M85 103 C92 119, 91 134, 78 139"
                  fill="none"
                  stroke="#ECE6D7"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                />
                <circle cx="76" cy="139" r="3.6" fill="#F6E2D1" stroke="#3B312B" strokeWidth="1.2" />
              </g>
            </g>
            </g>
          </g>
        ) : (
          /* STANDING / WALKING / RUNNING POSE */
          <g>
            {/* Back leg */}
            <g transform={`rotate(${-legSwing} 65 135)`}>
              <path
                d={isRunning ? 'M62 132 Q65 151 58 165' : 'M62 132 L60 166'}
                fill="none"
                stroke="#4F606B"
                strokeWidth="7.5"
                strokeLinecap="round"
              />
              <path
                d={isRunning ? 'M62 132 Q65 151 58 165' : 'M62 132 L60 166'}
                fill="none"
                stroke="#3B312B"
                strokeWidth="1.3"
                strokeLinecap="round"
                opacity="0.38"
              />
              <ellipse
                cx="56"
                cy="168"
                rx="7.8"
                ry="4.2"
                fill="#614737"
                stroke="#3B312B"
                strokeWidth="1.3"
              />
            </g>

            {/* Front leg */}
            <g transform={`rotate(${legSwing} 75 135)`}>
              <path
                d={isRunning ? 'M75 132 Q72 150 77 166' : 'M75 132 L76 167'}
                fill="none"
                stroke="#61737E"
                strokeWidth="8"
                strokeLinecap="round"
              />
              <ellipse
                cx={isSlowBreathing ? 78 : 72}
                cy="169"
                rx="8"
                ry="4.3"
                fill="#6E513F"
                stroke="#3B312B"
                strokeWidth="1.3"
              />
            </g>

            {/* Upper body gently breathes while standing idle/curious (non-conflicting GPU wrapper) */}
            <g className={!isMoving && !reducedMotion ? 'animate-idle-breathe' : undefined}>
              <g
                transform={`translate(70, 142) scale(${chestScaleX}, 1) translate(-70, ${-142 + shoulderLift})`}
              >
                {/* Left / Back arm */}
                <g
                  transform={`rotate(${
                    isSlowBreathing
                      ? armBreathLift
                      : armSwing + (pose === 'curious' ? 18 : isRunning ? 26 : 6)
                  } 56 101)`}
                >
                  <path
                    d="M56 101 C49 112, 46 121, 44 128"
                    fill="none"
                    stroke="#3B312B"
                    strokeWidth="6.8"
                    strokeLinecap="round"
                  />
                  <path
                    d="M56 101 C49 112, 46 121, 44 128"
                    fill="none"
                    stroke="#E2DEC9"
                    strokeWidth="4.4"
                    strokeLinecap="round"
                  />
                  <circle
                    cx="43.5"
                    cy="129"
                    r="3.4"
                    fill="#F8E4D2"
                    stroke="#3B312B"
                    strokeWidth="1.2"
                  />
                </g>

                {/* Flowing sage-cream linen tunic */}
                <path
                  d={`M56 95 C49 112, 45 128, ${47 - tunicFlare} 144 C60 148, 81 148, ${93 + tunicFlare} 143 C93 127, 89 111, 82 95 C75 91, 63 91, 56 95 Z`}
                  fill="url(#girl-tunic-wash)"
                  stroke="#3B312B"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                {/* Subtle 2D watercolor depth shading along lower tunic edge & warm sunlit shoulder rim */}
                <path
                  d={`M${48 - tunicFlare * 0.7} 137 C60 141, 80 141, ${92 + tunicFlare * 0.7} 136 L${93 + tunicFlare} 143 C81 148, 60 148, ${47 - tunicFlare} 144 Z`}
                  fill="#7D8D6A"
                  opacity="0.28"
                />
                <path
                  d="M58 96.5 C65 93.8, 75 93.8, 81 96.5"
                  fill="none"
                  stroke="#FFFDF7"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  opacity="0.62"
                />
              {/* Soft muted-rose collar tie */}
              <path
                d="M61 95 C67 101, 74 101, 79 95"
                fill="none"
                stroke="#C7817A"
                strokeWidth="2.45"
                strokeLinecap="round"
              />
              <path
                d={`M65 98 L${62 + hairDrift * 0.3} 106 M73 98 L${75 + hairDrift * 0.3} 105`}
                stroke="#C7817A"
                strokeWidth="1.85"
                strokeLinecap="round"
                opacity="0.9"
              />
              {/* Cloth fold lines */}
              <path
                d="M65 108 C64 121, 63 132, 64 142 M77 109 C78 122, 79 133, 78 141"
                stroke="#7B8A68"
                strokeWidth="1.12"
                strokeLinecap="round"
                opacity="0.62"
                fill="none"
              />

              {/* Right / Front arm */}
              <g transform={`rotate(${isSlowBreathing ? -armBreathLift : -armSwing} 82 101)`}>
                <path
                  d="M82 101 C88 112, 90 121, 91 128"
                  fill="none"
                  stroke="#3B312B"
                  strokeWidth="6.8"
                  strokeLinecap="round"
                />
                <path
                  d="M82 101 C88 112, 90 121, 91 128"
                  fill="none"
                  stroke="#F0EBDC"
                  strokeWidth="4.4"
                  strokeLinecap="round"
                />
                <circle
                  cx="91.5"
                  cy="129.5"
                  r="3.4"
                  fill="#F6E2D1"
                  stroke="#3B312B"
                  strokeWidth="1.2"
                />
              </g>
              </g>
            </g>
          </g>
        )}

        {/* HEAD & SIGNATURE SOFT DARK BOB HAIRCUT (100% consistent identity + smooth GPU micro-sway) */}
        <g
          transform={`translate(0, ${shoulderLift}) rotate(${
            isSlowBreathing
              ? Number((shoulderLift * 0.45).toFixed(2))
              : pose === 'curious'
                ? -4 + headTilt
                : pose === 'reflecting'
                  ? 3
                  : headTilt
          } 70 88)`}
        >
          <g className={!isMoving && !isSlowBreathing && !reducedMotion ? 'animate-girl-head-sway' : undefined}>
          {/* Neck */}
          <path
            d="M66 87 L66 96 M73 87 L73 96"
            stroke="#3B312B"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          <rect x="66.5" y="87" width="6" height="9" fill="#F3DCC9" />

          {/* Back hair volume (preserved dark sepia bob with gentle sunlit-crown gradient) */}
          <path
            d={`M46 66 C45 48, 56 37, 71 37 C86 37, 96 49, 95 68 C94 80, ${91 + hairDrift} 88, ${86 + hairDrift} 90 C80 92, 58 91, ${51 + hairDrift} 89 C46 86, 46 77, 46 66 Z`}
            fill="url(#girl-hair-wash)"
            stroke="#29201C"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />

          {/* Face oval — stays relaxed during INHALE/REST, subtly puffs lower cheeks during HOLD */}
          <ellipse
            cx={isSlowBreathing ? 70 : 68}
            cy="68"
            rx={16.5 + cheekPuff * 2.2}
            ry={17.5 + cheekPuff * 0.45}
            fill="#F9E6D5"
            stroke="#3B312B"
            strokeWidth="1.35"
          />
          {/* Whisper-soft warm watercolor jaw contour shadow for natural directional volume */}
          <path
            d={
              isSlowBreathing
                ? 'M58 80.5 C64 84.8, 76 84.8, 82 79.5'
                : 'M56 80.5 C62 84.8, 74 84.8, 80 79.5'
            }
            fill="none"
            stroke="#E2BEA7"
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.34"
          />

          {/* Soft overall warm flushed face wash that gradually blooms ONLY during HOLD and fades on EXHALE */}
          {holdFlush > 0.02 && (
            <ellipse
              cx="70"
              cy="71"
              rx={15.2 + cheekPuff * 1.9}
              ry="13.5"
              fill="#E56E6C"
              opacity={holdFlush * 0.24}
            />
          )}

          {/* Expressive rosy cheeks — gradually blush rosy-red & puff gently during HOLD, then fade back on EXHALE */}
          <ellipse
            cx={isSlowBreathing ? 58.6 - cheekPuff * 1.8 : 58.5}
            cy={73 + cheekPuff * 0.6}
            rx={4.2 + cheekPuff * 2.9}
            ry={2.8 + cheekPuff * 2.1}
            fill={cheekFill}
            opacity={rosyOpacity}
          />
          <ellipse
            cx={isSlowBreathing ? 81.4 + cheekPuff * 1.8 : 75.5}
            cy={73 + cheekPuff * 0.6}
            rx={4.2 + cheekPuff * 2.9}
            ry={2.8 + cheekPuff * 2.1}
            fill={cheekFill}
            opacity={rosyOpacity}
          />

          {/* Cute hand-drawn puffed-cheek highlight curves visible gently during HOLD */}
          {cheekPuff > 0.08 && (
            <g
              stroke="#B24A49"
              strokeWidth="1.1"
              fill="none"
              strokeLinecap="round"
              opacity={cheekPuff * 0.72}
            >
              <path d="M55.2 71.2 C53.4 73.2, 53.6 76.2, 55.8 77.6" />
              <path d="M84.8 71.2 C86.6 73.2, 86.4 76.2, 84.2 77.6" />
            </g>
          )}

          {/* EXPRESSIVE FACIAL FEATURES */}
          {isSlowBreathing ? (
            /* Synchronized 4-phase storybook breathing faces (INHALE / HOLD / EXHALE / REST) */
            <g>
              {breathPhase === 'inhale' ? (
                /* 1. INHALE: completely relaxed natural face, serene eyes, gentle breath in */
                <g>
                  {isBlinking ? (
                    <g stroke="#332822" strokeWidth="1.3" fill="none" strokeLinecap="round">
                      <path d="M59.5 67 Q62.5 68.8 65.5 67" />
                      <path d="M74.5 67 Q77.5 68.8 80.5 67" />
                    </g>
                  ) : (
                    <>
                      <circle cx="62.5" cy="66.8" r="1.8" fill="#2E241E" />
                      <circle cx="77.5" cy="66.8" r="1.8" fill="#2E241E" />
                      <circle cx="61.9" cy="66.1" r="0.6" fill="#FFFFFF" opacity="0.9" />
                      <circle cx="76.9" cy="66.1" r="0.6" fill="#FFFFFF" opacity="0.9" />
                    </>
                  )}
                  <path
                    d="M59.2 62.2 Q62.5 60.8 65.5 62.2 M74.5 62.2 Q77.5 60.8 80.8 62.2"
                    stroke="#4A3C34"
                    strokeWidth="1.0"
                    strokeLinecap="round"
                    fill="none"
                  />
                  <ellipse
                    cx="70"
                    cy="75.4"
                    rx={1.4 + breathDepth * 0.75}
                    ry={1.1 + breathDepth * 0.65}
                    fill="#DFABA4"
                    stroke="#4A3931"
                    strokeWidth="1.05"
                  />
                </g>
              ) : breathPhase === 'hold' ? (
                /* 2. HOLD: cute gently focused eyes + puffed-cheek sealed-lips breath hold */
                <g>
                  <circle cx="62.5" cy="66.6" r="1.85" fill="#2E241E" />
                  <circle cx="77.5" cy="66.6" r="1.85" fill="#2E241E" />
                  <circle cx="61.9" cy="65.9" r="0.62" fill="#FFFFFF" opacity="0.92" />
                  <circle cx="76.9" cy="65.9" r="0.62" fill="#FFFFFF" opacity="0.92" />
                  {/* Playful gentle concentration brows */}
                  <path
                    d="M59.2 62.0 Q62.5 61.3 65.6 62.9 M80.8 62.0 Q77.5 61.3 74.4 62.9"
                    stroke="#4A3C34"
                    strokeWidth="1.05"
                    strokeLinecap="round"
                    fill="none"
                  />
                  {/* Cute sealed puffed-cheek mouth ("mm") */}
                  <path
                    d="M66.2 75.5 Q68.1 74.4 70 75.6 Q71.9 74.4 73.8 75.5"
                    fill="none"
                    stroke="#4A3931"
                    strokeWidth="1.35"
                    strokeLinecap="round"
                  />
                  <path
                    d="M65.8 74.4 Q65.0 75.6 65.8 76.8 M74.2 74.4 Q75.0 75.6 74.2 76.8"
                    fill="none"
                    stroke="#4A3931"
                    strokeWidth="1.0"
                    strokeLinecap="round"
                    opacity={0.4 + cheekPuff * 0.5}
                  />
                </g>
              ) : breathPhase === 'exhale' ? (
                /* 3. EXHALE: peaceful closed eyes + gentle sigh transitioning into a soft smile as flush fades */
                <g stroke="#332822" strokeWidth="1.35" fill="none" strokeLinecap="round">
                  <path d="M59.2 67.2 C60.8 69.3, 63.8 69.3, 65.4 67.2" />
                  <path d="M74.6 67.2 C76.2 69.3, 79.2 69.3, 80.8 67.2" />
                  <path
                    d="M59.4 62.8 Q62.5 62.0 65.4 62.8 M74.6 62.8 Q77.5 62.0 80.6 62.8"
                    stroke="#4A3C34"
                    strokeWidth="0.95"
                  />
                  {breathProgress < 0.7 ? (
                    <ellipse
                      cx="70"
                      cy="75.7"
                      rx={1.9 - breathProgress * 0.5}
                      ry={1.6 - breathProgress * 0.4}
                      fill="#D5968F"
                      stroke="#4A3931"
                      strokeWidth="1.05"
                    />
                  ) : (
                    <path d="M66.2 75.2 Q70 78.0 73.8 75.2" strokeWidth="1.25" />
                  )}
                </g>
              ) : (
                /* 4. REST: normal relaxed serene smiling expression before next breath */
                <g>
                  {isBlinking ? (
                    <g stroke="#332822" strokeWidth="1.3" fill="none" strokeLinecap="round">
                      <path d="M59.4 67 Q62.5 68.8 65.6 67" />
                      <path d="M74.4 67 Q77.5 68.8 80.6 67" />
                    </g>
                  ) : (
                    <>
                      <circle cx="62.5" cy="66.8" r="1.75" fill="#2E241E" />
                      <circle cx="77.5" cy="66.8" r="1.75" fill="#2E241E" />
                      <circle cx="61.9" cy="66.1" r="0.58" fill="#FFFFFF" opacity="0.88" />
                      <circle cx="76.9" cy="66.1" r="0.58" fill="#FFFFFF" opacity="0.88" />
                    </>
                  )}
                  <path
                    d="M59.6 63.0 Q62.5 62.2 65.4 63.0 M74.6 63.0 Q77.5 62.2 80.4 63.0"
                    stroke="#4A3C34"
                    strokeWidth="0.95"
                    strokeLinecap="round"
                    fill="none"
                  />
                  <path
                    d="M66.4 75.2 Q70 77.8 73.6 75.2"
                    fill="none"
                    stroke="#5A4439"
                    strokeWidth="1.25"
                    strokeLinecap="round"
                  />
                </g>
              )}
            </g>
          ) : pose === 'resting' ? (
            /* Peaceful closed eyes when relaxing beneath the flowering tree */
            <g stroke="#332822" strokeWidth="1.35" fill="none" strokeLinecap="round">
              <path d="M58.5 67.2 C60 69.2, 62.8 69.2, 64.2 67.2" />
              <path d="M70.5 67.2 C72 69.2, 74.8 69.2, 76.2 67.2" />
              <path d="M64.8 75.2 C66.8 76.8, 69.4 76.8, 71.2 75.2" strokeWidth="1.2" />
            </g>
          ) : (
            /* Curious, warm, joyful storybook eyes (with natural blink) */
            <g>
              {isBlinking ? (
                <g stroke="#332822" strokeWidth="1.3" fill="none" strokeLinecap="round">
                  <path d="M59 67 Q61.2 68.6 63.4 67" />
                  <path d="M70.4 67 Q72.6 68.6 74.8 67" />
                </g>
              ) : (
                <>
                  <circle cx="61.2" cy="66.8" r="1.75" fill="#2E241E" />
                  <circle cx="72.6" cy="66.8" r="1.75" fill="#2E241E" />
                  <circle cx="60.6" cy="66.1" r="0.55" fill="#FFFFFF" opacity="0.85" />
                  <circle cx="72.0" cy="66.1" r="0.55" fill="#FFFFFF" opacity="0.85" />
                </>
              )}
              <path
                d={
                  pose === 'curious' || isRunning
                    ? 'M58.5 62.4 Q61 60.8 63.5 62.2 M70.2 62.2 Q72.5 60.8 75 62.4'
                    : 'M58.8 63.2 Q61 62.4 63.2 63.1 M70.4 63.1 Q72.6 62.4 74.8 63.2'
                }
                stroke="#4A3C34"
                strokeWidth="1"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M66.2 70.5 Q65.5 71.6 66.6 72"
                stroke="#8D6E5C"
                strokeWidth="0.95"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d={
                  isRunning
                    ? 'M63.8 75.0 Q67 78.2 70.6 75.0'
                    : 'M64.2 75.2 Q67.2 77.2 70.4 75.2'
                }
                stroke="#5A4439"
                strokeWidth="1.2"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          )}

          {/* Soft dark bob bangs & framing side locks (smooth breeze sway when idle) */}
          <path
            d="M49 62 C52 46, 63 40, 75 41 C85 42, 91 50, 92 64 C88 57, 83 54, 78 55 C74 51, 66 51, 61 55 C56 54, 52 57, 49 62 Z"
            fill="url(#girl-hair-wash)"
          />
          <g className={!isMoving && !reducedMotion ? 'animate-girl-hair-sway' : undefined}>
            <path
              d={`M48 68 C44 75, ${43 + hairDrift} 82, ${46 + hairDrift} 88`}
              fill="none"
              stroke="#372C27"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            <path
              d={`M91 65 C96 73, ${97 + hairDrift * 1.1} 81, ${94 + hairDrift} 88`}
              fill="none"
              stroke="#372C27"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          </g>
          {/* Subtle sunlit watercolor crown sheen on her bob for crisp 2D separation */}
          <path
            d="M57 44 C64 39.5, 76 39.5, 84 44"
            fill="none"
            stroke="#7B675B"
            strokeWidth="1.75"
            strokeLinecap="round"
            opacity="0.58"
          />
          <path
            d="M63 42 C60 39, 55 41, 53 44 M76 41 C80 38, 85 40, 88 44"
            fill="none"
            stroke="#59473E"
            strokeWidth="1.15"
            strokeLinecap="round"
            opacity="0.74"
          />
          </g>
        </g>

        {/* SUBTLE FLOATING FLOWERS & SOFT PARTICLES ACCOMPANYING EXHALE */}
        {isSlowBreathing && breathPhase === 'exhale' && !reducedMotion && (
          <g opacity={Math.sin(exhaleFloat * Math.PI) * 0.9}>
            {/* Delicate watercolor breath breeze wisps */}
            <path
              d={`M${66 - exhaleFloat * 24} ${78 + exhaleFloat * 3} Q${52 - exhaleFloat * 32} ${72 - exhaleFloat * 8} ${40 - exhaleFloat * 38} ${80 - exhaleFloat * 12}`}
              fill="none"
              stroke="#E7B7B1"
              strokeWidth="1.25"
              strokeLinecap="round"
              opacity="0.65"
            />
            <path
              d={`M${74 + exhaleFloat * 22} ${79 + exhaleFloat * 2} Q${88 + exhaleFloat * 30} ${71 - exhaleFloat * 10} ${100 + exhaleFloat * 34} ${78 - exhaleFloat * 14}`}
              fill="none"
              stroke="#C9D3B8"
              strokeWidth="1.2"
              strokeLinecap="round"
              opacity="0.6"
            />
            {/* Tiny floating blush petals & miniature meadow flowers */}
            <g transform={`translate(${52 - exhaleFloat * 32}, ${74 - exhaleFloat * 22}) rotate(${exhaleFloat * 110})`}>
              <circle cx="0" cy="-2.4" r="2" fill="#F4CFCB" />
              <circle cx="2.3" cy="0.8" r="2" fill="#F4CFCB" />
              <circle cx="-2.3" cy="0.8" r="2" fill="#F4CFCB" />
              <circle cx="0" cy="0" r="1.2" fill="#E3B977" />
            </g>
            <g transform={`translate(${88 + exhaleFloat * 30}, ${72 - exhaleFloat * 26}) rotate(${-exhaleFloat * 95})`}>
              <circle cx="0" cy="-2.2" r="1.8" fill="#FAF4EC" />
              <circle cx="2.1" cy="0.7" r="1.8" fill="#FAF4EC" />
              <circle cx="-2.1" cy="0.7" r="1.8" fill="#FAF4EC" />
              <circle cx="0" cy="0" r="1.1" fill="#D5947B" />
            </g>
            <ellipse
              cx={68 - exhaleFloat * 16}
              cy={68 - exhaleFloat * 32}
              rx="3.4"
              ry="2"
              transform={`rotate(${exhaleFloat * 80} ${68 - exhaleFloat * 16} ${68 - exhaleFloat * 32})`}
              fill="#E8B6B0"
              opacity="0.85"
            />
            <circle
              cx={79 + exhaleFloat * 18}
              cy={84 - exhaleFloat * 18}
              r="2.4"
              fill="#EBC484"
              opacity="0.82"
            />
          </g>
        )}
      </g>
    </svg>
  );
});
StorybookGirl.displayName = 'StorybookGirl';

interface PuppyProps {
  pose: PuppyPose;
  facing?: 'left' | 'right';
  walkPhase?: number;
  jumpArc?: number;
  isBlinking?: boolean;
  reducedMotion?: boolean;
  className?: string;
}

/**
 * The Puppy — small, fluffy white companion dog with consistent proportions,
 * muted-rose ribbon collar, expressive ears, natural blinking, and lively companion poses.
 */
export const StorybookPuppy: React.FC<PuppyProps> = React.memo(({
  pose,
  facing = 'left',
  walkPhase = 0,
  jumpArc = 0,
  isBlinking = false,
  reducedMotion = false,
  className = '',
}) => {
  const flipX = facing === 'right' ? -1 : 1;
  const isMoving = pose === 'trotting' || pose === 'running';
  const isRunning = pose === 'running';

  const hop =
    pose === 'jumping'
      ? -Math.sin(jumpArc * Math.PI) * 18
      : isMoving
        ? Math.abs(Math.sin(walkPhase + 0.6)) * (isRunning ? -6.2 : -3.6)
        : 0;
  const stride = isMoving ? Math.sin(walkPhase + 0.6) * (isRunning ? 24 : 14) : 0;

  if (pose === 'sleeping') {
    return (
      <svg
        viewBox="0 0 110 80"
        className={`overflow-visible ${className}`}
        role="img"
        aria-label="The small fluffy white puppy resting peacefully curled up"
      >
        <g transform={`translate(55, 44) scale(${flipX}, 1) translate(-55, -44)`}>
          <ellipse cx="56" cy="64.5" rx="35.5" ry="8" fill="#455635" opacity="0.28" />
          <ellipse cx="56" cy="63.6" rx="26" ry="4.4" fill="#2F3B23" opacity="0.26" />
          <g className={reducedMotion ? undefined : 'animate-sleep-breathe'}>
            <path
              d="M27 56 C25 41, 40 31, 61 32 C79 33, 89 44, 86 56 C83 64, 69 66, 53 66 C37 66, 28 63, 27 56 Z"
              fill="url(#puppy-fur-wash)"
              stroke="#4A413A"
              strokeWidth="1.45"
              strokeLinejoin="round"
            />
            <path
              d="M32 58 C42 63, 68 63, 81 58"
              fill="none"
              stroke="#CFC5B5"
              strokeWidth="3.2"
              strokeLinecap="round"
              opacity="0.52"
            />
            {/* Delicate hand-drawn fluffy fur tuft lines (pure white silhouette preserved) */}
            <path
              d="M54 36 C58 35.5, 62 36.2, 66 37.5 M64 46 C67 47.5, 70 47.2, 72 45.5"
              fill="none"
              stroke="#D5CCBE"
              strokeWidth="1.1"
              strokeLinecap="round"
              opacity="0.6"
            />
            <path
              d="M78 44 C86 38, 92 46, 86 54 C81 59, 73 57, 72 52"
              fill="#FCFBF7"
              stroke="#4A413A"
              strokeWidth="1.35"
              strokeLinecap="round"
            />
            <ellipse
              cx="39"
              cy="51"
              rx="15"
              ry="12.5"
              fill="#FFFFFF"
              stroke="#4A413A"
              strokeWidth="1.4"
            />
            <path
              d="M44 42 C51 43, 55 51, 50 56 C46 58, 42 54, 43 48"
              fill="#F5F1E9"
              stroke="#4A413A"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
            <path
              d="M47 57 C52 59, 57 57, 60 53"
              fill="none"
              stroke="#D08982"
              strokeWidth="2.55"
              strokeLinecap="round"
            />
            <path
              d="M31 50.5 C32.8 52.3, 35.5 52.3, 37 50.5"
              fill="none"
              stroke="#3B312B"
              strokeWidth="1.25"
              strokeLinecap="round"
            />
            <ellipse cx="26.5" cy="53.5" rx="2.3" ry="1.8" fill="#362C26" />
            <ellipse cx="32" cy="61.5" rx="6.2" ry="3.4" fill="#FCFBF7" stroke="#4A413A" strokeWidth="1.2" />
          </g>
        </g>
      </svg>
    );
  }

  if (pose === 'sitting') {
    return (
      <svg
        viewBox="0 0 110 92"
        className={`overflow-visible ${className}`}
        role="img"
        aria-label="The small fluffy white puppy sitting attentively beside the girl"
      >
        <g transform={`translate(55, 48) scale(${flipX}, 1) translate(-55, -48)`}>
          <ellipse cx="56" cy="80" rx="27.5" ry="6.2" fill="#455635" opacity="0.29" />
          <ellipse cx="56" cy="78.8" rx="19" ry="3.4" fill="#2F3B23" opacity="0.28" />
          <g className={reducedMotion ? undefined : 'animate-tail-wag'}>
            <path
              d="M72 64 C83 60, 91 52, 88 45 C84 42, 77 49, 73 57"
              fill="#FCFBF7"
              stroke="#4A413A"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </g>
          <g className={reducedMotion ? undefined : 'animate-idle-breathe'}>
            <path
              d="M40 50 C41 37, 53 34, 64 41 C75 48, 79 62, 74 72 C69 78, 52 78, 44 74 C38 70, 39 59, 40 50 Z"
              fill="url(#puppy-fur-wash)"
              stroke="#4A413A"
              strokeWidth="1.45"
              strokeLinejoin="round"
            />
            {/* Soft warm underside shading + sunlit back highlight + subtle chest fur wisps */}
            <path
              d="M47 72 C55 75.5, 67 75, 72 69"
              fill="none"
              stroke="#CFC5B5"
              strokeWidth="3.2"
              strokeLinecap="round"
              opacity="0.54"
            />
            <path
              d="M48 39 C55 38, 64 42, 70 50"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.3"
              strokeLinecap="round"
              opacity="0.78"
            />
            <path
              d="M44 53 C46 55.5, 49 55.8, 52 54.5 M58 58 C61 60, 64 59.5, 66 57.5"
              fill="none"
              stroke="#D5CCBE"
              strokeWidth="1.05"
              strokeLinecap="round"
              opacity="0.62"
            />
            <path d="M46 58 L44 76" stroke="#FCFBF7" strokeWidth="7" strokeLinecap="round" />
            <path d="M46 58 L44 76" stroke="#4A413A" strokeWidth="1.25" strokeLinecap="round" opacity="0.55" />
            <ellipse cx="42" cy="77" rx="5" ry="2.8" fill="#FFFFFF" stroke="#4A413A" strokeWidth="1.2" />
            <path
              d="M39 45 C45 49, 52 49, 57 44"
              fill="none"
              stroke="#D08982"
              strokeWidth="2.85"
              strokeLinecap="round"
            />
            <g transform="rotate(-12 45 36)">
              <g className={reducedMotion ? undefined : 'animate-puppy-head-tilt'}>
                <path
                  className={reducedMotion ? undefined : 'animate-ear-perk'}
                  d="M37 22 C33 14, 26 17, 28 26"
                  fill="#F2ECE2"
                  stroke="#4A413A"
                  strokeWidth="1.35"
                  strokeLinecap="round"
                />
              <path
                d="M27 33 C26 22, 36 17, 46 20 C54 23, 57 32, 53 40 C49 47, 37 48, 30 43 C26 40, 26 36, 27 33 Z"
                fill="#FFFFFF"
                stroke="#4A413A"
                strokeWidth="1.45"
                strokeLinejoin="round"
              />
              <path
                d="M46 23 C53 22, 58 30, 54 38 C51 41, 46 37, 46 31"
                fill="#F5F0E6"
                stroke="#4A413A"
                strokeWidth="1.35"
                strokeLinecap="round"
              />
              <ellipse cx="38" cy="37.5" rx="3" ry="1.9" fill="#E7A7A1" opacity="0.45" />
              {isBlinking ? (
                <path
                  d="M32.8 31.6 Q35 33.4 37.2 31.6"
                  fill="none"
                  stroke="#2D231E"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                />
              ) : (
                <>
                  <circle cx="35" cy="31.5" r="2.1" fill="#2D231E" />
                  <circle cx="34.4" cy="30.8" r="0.65" fill="#FFFFFF" />
                </>
              )}
              <ellipse cx="27.5" cy="35.2" rx="2.4" ry="1.9" fill="#332923" />
              <path
                d="M28.5 38.2 Q30.5 40.4 33.4 38.6"
                fill="none"
                stroke="#4A413A"
                strokeWidth="1.15"
                strokeLinecap="round"
              />
              </g>
            </g>
          </g>
        </g>
      </svg>
    );
  }

  const headTilt = pose === 'sniffing' ? 27 : pose === 'curious' || pose === 'jumping' ? -12 : -4;
  const headOffsetY = pose === 'sniffing' ? 10 : 0;
  const bodyTilt = pose === 'jumping' ? -14 : isRunning ? -5 : 0;

  return (
    <svg
      viewBox="0 0 110 92"
      className={`overflow-visible ${className}`}
      role="img"
      aria-label="The small fluffy white puppy accompanying the girl"
    >
      {/* Grounded 2-layer watercolor paw contact shadow (softens smoothly during jump) */}
      <ellipse
        cx="56"
        cy="79.5"
        rx={pose === 'jumping' ? 19 : 27.5}
        ry={pose === 'jumping' ? 4 : 5.8}
        fill="#455635"
        opacity={pose === 'jumping' ? 0.16 : 0.28}
      />
      <ellipse
        cx="55"
        cy="78.2"
        rx={pose === 'jumping' ? 12 : 19}
        ry={pose === 'jumping' ? 2.4 : 3.2}
        fill="#2F3B23"
        opacity={pose === 'jumping' ? 0.13 : 0.26}
      />

      <g
        transform={`translate(55, ${46 + hop}) scale(${flipX}, 1) rotate(${bodyTilt}) translate(-55, -46)`}
      >
        <g className={reducedMotion ? undefined : 'animate-tail-wag'}>
          <path
            d="M78 48 C87 40, 93 34, 90 27 C86 24, 80 30, 77 39"
            fill="#FCFBF7"
            stroke="#4A413A"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        <g transform={`rotate(${pose === 'jumping' ? 24 : -stride} 71 60)`}>
          <path d="M71 58 L73 74" stroke="#E5DEC9" strokeWidth="7" strokeLinecap="round" />
          <path d="M71 58 L73 74" stroke="#4A413A" strokeWidth="1.35" strokeLinecap="round" />
          <ellipse cx="71" cy="75.5" rx="4.5" ry="2.6" fill="#FCFBF7" stroke="#4A413A" strokeWidth="1.2" />
        </g>
        <g transform={`rotate(${pose === 'jumping' ? -24 : stride} 45 60)`}>
          <path d="M45 58 L43 74" stroke="#E5DEC9" strokeWidth="7" strokeLinecap="round" />
          <path d="M45 58 L43 74" stroke="#4A413A" strokeWidth="1.35" strokeLinecap="round" />
          <ellipse cx="41.5" cy="75.5" rx="4.5" ry="2.6" fill="#FCFBF7" stroke="#4A413A" strokeWidth="1.2" />
        </g>

        <g className={!isMoving && pose !== 'jumping' && !reducedMotion ? 'animate-idle-breathe' : undefined}>
          <path
            d="M36 48 C34 38, 46 34, 62 35 C76 36, 83 44, 80 55 C77 63, 66 64, 52 64 C40 64, 37 58, 36 48 Z"
            fill="url(#puppy-fur-wash)"
            stroke="#4A413A"
            strokeWidth="1.45"
            strokeLinejoin="round"
          />
          {/* Subtle belly shading, sunlit pure-white top fur rim & whisper-fine fluff lines */}
          <path
            d="M42 60 C51 62.8, 66 62.5, 75 58.5"
            fill="none"
            stroke="#CFC5B5"
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.54"
          />
          <path
            d="M45 38 C54 36.6, 65 37.2, 74 41"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.78"
          />
          <path
            d="M52 46 C55 47.6, 58 47.2, 60 45.5 M65 51 C68 52.4, 71 51.8, 73 50"
            fill="none"
            stroke="#D5CCBE"
            strokeWidth="1.05"
            strokeLinecap="round"
            opacity="0.62"
          />
        </g>

        <g transform={`rotate(${pose === 'jumping' ? 20 : stride} 65 60)`}>
          <path d="M65 57 L66 75" stroke="#FCFBF7" strokeWidth="7.2" strokeLinecap="round" />
          <path d="M65 57 L66 75" stroke="#4A413A" strokeWidth="1.3" strokeLinecap="round" opacity="0.55" />
          <ellipse cx="64.5" cy="76.5" rx="4.5" ry="2.6" fill="#FFFFFF" stroke="#4A413A" strokeWidth="1.25" />
        </g>
        <g transform={`rotate(${pose === 'jumping' ? -22 : -stride} 40 60)`}>
          <path d="M40 57 L38 75" stroke="#FCFBF7" strokeWidth="7.2" strokeLinecap="round" />
          <path d="M40 57 L38 75" stroke="#4A413A" strokeWidth="1.3" strokeLinecap="round" opacity="0.55" />
          <ellipse cx="36.5" cy="76.5" rx="4.5" ry="2.6" fill="#FFFFFF" stroke="#4A413A" strokeWidth="1.25" />
        </g>

        <path
          d="M35 46 C41 51, 47 51, 52 46"
          fill="none"
          stroke="#D08982"
          strokeWidth="2.85"
          strokeLinecap="round"
        />

        <g transform={`translate(0, ${headOffsetY}) rotate(${headTilt} 36 42)`}>
          <g className={!isMoving && pose === 'curious' && !reducedMotion ? 'animate-puppy-head-tilt' : undefined}>
            <path
              className={!isMoving && !reducedMotion ? 'animate-ear-perk' : undefined}
              d="M32 25 C28 17, 21 20, 23 29"
              fill="#F4EFE6"
              stroke="#4A413A"
              strokeWidth="1.35"
              strokeLinecap="round"
            />
            <path
              d="M22 36 C21 25, 31 20, 41 23 C49 26, 52 35, 48 43 C44 50, 32 51, 25 46 C21 43, 21 39, 22 36 Z"
              fill="#FFFFFF"
              stroke="#4A413A"
              strokeWidth="1.45"
              strokeLinejoin="round"
            />
            {/* Soft warm-paper lower cheek shadow preserving pure fluffy white head */}
            <path
              d="M28 45.5 C34 48.2, 41 47.6, 45 44"
              fill="none"
              stroke="#D8CFC1"
              strokeWidth="1.7"
              strokeLinecap="round"
              opacity="0.48"
            />
            <path
              d="M41 26 C48 25, 53 33, 49 41 C46 44, 41 40, 41 34"
              fill="#F6F2EA"
              stroke="#4A413A"
              strokeWidth="1.35"
              strokeLinecap="round"
            />
            <ellipse cx="33" cy="40.5" rx="3" ry="1.9" fill="#E69B95" opacity="0.44" />
            {isBlinking ? (
              <path
                d="M27.8 34.6 Q30 36.4 32.2 34.6"
                fill="none"
                stroke="#2D231E"
                strokeWidth="1.3"
                strokeLinecap="round"
              />
            ) : (
              <>
                <circle cx="30" cy="34.5" r="2.1" fill="#2D231E" />
                <circle cx="29.4" cy="33.8" r="0.65" fill="#FFFFFF" />
              </>
            )}
            <ellipse cx="22.5" cy="38.2" rx="2.4" ry="1.9" fill="#332923" />
            <path
              d="M23.5 41.2 Q25.5 43.2 28.2 41.6"
              fill="none"
              stroke="#4A413A"
              strokeWidth="1.1"
              strokeLinecap="round"
            />
          </g>
        </g>
      </g>
    </svg>
  );
});
StorybookPuppy.displayName = 'StorybookPuppy';
