import React from 'react';

const PETAL_DOTS = [
  [-46, -138, 3.3, '#FFF9F4', false],
  [-28, -158, 3.9, '#EA9D94', true],
  [-10, -172, 2.9, '#FADBD5', false],
  [14, -168, 3.8, '#DF8B82', true],
  [36, -154, 3.2, '#FFF9F4', false],
  [52, -134, 3.6, '#EAA39B', true],
  [-58, -112, 3.0, '#E29289', false],
  [-34, -124, 4.2, '#FFF8F1', true],
  [-6, -142, 3.5, '#EBA49B', false],
  [22, -136, 4.1, '#FFF9F4', true],
  [46, -110, 3.3, '#DC857D', false],
  [-18, -104, 3.2, '#FADED8', false],
  [12, -108, 3.0, '#E99F96', false],
  [60, -124, 2.7, '#F6CEC8', false],
  [-42, -152, 2.7, '#D9867E', false],
  [30, -176, 2.9, '#FFF7EF', false],
  [-52, -128, 2.5, '#FBE0CE', false],
  [8, -154, 3.1, '#F2B0A7', false],
  [40, -126, 2.6, '#FFF8F0', false],
] as const;

const SPRING_LEAF_BUDS = [
  [-24, -98, -28],
  [-12, -116, -18],
  [18, -100, 26],
  [34, -118, 32],
  [-40, -106, -38],
  [6, -130, 14],
] as const;

/**
 * Hand-drawn MindScope storybook flowering tree:
 * dark sepia ink trunk and delicate forked twigs crowned with airy blush-pink watercolor
 * washes and scattered tiny cream & rose blossom dots.
 * Features subtle, staggered crown & branch sway so each tree breathes independently.
 */
export const BlossomTree: React.FC<{
  x: number;
  y: number;
  scale?: number;
  flip?: boolean;
  opacity?: number;
  blossomIntensity?: number;
  swayDelay?: number;
  swayVariant?: 'a' | 'b';
  animate?: boolean;
}> = React.memo(({
  x,
  y,
  scale = 1,
  flip = false,
  opacity = 1,
  blossomIntensity = 1,
  swayDelay = 0,
  swayVariant = 'a',
  animate = true,
}) => {
  return (
    <g
      transform={`translate(${x}, ${y}) scale(${flip ? -scale : scale}, ${scale})`}
      opacity={opacity}
    >
      {/* Soft dappled watercolor tree shadow grounding the trunk onto the meadow */}
      <ellipse cx="4" cy="4" rx="46" ry="10.5" fill="url(#tree-ground-shadow)" />
      <ellipse cx="0" cy="4" rx="23" ry="5.2" fill="#465C32" opacity="0.28" />

      {/* Lower trunk stays rooted while upper boughs & blossom clouds sway gently in the breeze */}
      <path
        d="M-2 0 C-3 -32, -4 -60, -1 -86"
        fill="none"
        stroke="#352922"
        strokeWidth="6.4"
        strokeLinecap="round"
      />
      {/* Warm sunlit umber bark highlight along the sunlit side of the lower trunk */}
      <path
        d="M-3.5 -3 C-4.4 -32, -5.1 -58, -2.5 -84"
        fill="none"
        stroke="#7D614D"
        strokeWidth="1.75"
        strokeLinecap="round"
        opacity="0.58"
      />

      <g
        className={animate ? (swayVariant === 'a' ? 'animate-tree-sway' : 'animate-tree-sway-alt') : undefined}
        style={
          animate
            ? {
                transformOrigin: '0px -78px',
                animationDelay: `${swayDelay}s`,
              }
            : undefined
        }
      >
        {/* Layered sunlit pink/peach & soft shaded underside watercolor blossom clouds */}
        <g opacity={0.94 * blossomIntensity}>
          <ellipse cx="22" cy="-114" rx="46" ry="31" fill="url(#blossom-cloud-shadow)" opacity="0.88" />
          <ellipse cx="-26" cy="-136" rx="54" ry="44" fill="url(#blossom-cloud-pink)" />
          <ellipse cx="22" cy="-142" rx="56" ry="45" fill="url(#blossom-cloud-rose)" />
          <ellipse cx="2" cy="-164" rx="46" ry="35" fill="url(#blossom-cloud-pink)" />
          <ellipse cx="-16" cy="-154" rx="38" ry="28" fill="url(#blossom-cloud-peach)" opacity="0.78" />
          <ellipse cx="38" cy="-116" rx="40" ry="31" fill="url(#blossom-cloud-pink)" />
          <ellipse cx="-40" cy="-112" rx="36" ry="27" fill="url(#blossom-cloud-rose)" />
        </g>

        {/* Deeper spring-sage leaf buds peeking softly near inner boughs */}
        <g opacity={0.78 * blossomIntensity}>
          {SPRING_LEAF_BUDS.map(([lx, ly, rot], idx) => (
            <ellipse
              key={idx}
              cx={lx}
              cy={ly}
              rx="4.8"
              ry="2.3"
              transform={`rotate(${rot} ${lx} ${ly})`}
              fill="#8BA85E"
              stroke="#526935"
              strokeWidth="0.6"
            />
          ))}
        </g>

        {/* Fine dark sepia ink upper trunk & organic forked branches */}
        <g
          fill="none"
          stroke="#352922"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M-1 -84 C1 -108, 2 -128, 0 -152" strokeWidth="5.4" />
          <path d="M0 -86 C-16 -102, -32 -118, -50 -132" strokeWidth="3.2" />
          <path d="M-28 -112 C-34 -126, -38 -140, -40 -155" strokeWidth="1.9" />
          <path d="M-20 -106 C-34 -110, -48 -114, -60 -114" strokeWidth="1.6" />
          <path d="M0 -94 C18 -110, 34 -124, 52 -136" strokeWidth="3.1" />
          <path d="M24 -116 C32 -132, 37 -146, 39 -162" strokeWidth="1.85" />
          <path d="M16 -108 C32 -110, 46 -112, 58 -110" strokeWidth="1.5" />
          <path d="M-1 -124 C-12 -140, -18 -154, -22 -170" strokeWidth="2.1" />
          <path d="M1 -128 C12 -144, 18 -158, 20 -174" strokeWidth="2.0" />
          <path d="M-4 -62 C-14 -72, -24 -78, -32 -84" strokeWidth="1.7" />
          <path d="M2 -68 C14 -76, 22 -84, 30 -92" strokeWidth="1.6" />
          {/* Delicate fine ink twiglets for richer botanical illustration */}
          <path d="M-36 -136 C-45 -142, -52 -146, -57 -149" strokeWidth="1.05" opacity="0.82" />
          <path d="M32 -138 C42 -144, 50 -147, 56 -150" strokeWidth="1.05" opacity="0.82" />
          <path d="M-12 -148 C-18 -155, -24 -160, -29 -163" strokeWidth="0.95" opacity="0.78" />
        </g>

        {/* Warm sunlight edge highlight along the main upper trunk */}
        <path
          d="M-2.2 -84 C-0.6 -106, 0.2 -124, -1.2 -146"
          fill="none"
          stroke="#7E624E"
          strokeWidth="1.45"
          strokeLinecap="round"
          opacity="0.52"
        />

        {/* Painted blossom clusters & petal confetti with warm sunlight highlights */}
        <g opacity={blossomIntensity}>
          {PETAL_DOTS.map(([px, py, r, color, isCluster], idx) => (
            <g key={idx}>
              <circle cx={px} cy={py} r={r} fill={color} opacity={0.95} />
              {isCluster && (
                <>
                  <circle cx={px + r * 0.85} cy={py - r * 0.45} r={r * 0.7} fill="#FFF9F4" opacity="0.9" />
                  <circle cx={px - r * 0.65} cy={py + r * 0.55} r={r * 0.62} fill="#F1B0A7" opacity="0.86" />
                  <circle cx={px + r * 0.15} cy={py} r={r * 0.28} fill="#D68B46" opacity="0.82" />
                </>
              )}
            </g>
          ))}
        </g>
      </g>
    </g>
  );
});
BlossomTree.displayName = 'BlossomTree';

const CLOUDS_DATA = [
  { y: 92, scale: 1.05, duration: 76, delay: -14, opacity: 0.62 },
  { y: 156, scale: 0.78, duration: 96, delay: -54, opacity: 0.5 },
  { y: 68, scale: 0.88, duration: 84, delay: -36, opacity: 0.54 },
] as const;

/**
 * Soft hand-painted watercolor clouds drifting slowly across the upper pastel sky.
 */
export const WatercolorClouds: React.FC<{ reducedMotion?: boolean; compact?: boolean }> = React.memo(({
  reducedMotion = false,
  compact = false,
}) => {
  const clouds = compact ? CLOUDS_DATA.slice(0, 2) : CLOUDS_DATA;

  return (
    <g aria-hidden="true">
      {clouds.map((c, idx) => (
        <g
          key={idx}
          className={reducedMotion ? undefined : 'animate-cloud-drift'}
          style={{
            animationDuration: `${c.duration}s`,
            animationDelay: `${c.delay}s`,
            transform: reducedMotion ? `translate3d(${260 + idx * 410}px, 0, 0)` : undefined,
          }}
        >
          <g
            transform={`translate(0, ${c.y}) scale(${c.scale})`}
            opacity={c.opacity + 0.08}
          >
            {/* Soft cool periwinkle-lavender cloud underside contrasting with luminous cream-white tops */}
            <ellipse cx="5" cy="7.5" rx="65" ry="15.5" fill="#CFD9E6" opacity="0.62" />
            <ellipse cx="0" cy="0" rx="68" ry="20" fill="#FFFEF9" />
            <ellipse cx="-32" cy="4" rx="42" ry="15" fill="#FDF9F0" />
            <ellipse cx="34" cy="3" rx="46" ry="16" fill="#FBF4E9" />
            <ellipse cx="8" cy="-10" rx="34" ry="15" fill="#FFFFFF" opacity="0.94" />
          </g>
        </g>
      ))}
    </g>
  );
});
WatercolorClouds.displayName = 'WatercolorClouds';

/**
 * Distant storybook songbirds gliding occasionally along curved paths across the far hills.
 * Minimal count so the sky stays peaceful and lightweight on mobile GPUs.
 */
export const DistantSkyBirds: React.FC<{ reducedMotion?: boolean; compact?: boolean }> = React.memo(({
  reducedMotion = false,
  compact = false,
}) => {
  if (reducedMotion) return null;

  return (
    <g aria-hidden="true" opacity="0.72">
      {/* Gentle pair gliding left -> right across the distant mountain sky */}
      <g className="animate-bird-glide" style={{ animationDuration: '28s', animationDelay: '-4s' }}>
        <g transform="translate(0, 184)">
          <path
            className="animate-bird-wing"
            d="M-9 2 Q-4 -4 0 0 Q4 -4 9 2"
            fill="none"
            stroke="#594F48"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>
      </g>
      {!compact && (
        <g
          className="animate-bird-glide"
          style={{ animationDuration: '28s', animationDelay: '-2.6s' }}
        >
          <g transform="translate(0, 202) scale(0.82)">
            <path
              className="animate-bird-wing"
              style={{ animationDelay: '0.28s' }}
              d="M-9 2 Q-4 -4 0 0 Q4 -4 9 2"
              fill="none"
              stroke="#6B5F57"
              strokeWidth="1.35"
              strokeLinecap="round"
            />
          </g>
        </g>
      )}

      {/* Solitary distant songbird gliding right -> left on a slower, higher arc */}
      <g
        className="animate-bird-glide-reverse"
        style={{ animationDuration: '36s', animationDelay: '-18s' }}
      >
        <g transform="translate(0, 148) scale(0.75)">
          <path
            className="animate-bird-wing"
            style={{ animationDelay: '0.15s' }}
            d="M-9 2 Q-4 -4 0 0 Q4 -4 9 2"
            fill="none"
            stroke="#6C625B"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
        </g>
      </g>
    </g>
  );
});
DistantSkyBirds.displayName = 'DistantSkyBirds';

const CANOPY_BLOSSOMS = [
  [180, 95, 5.2, '#FAF4EE'],
  [250, 72, 6.2, '#E9B7B1'],
  [325, 110, 4.8, '#F8E7E4'],
  [400, 62, 5.8, '#E1A49D'],
  [480, 92, 6.5, '#FBF6F1'],
  [560, 58, 5.4, '#E8B5AF'],
  [655, 84, 6.0, '#FAF3EE'],
  [745, 56, 5.2, '#DF9F97'],
  [835, 88, 6.4, '#F7E3DF'],
  [925, 68, 5.6, '#E8B6B0'],
  [1015, 98, 6.1, '#FAF5F0'],
  [1105, 76, 5.4, '#E3A8A1'],
  [1190, 118, 5.8, '#F8EAE6'],
  [1265, 152, 4.8, '#E7B5AF'],
  [115, 148, 4.5, '#E4AAA3'],
  [215, 142, 4.4, '#FAF4EE'],
  [370, 144, 5.0, '#E8B7B1'],
  [520, 134, 4.6, '#FAF4EE'],
  [695, 132, 5.2, '#E3A9A2'],
  [875, 142, 4.7, '#FAF5F0'],
  [1045, 152, 5.0, '#E6B2AC'],
  [1160, 198, 4.5, '#FAF3EE'],
  [1235, 240, 4.2, '#E8B5AF'],
] as const;

/**
 * The Magnificent Pink Flowering Canopy Tree (appears smoothly when scrolling to Check-in).
 * Sweeping dark ink branches arch gently overhead with subtle swaying canopy blossoms.
 */
export const CanopyFloweringTree: React.FC<{
  opacity?: number;
  breatheGlow?: number;
  animate?: boolean;
}> = React.memo(({ opacity = 1, breatheGlow = 0, animate = true }) => {
  return (
    <g opacity={opacity}>
      {/* Lush overhanging watercolor blossom canopy with slow gentle sway */}
      <g
        className={animate ? 'animate-tree-sway-alt' : undefined}
        style={animate ? { transformOrigin: '1120px 260px', animationDuration: '12s' } : undefined}
      >
        <g>
          <ellipse cx="860" cy="146" rx="320" ry="118" fill="url(#blossom-cloud-shadow)" opacity="0.74" />
          <ellipse cx="260" cy="86" rx="220" ry="118" fill="url(#blossom-cloud-pink)" />
          <ellipse cx="520" cy="70" rx="250" ry="125" fill="url(#blossom-cloud-rose)" />
          <ellipse cx="640" cy="96" rx="200" ry="96" fill="url(#blossom-cloud-peach)" opacity="0.72" />
          <ellipse cx="810" cy="72" rx="260" ry="130" fill="url(#blossom-cloud-pink)" />
          <ellipse cx="1090" cy="108" rx="250" ry="136" fill="url(#blossom-cloud-rose)" />
          <ellipse cx="1230" cy="210" rx="190" ry="128" fill="url(#blossom-cloud-pink)" />
          <ellipse cx="120" cy="150" rx="170" ry="96" fill="url(#blossom-cloud-lavender)" />
        </g>

        {/* Warm breathing sunlight dappled through canopy */}
        <ellipse
          cx="720"
          cy="210"
          rx={340 + breatheGlow * 50}
          ry={165 + breatheGlow * 28}
          fill="url(#sunlight-glow)"
          opacity={0.54 + breatheGlow * 0.25}
        />

        {/* Painted blossom clusters & drifting petal highlights */}
        <g>
          {CANOPY_BLOSSOMS.map(([bx, by, br, color], idx) => (
            <g key={idx}>
              <circle cx={bx} cy={by} r={br} fill={color} opacity="0.96" />
              <circle
                cx={bx + br * 1.15}
                cy={by - br * 0.4}
                r={br * 0.65}
                fill="#FFF9F4"
                opacity="0.9"
              />
              {idx % 3 === 0 && (
                <circle cx={bx} cy={by} r={br * 0.27} fill="#D8914B" opacity="0.8" />
              )}
            </g>
          ))}
        </g>
      </g>

      {/* Grand curved dark sepia trunk rooted on the right-center meadow, arching across the sky */}
      <g
        fill="none"
        stroke="#332822"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M1195 795 C1185 690, 1178 585, 1170 480 C1162 375, 1138 272, 1068 188 C992 102, 872 68, 720 62"
          strokeWidth="26"
        />
        <path d="M1184 745 C1155 776, 1112 794, 1068 804" strokeWidth="13" />
        <path d="M1206 742 C1238 770, 1278 788, 1325 796" strokeWidth="11" />
        <path
          d="M1125 270 C1015 186, 865 138, 690 124 C535 112, 385 116, 235 152"
          strokeWidth="11"
        />
        <path
          d="M1068 190 C942 104, 780 62, 580 56 C410 52, 265 68, 130 112"
          strokeWidth="8.5"
        />
        <path d="M1152 342 C1218 286, 1278 242, 1358 214" strokeWidth="8.5" />
        <path d="M845 128 C780 96, 725 84, 650 86" strokeWidth="4.2" />
        <path d="M620 118 C550 88, 485 78, 412 88" strokeWidth="3.8" />
        <path d="M440 124 C368 96, 304 94, 240 116" strokeWidth="3.2" />
        <path d="M980 148 C932 184, 888 206, 835 224" strokeWidth="3.4" />
        <path d="M720 124 C676 164, 634 186, 578 196" strokeWidth="2.8" />
        <path d="M495 118 C452 156, 405 178, 355 186" strokeWidth="2.5" />
        <path d="M1168 380 C1105 335, 1052 308, 998 296" strokeWidth="4.4" />
        <path d="M1238 265 C1276 296, 1315 316, 1365 325" strokeWidth="3.0" />
      </g>
      {/* Subtle warm sunlit bark edge along the left-facing side of the arching trunk */}
      <path
        d="M1187 778 C1178 682, 1171 580, 1163 478 C1155 376, 1131 276, 1063 194"
        fill="none"
        stroke="#785C49"
        strokeWidth="3.4"
        strokeLinecap="round"
        opacity="0.46"
      />
    </g>
  );
});
CanopyFloweringTree.displayName = 'CanopyFloweringTree';

const COTTAGES_DATA = [
  { x: 540, y: 392, w: 28, h: 20, roof: '#C67D58', chimney: false },
  { x: 574, y: 386, w: 32, h: 24, roof: '#B36C4B', chimney: false },
  { x: 612, y: 396, w: 26, h: 18, roof: '#CF8E64', chimney: false },
  { x: 650, y: 384, w: 36, h: 25, roof: '#BE7554', chimney: true },
  { x: 694, y: 392, w: 30, h: 20, roof: '#9E634B', chimney: false },
  { x: 734, y: 388, w: 38, h: 24, roof: '#C47E5B', chimney: true },
  { x: 642, y: 348, w: 24, h: 16, roof: '#B57253', chimney: false },
  { x: 786, y: 396, w: 22, h: 15, roof: '#C78562', chimney: false },
] as const;

/**
 * Quaint hillside cottages nestled on the distant countryside ridge,
 * with tiny living chimney smoke wisps and subtle pastoral fence details.
 */
export const HillsideVillage: React.FC<{ opacity?: number; animateSmoke?: boolean }> = React.memo(({
  opacity = 1,
  animateSmoke = true,
}) => {
  return (
    <g opacity={opacity}>
      {/* Two-tone richer mossy & sunlit sage tree tufts nestled behind the hillside cottages */}
      <g fill="#6B854E" opacity="0.78">
        <circle cx="528" cy="396" r="14.5" />
        <circle cx="566" cy="382" r="13.5" />
        <circle cx="628" cy="378" r="16.5" />
        <circle cx="684" cy="374" r="15.5" />
        <circle cx="766" cy="386" r="14.5" />
        <circle cx="812" cy="398" r="12.5" />
      </g>
      <g fill="#9BB56D" opacity="0.7">
        <circle cx="524" cy="392" r="9" />
        <circle cx="562" cy="378" r="8.5" />
        <circle cx="624" cy="373" r="10.5" />
        <circle cx="680" cy="370" r="9.5" />
        <circle cx="762" cy="382" r="9" />
      </g>

      {/* Delicate rustic wooden hillside pasture fence in quiet mid-distance */}
      <g stroke="#705D4C" strokeWidth="0.95" strokeLinecap="round" opacity="0.58" fill="none">
        <path d="M446 426 L446 436 M464 424 L464 434 M482 422 L482 432 M500 421 L500 431 M518 421 L518 431" />
        <path d="M444 428 Q482 424 520 423 M444 433 Q482 429 520 428" />
      </g>

      {COTTAGES_DATA.map((c, idx) => (
        <g key={idx}>
          {/* Soft shadow grounding each cottage onto the hillside */}
          <ellipse
            cx={c.x + c.w / 2 + 2}
            cy={c.y + c.h + 1}
            rx={c.w * 0.62}
            ry="3.2"
            fill="#566C3E"
            opacity="0.4"
          />

          {/* Tiny storybook chimney & drifting curl of cozy smoke */}
          {c.chimney && (
            <g>
              <rect
                x={c.x + c.w - 9}
                y={c.y - 13}
                width="4"
                height="9"
                fill="#A87059"
                stroke="#5A4B40"
                strokeWidth="0.7"
              />
              {animateSmoke && (
                <>
                  <circle
                    cx={c.x + c.w - 7}
                    cy={c.y - 17}
                    r="3.2"
                    fill="#FFFDF8"
                    className="animate-chimney-smoke"
                    style={{ animationDelay: `${idx * 1.8}s` }}
                  />
                  <circle
                    cx={c.x + c.w - 6}
                    cy={c.y - 17}
                    r="2.4"
                    fill="#FFFDF8"
                    className="animate-chimney-smoke"
                    style={{ animationDelay: `${idx * 1.8 + 3.6}s` }}
                  />
                </>
              )}
            </g>
          )}
          {/* Warm sunlit whitewashed cottage wall with subtle shaded right side */}
          <rect
            x={c.x}
            y={c.y}
            width={c.w}
            height={c.h}
            rx="1.2"
            fill="#FAF4E8"
            stroke="#5C4D42"
            strokeWidth="0.95"
          />
          <rect
            x={c.x + c.w * 0.62}
            y={c.y + 0.5}
            width={c.w * 0.36}
            height={c.h - 1}
            fill="#E5DAC8"
            opacity="0.65"
          />
          {/* Richer terracotta pitched roof with sunlit eave highlight */}
          <polygon
            points={`${c.x - 3},${c.y + 1} ${c.x + c.w / 2},${c.y - 11} ${c.x + c.w + 3},${c.y + 1}`}
            fill={c.roof}
            stroke="#5A4A40"
            strokeWidth="0.95"
            strokeLinejoin="round"
          />
          <line
            x1={c.x - 1}
            y1={c.y}
            x2={c.x + c.w / 2}
            y2={c.y - 10}
            stroke="#F4D3BA"
            strokeWidth="0.8"
            opacity="0.55"
          />
          {/* Tiny warm storybook windows */}
          <rect x={c.x + 6} y={c.y + 6} width="3.6" height="4.6" fill="#6F5B4A" opacity="0.78" />
          <rect x={c.x + 6.7} y={c.y + 6.7} width="1.8" height="2.2" fill="#F2D7A0" opacity="0.45" />
          {c.w > 28 && (
            <>
              <rect
                x={c.x + c.w - 10}
                y={c.y + 6}
                width="3.6"
                height="4.6"
                fill="#6F5B4A"
                opacity="0.78"
              />
              <rect
                x={c.x + c.w - 9.3}
                y={c.y + 6.7}
                width="1.8"
                height="2.2"
                fill="#F2D7A0"
                opacity="0.45"
              />
            </>
          )}
        </g>
      ))}
    </g>
  );
});
HillsideVillage.displayName = 'HillsideVillage';

const PATH_TUFTS = [
  { x: 525, y: 616, scale: 0.78, flower: '#F2B8B0', delay: 0.3 },
  { x: 612, y: 662, scale: 0.9, flower: '#FFFBF3', delay: 1.4 },
  { x: 468, y: 688, scale: 0.85, flower: '#F0C55A', delay: 2.1 },
  { x: 758, y: 716, scale: 0.95, flower: '#8EBBD4', delay: 0.8 },
  { x: 896, y: 742, scale: 0.88, flower: '#EFACA3', delay: 2.7 },
  { x: 1054, y: 734, scale: 0.92, flower: '#FFFBF3', delay: 1.1 },
  { x: 256, y: 712, scale: 0.86, flower: '#F0C55A', delay: 1.9 },
] as const;

const PATH_STONES = [
  { x: 576, y: 564, rx: 9, ry: 3.5, rot: -14 },
  { x: 556, y: 598, rx: 11, ry: 4.2, rot: 8 },
  { x: 582, y: 638, rx: 12, ry: 4.5, rot: 16 },
  { x: 642, y: 676, rx: 14, ry: 5.0, rot: 10 },
  { x: 726, y: 706, rx: 15, ry: 5.2, rot: 6 },
] as const;

/**
 * Natural meadow vegetation, soft stepping stones, and tiny clover/wildflower tufts
 * framing the winding walking path for richer storybook depth.
 */
export const PathsideVegetation: React.FC<{ opacity?: number; animate?: boolean }> = React.memo(({
  opacity = 0.9,
  animate = true,
}) => {
  return (
    <g opacity={opacity}>
      {/* Pale watercolor stepping stones with subtle shadow & sunlit bevel along the winding path */}
      {PATH_STONES.map((s, idx) => (
        <g key={idx} transform={`rotate(${s.rot} ${s.x} ${s.y})`}>
          <ellipse cx={s.x + 1.2} cy={s.y + 1.7} rx={s.rx + 1.2} ry={s.ry + 0.6} fill="#6F834F" opacity="0.38" />
          <ellipse
            cx={s.x}
            cy={s.y}
            rx={s.rx}
            ry={s.ry}
            fill="#EFE6D3"
            stroke="#8F816B"
            strokeWidth="0.8"
            opacity="0.84"
          />
          <ellipse cx={s.x - s.rx * 0.18} cy={s.y - s.ry * 0.25} rx={s.rx * 0.55} ry={s.ry * 0.42} fill="#FFFBF0" opacity="0.72" />
        </g>
      ))}

      {/* Small swaying grass & multi-petal wildflower tufts along path edges and meadow slopes */}
      {PATH_TUFTS.map((t, idx) => (
        <g key={idx} transform={`translate(${t.x}, ${t.y}) scale(${t.scale})`}>
          <ellipse cx="1" cy="1" rx="10.5" ry="2.9" fill="#526B38" opacity="0.28" />
          <g
            className={
              animate
                ? idx % 2 === 0
                  ? 'animate-meadow-sway-gentle'
                  : 'animate-meadow-sway-slow'
                : undefined
            }
            style={animate ? { transformOrigin: '0px 0px', animationDelay: `${t.delay}s` } : undefined}
          >
            <path
              d="M0 0 Q-5 -12 -9 -20 M1 0 Q2 -14 4 -23 M3 0 Q8 -10 12 -16"
              fill="none"
              stroke="#4D6935"
              strokeWidth="1.4"
              strokeLinecap="round"
              opacity="0.9"
            />
            <path
              d="M-2 0 Q-9 -8 -13 -13 M4 0 Q10 -7 15 -10"
              fill="none"
              stroke="#74924A"
              strokeWidth="1.1"
              strokeLinecap="round"
              opacity="0.82"
            />
            <circle cx="-9" cy="-21" r="3" fill={t.flower} opacity="0.96" />
            <circle cx="-11" cy="-20" r="1.9" fill="#FFFDF7" opacity="0.78" />
            <circle cx="4" cy="-24" r="3.5" fill={t.flower} opacity="0.98" />
            <circle cx="6.2" cy="-25" r="2" fill="#FFFDF7" opacity="0.82" />
            <circle cx="4" cy="-24" r="1.4" fill="#CE7F3C" />
          </g>
        </g>
      ))}
    </g>
  );
});
PathsideVegetation.displayName = 'PathsideVegetation';

const DAISIES_DATA = [
  { x: 46, y: 752, r: 9.5, c: '#C8724F', petal: '#FFFDF8', sway: 'a' },
  { x: 112, y: 786, r: 12, c: '#D89248', petal: '#FCF8F0', sway: 'b' },
  { x: 178, y: 736, r: 7.5, c: '#BE6854', petal: '#F6C7C0', sway: 'c' },
  { x: 248, y: 794, r: 10.5, c: '#CC824A', petal: '#FFFDF8', sway: 'a' },
  { x: 320, y: 760, r: 9, c: '#BA654F', petal: '#FCF8F0', sway: 'b' },
  { x: 406, y: 800, r: 12.2, c: '#D68E4B', petal: '#FFFDF8', sway: 'c' },
  { x: 484, y: 768, r: 8.2, c: '#C4705E', petal: '#F5C4BC', sway: 'a' },
  { x: 568, y: 804, r: 11, c: '#CE824B', petal: '#FFFDF8', sway: 'b' },
  { x: 656, y: 778, r: 8.6, c: '#C66E52', petal: '#FCF8F1', sway: 'c' },
  { x: 744, y: 796, r: 12, c: '#DA944D', petal: '#FFFDF8', sway: 'a' },
  { x: 834, y: 754, r: 8, c: '#BC6B5B', petal: '#F3C0B9', sway: 'b' },
  { x: 916, y: 792, r: 10.8, c: '#CC8049', petal: '#FFFDF8', sway: 'c' },
  { x: 996, y: 764, r: 9.2, c: '#C26E54', petal: '#FCF8F0', sway: 'a' },
  { x: 1080, y: 800, r: 11.8, c: '#D58E4C', petal: '#FFFDF8', sway: 'b' },
  { x: 1164, y: 750, r: 8.4, c: '#C67363', petal: '#F6CBC4', sway: 'c' },
  { x: 1244, y: 788, r: 10.6, c: '#CC7E48', petal: '#FFFDF8', sway: 'a' },
  { x: 1326, y: 748, r: 9.2, c: '#BC6B52', petal: '#FCF8F0', sway: 'b' },
  { x: 1394, y: 786, r: 11.4, c: '#D68E4A', petal: '#FFFDF8', sway: 'c' },
] as const;

const GRASS_BLADES_DATA = Array.from({ length: 38 }, (_, idx) => {
  const gx = 16 + idx * 38 + ((idx % 3) * 8 - 7);
  const gh = 48 + (idx % 5) * 16 + (idx % 2 === 0 ? 8 : 0);
  const curve = idx % 2 === 0 ? 11 : -12;
  const swayGroup: 'a' | 'b' | 'c' = idx % 3 === 0 ? 'b' : idx % 3 === 1 ? 'a' : 'c';
  return { idx, gx, gh, curve, swayGroup };
});

const DAISY_PETAL_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;

/**
 * Foreground wildflower meadow of painterly white daisies with terracotta/ochre centers,
 * varied heights and flower sizes (daisies, blush anemones, bluebells, golden buttercups),
 * and gentle swaying slender grass stalks.
 *
 * Performance architecture: Batches 56+ individual grass/daisy elements into 3 shared
 * wind-sway groups ('a' | 'b' | 'c') instead of 56 separate animated SVG nodes, cutting
 * mobile SVG paint/recalculation overhead dramatically while preserving staggered organic breeze.
 */
export const WildflowerMeadowLayer: React.FC<{
  density?: number;
  className?: string;
  compact?: boolean;
  animate?: boolean;
}> = React.memo(({ density = 1, className = '', compact = false, animate = true }) => {
  const activeGrass = compact
    ? GRASS_BLADES_DATA.filter((_, idx) => idx % 2 === 0)
    : GRASS_BLADES_DATA;
  const activeDaisies = compact
    ? DAISIES_DATA.filter((_, idx) => idx % 3 !== 2)
    : DAISIES_DATA;

  const groups: ReadonlyArray<{
    id: 'a' | 'b' | 'c';
    animClass: string;
    delay: string;
  }> = [
    { id: 'a', animClass: 'animate-meadow-wave-a', delay: '0s' },
    { id: 'b', animClass: 'animate-meadow-wave-b', delay: '-1.8s' },
    { id: 'c', animClass: 'animate-meadow-wave-c', delay: '-3.4s' },
  ];

  return (
    <g className={className} opacity={density}>
      {groups.map((grp) => {
        const blades = activeGrass.filter((b) => b.swayGroup === grp.id);
        const flowers = activeDaisies.filter((d) => d.sway === grp.id);
        return (
          <g
            key={grp.id}
            className={animate ? grp.animClass : undefined}
            style={
              animate
                ? { transformOrigin: '720px 858px', animationDelay: grp.delay }
                : undefined
            }
          >
            {/* Fine hand-drawn grass stalks & expressive natural wildflower buds */}
            {blades.map((b) => (
              <g key={`g-${b.idx}`}>
                <path
                  d={`M${b.gx} 858 Q${b.gx + b.curve} ${858 - b.gh * 0.55} ${b.gx + b.curve * 1.4} ${858 - b.gh}`}
                  fill="none"
                  stroke={b.idx % 3 === 0 ? '#47612F' : b.idx % 3 === 1 ? '#5F7E3D' : '#7B9950'}
                  strokeWidth={b.idx % 3 === 0 ? '1.85' : '1.25'}
                  strokeLinecap="round"
                  opacity="0.88"
                />
                {b.idx % 3 === 0 && (
                  <g>
                    <circle
                      cx={b.gx + b.curve * 1.4}
                      cy={858 - b.gh}
                      r={b.idx % 6 === 0 ? '3.6' : '3'}
                      fill={b.idx % 6 === 0 ? '#6EA3C4' : b.idx % 9 === 0 ? '#EA9A91' : '#F1C24C'}
                      opacity="0.96"
                    />
                    <circle
                      cx={b.gx + b.curve * 1.4 + 2.4}
                      cy={858 - b.gh - 1.4}
                      r="1.95"
                      fill={b.idx % 6 === 0 ? '#9BC5DF' : b.idx % 9 === 0 ? '#F7C4BC' : '#FAD97C'}
                      opacity="0.9"
                    />
                    <circle
                      cx={b.gx + b.curve * 1.4}
                      cy={858 - b.gh}
                      r="1.1"
                      fill={b.idx % 6 === 0 ? '#FFF7DF' : '#C9783B'}
                      opacity="0.92"
                    />
                  </g>
                )}
              </g>
            ))}

            {/* Painterly white daisies & blush wildflowers with layered petals, sunlit centers, and stem leaves */}
            {flowers.map((d, idx) => (
              <g key={`d-${d.x}`}>
                <path
                  d={`M${d.x} 858 Q${d.x + (idx % 2 === 0 ? 6 : -6)} ${(d.y + 858) / 2} ${d.x} ${d.y}`}
                  fill="none"
                  stroke="#486130"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  opacity="0.88"
                />
                <path
                  d={`M${d.x + (idx % 2 === 0 ? 2.5 : -2.5)} ${d.y + (858 - d.y) * 0.45} Q${d.x + (idx % 2 === 0 ? 11 : -11)} ${d.y + (858 - d.y) * 0.36} ${d.x + (idx % 2 === 0 ? 14 : -14)} ${d.y + (858 - d.y) * 0.42}`}
                  fill="none"
                  stroke="#607E3E"
                  strokeWidth="1.35"
                  strokeLinecap="round"
                  opacity="0.82"
                />
                <circle cx={d.x + 1.2} cy={d.y + 1.6} r={d.r * 0.88} fill="#5C7440" opacity="0.28" />
                {DAISY_PETAL_ANGLES.map((angle) => {
                  const px = d.x + Math.cos((angle * Math.PI) / 180) * (d.r * 0.62);
                  const py = d.y + Math.sin((angle * Math.PI) / 180) * (d.r * 0.62);
                  return (
                    <ellipse
                      key={angle}
                      cx={px}
                      cy={py}
                      rx={d.r * 0.44}
                      ry={d.r * 0.26}
                      transform={`rotate(${angle} ${px} ${py})`}
                      fill={d.petal}
                      stroke="rgba(116, 100, 82, 0.24)"
                      strokeWidth="0.58"
                      opacity="0.98"
                    />
                  );
                })}
                <circle cx={d.x} cy={d.y} r={d.r * 0.42} fill="#F4C75C" opacity="0.72" />
                <circle cx={d.x} cy={d.y} r={d.r * 0.33} fill={d.c} />
                <circle cx={d.x - d.r * 0.1} cy={d.y - d.r * 0.1} r={d.r * 0.13} fill="#FFE9AD" opacity="0.82" />
              </g>
            ))}
          </g>
        );
      })}
    </g>
  );
});
WildflowerMeadowLayer.displayName = 'WildflowerMeadowLayer';

/**
 * Delicate hand-drawn botanical meadow sprig accent connecting sections into one painted world.
 */
export const StorybookSprigDivider: React.FC<{ className?: string }> = React.memo(({ className = '' }) => (
  <svg
    viewBox="0 0 280 34"
    className={className}
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M16 19 C78 16, 114 21, 140 18 C166 15, 202 20, 264 17"
      stroke="#8A9670"
      strokeWidth="1.2"
      strokeLinecap="round"
      opacity="0.55"
    />
    <path
      d="M112 18 Q104 10 95 11 M124 19 Q119 27 110 27 M168 17 Q176 9 185 10 M156 18 Q161 26 170 26"
      stroke="#7E8C65"
      strokeWidth="1.15"
      strokeLinecap="round"
      opacity="0.65"
    />
    <circle cx="140" cy="18" r="4.2" fill="#E8B7B0" opacity="0.9" />
    <circle cx="140" cy="18" r="1.6" fill="#C98A5B" />
    <circle cx="94" cy="11" r="2.6" fill="#FAF4EC" opacity="0.9" />
    <circle cx="186" cy="10" r="2.6" fill="#FAF4EC" opacity="0.9" />
  </svg>
));
StorybookSprigDivider.displayName = 'StorybookSprigDivider';

/**
 * Hand-drawn wooden meadow signpost used naturally in Self-Reflection.
 */
export const MeadowSignpost: React.FC<{ label?: string; className?: string }> = React.memo(({
  label = 'A quiet check-in',
  className = '',
}) => (
  <svg viewBox="0 0 210 130" className={className} aria-hidden="true">
    <g>
      <path
        d="M96 36 L94 122 M106 36 L108 122"
        stroke="#6B5443"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <rect x="95" y="34" width="12" height="88" rx="3" fill="#B6997E" stroke="#5A4536" strokeWidth="1.4" />
      <path
        d="M20 44 L168 44 L190 61 L168 78 L20 78 C16 78, 15 44, 20 44 Z"
        fill="#EFE6D6"
        stroke="#5A4536"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M28 53 L156 53 M34 71 L148 71" stroke="#CBBCA7" strokeWidth="0.9" opacity="0.65" />
      <circle cx="92" cy="98" r="4.5" fill="#E8B8B2" />
      <circle cx="92" cy="98" r="1.6" fill="#C98A5B" />
      <circle cx="111" cy="108" r="4" fill="#FAF4EC" />
      <circle cx="111" cy="108" r="1.5" fill="#C88264" />
      <text
        x="98"
        y="65"
        textAnchor="middle"
        fill="#4A3D34"
        fontSize="12.5"
        fontFamily="Fraunces, Georgia, serif"
        fontStyle="italic"
      >
        {label}
      </text>
    </g>
  </svg>
));
MeadowSignpost.displayName = 'MeadowSignpost';
