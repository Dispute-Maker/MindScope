import React from 'react';

/**
 * Shared SVG definitions for MindScope's hand-painted watercolor & fine-ink aesthetic.
 * Inspired by delicate countryside gouache on textured cotton paper.
 */
export const WatercolorDefs: React.FC = () => (
  <defs>
    {/* Subtle hand-drawn organic watercolor wash edge */}
    <filter id="wc-wash" x="-12%" y="-12%" width="124%" height="124%">
      <feTurbulence
        type="fractalNoise"
        baseFrequency="0.025"
        numOctaves="2"
        seed="7"
        result="noise"
      />
      <feDisplacementMap
        in="SourceGraphic"
        in2="noise"
        scale="3.2"
        xChannelSelector="R"
        yChannelSelector="G"
      />
    </filter>

    {/* Gentle pencil wobble for hand-drawn storybook lines */}
    <filter id="pencil-wobble" x="-6%" y="-6%" width="112%" height="112%">
      <feTurbulence
        type="fractalNoise"
        baseFrequency="0.045"
        numOctaves="2"
        seed="14"
        result="noise"
      />
      <feDisplacementMap
        in="SourceGraphic"
        in2="noise"
        scale="1.15"
        xChannelSelector="R"
        yChannelSelector="G"
      />
    </filter>

    {/* Soft golden sunlight bloom */}
    <radialGradient id="sunlight-glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stopColor="#FFF9DF" stopOpacity="0.94" />
      <stop offset="38%" stopColor="#FBEAB8" stopOpacity="0.48" />
      <stop offset="72%" stopColor="#F7DFC4" stopOpacity="0.18" />
      <stop offset="100%" stopColor="#F6E5B6" stopOpacity="0" />
    </radialGradient>

    {/* Atmospheric warm horizon haze separating distant ridges from midground hills */}
    <linearGradient id="valley-mist-wash" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#FAF4E6" stopOpacity="0" />
      <stop offset="52%" stopColor="#FBF3E4" stopOpacity="0.58" />
      <stop offset="100%" stopColor="#F4ECD8" stopOpacity="0.12" />
    </linearGradient>

    {/* Distant misty periwinkle-blue mountain wash with richer atmospheric depth */}
    <linearGradient id="distant-mountain-wash" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#AEC6D6" stopOpacity="0.9" />
      <stop offset="48%" stopColor="#C4D6E0" stopOpacity="0.78" />
      <stop offset="82%" stopColor="#DCE4E5" stopOpacity="0.55" />
      <stop offset="100%" stopColor="#F0EDE2" stopOpacity="0.18" />
    </linearGradient>

    {/* Secondary distant ridge in soft lavender-blue watercolor */}
    <linearGradient id="distant-ridge-right" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#BCCAD9" stopOpacity="0.82" />
      <stop offset="58%" stopColor="#D1DBE2" stopOpacity="0.64" />
      <stop offset="100%" stopColor="#ECECE2" stopOpacity="0.16" />
    </linearGradient>

    {/* Midground sunlit countryside hills with natural warm-to-sage depth */}
    <linearGradient id="mid-hill-wash" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#A9BC7D" />
      <stop offset="32%" stopColor="#BCC98B" />
      <stop offset="68%" stopColor="#C8D296" />
      <stop offset="100%" stopColor="#DAE0AC" />
    </linearGradient>

    <linearGradient id="sage-hill-wash" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#8EA36E" />
      <stop offset="55%" stopColor="#A9B984" />
      <stop offset="100%" stopColor="#CED6A6" />
    </linearGradient>

    {/* Warm sunlit hillside glow wash for subtle watercolor relief */}
    <radialGradient id="hill-sun-patch" cx="50%" cy="45%" r="55%">
      <stop offset="0%" stopColor="#E4E4A2" stopOpacity="0.72" />
      <stop offset="55%" stopColor="#D1DA97" stopOpacity="0.34" />
      <stop offset="100%" stopColor="#C5CF8F" stopOpacity="0" />
    </radialGradient>

    {/* Soft mossy-sage watercolor valley shadow */}
    <radialGradient id="hill-shadow-patch" cx="50%" cy="50%" r="55%">
      <stop offset="0%" stopColor="#7C925E" stopOpacity="0.46" />
      <stop offset="62%" stopColor="#8FA36F" stopOpacity="0.22" />
      <stop offset="100%" stopColor="#9DB07C" stopOpacity="0" />
    </radialGradient>

    {/* Rich, sunlit spring foreground meadow with warm light-to-deep mossy framing */}
    <linearGradient id="foreground-meadow-wash" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#E4E2A9" />
      <stop offset="34%" stopColor="#D2D795" />
      <stop offset="70%" stopColor="#B6C582" />
      <stop offset="100%" stopColor="#94AA6B" />
    </linearGradient>

    {/* Warm stone countryside path with sunlit cream & soft sandy ochre shading */}
    <linearGradient id="stone-path-wash" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stopColor="#F2EBDC" stopOpacity="0.94" />
      <stop offset="50%" stopColor="#E4DAC6" stopOpacity="0.88" />
      <stop offset="100%" stopColor="#D4C7B0" stopOpacity="0.82" />
    </linearGradient>

    {/* Richer pink flowering blossom canopy washes (sakura blush, warm coral-rose, ivory-peach) */}
    <radialGradient id="blossom-cloud-pink" cx="42%" cy="36%" r="58%">
      <stop offset="0%" stopColor="#FFF5F0" stopOpacity="0.96" />
      <stop offset="46%" stopColor="#F3C5BE" stopOpacity="0.88" />
      <stop offset="82%" stopColor="#E3A69E" stopOpacity="0.52" />
      <stop offset="100%" stopColor="#D99890" stopOpacity="0" />
    </radialGradient>

    <radialGradient id="blossom-cloud-rose" cx="46%" cy="44%" r="54%">
      <stop offset="0%" stopColor="#F8D6D0" stopOpacity="0.94" />
      <stop offset="52%" stopColor="#E4ABA3" stopOpacity="0.76" />
      <stop offset="85%" stopColor="#D28E86" stopOpacity="0.34" />
      <stop offset="100%" stopColor="#C9837B" stopOpacity="0" />
    </radialGradient>

    <radialGradient id="blossom-cloud-peach" cx="45%" cy="40%" r="55%">
      <stop offset="0%" stopColor="#FFF7E9" stopOpacity="0.9" />
      <stop offset="55%" stopColor="#F5D7C6" stopOpacity="0.62" />
      <stop offset="100%" stopColor="#EBC2B2" stopOpacity="0" />
    </radialGradient>

    <radialGradient id="blossom-cloud-lavender" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stopColor="#F6EFF9" stopOpacity="0.88" />
      <stop offset="58%" stopColor="#D8CBE4" stopOpacity="0.58" />
      <stop offset="100%" stopColor="#C4B4D6" stopOpacity="0" />
    </radialGradient>

    {/* Soft dappled tree shadow wash on sunlit meadow */}
    <radialGradient id="tree-ground-shadow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stopColor="#5F7246" stopOpacity="0.34" />
      <stop offset="65%" stopColor="#728557" stopOpacity="0.16" />
      <stop offset="100%" stopColor="#7E9162" stopOpacity="0" />
    </radialGradient>

    {/* Girl tunic soft linen watercolor wash (strictly preserved) */}
    <linearGradient id="girl-tunic-wash" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stopColor="#F4EFE3" />
      <stop offset="60%" stopColor="#E4E1CF" />
      <stop offset="100%" stopColor="#CFD7BE" />
    </linearGradient>

    {/* Puppy warm fluffy cream wash (strictly preserved) */}
    <radialGradient id="puppy-fur-wash" cx="40%" cy="35%" r="65%">
      <stop offset="0%" stopColor="#FFFFFF" />
      <stop offset="72%" stopColor="#F8F4EA" />
      <stop offset="100%" stopColor="#E2DACB" />
    </radialGradient>
  </defs>
);
