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

    {/* Soft golden sunlight bloom — luminous morning warmth without harsh glare */}
    <radialGradient id="sunlight-glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stopColor="#FFFBE4" stopOpacity="0.96" />
      <stop offset="36%" stopColor="#FCE5A6" stopOpacity="0.54" />
      <stop offset="70%" stopColor="#F8D8B2" stopOpacity="0.2" />
      <stop offset="100%" stopColor="#F5DEB0" stopOpacity="0" />
    </radialGradient>

    {/* Atmospheric warm horizon haze separating distant ridges from midground hills */}
    <linearGradient id="valley-mist-wash" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#FCF6E8" stopOpacity="0" />
      <stop offset="48%" stopColor="#FDF5E4" stopOpacity="0.64" />
      <stop offset="100%" stopColor="#F3EBD6" stopOpacity="0.14" />
    </linearGradient>

    {/* Distant misty cerulean-periwinkle mountain wash — soft & recessed for true background depth */}
    <linearGradient id="distant-mountain-wash" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#8FB4CD" stopOpacity="0.92" />
      <stop offset="46%" stopColor="#ABC7D9" stopOpacity="0.82" />
      <stop offset="80%" stopColor="#CDE0E8" stopOpacity="0.58" />
      <stop offset="100%" stopColor="#EFECE0" stopOpacity="0.16" />
    </linearGradient>

    {/* Secondary distant ridge in soft periwinkle-lavender watercolor */}
    <linearGradient id="distant-ridge-right" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#9FB7CE" stopOpacity="0.86" />
      <stop offset="56%" stopColor="#BDCEE0" stopOpacity="0.66" />
      <stop offset="100%" stopColor="#EAEBE0" stopOpacity="0.15" />
    </linearGradient>

    {/* Midground sunlit countryside hills with richer pastoral sage-to-warm-olive depth */}
    <linearGradient id="mid-hill-wash" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#8EAE63" />
      <stop offset="30%" stopColor="#A4BF71" />
      <stop offset="66%" stopColor="#B5CB7E" />
      <stop offset="100%" stopColor="#CBD895" />
    </linearGradient>

    <linearGradient id="sage-hill-wash" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#779356" />
      <stop offset="55%" stopColor="#94AD6D" />
      <stop offset="100%" stopColor="#BED08F" />
    </linearGradient>

    {/* Warm sunlit hillside glow wash for luminous watercolor relief */}
    <radialGradient id="hill-sun-patch" cx="50%" cy="45%" r="55%">
      <stop offset="0%" stopColor="#E4E592" stopOpacity="0.78" />
      <stop offset="54%" stopColor="#C8D682" stopOpacity="0.38" />
      <stop offset="100%" stopColor="#B8C978" stopOpacity="0" />
    </radialGradient>

    {/* Deeper mossy-sage watercolor valley shadow for hill contour separation */}
    <radialGradient id="hill-shadow-patch" cx="50%" cy="50%" r="55%">
      <stop offset="0%" stopColor="#637E46" stopOpacity="0.54" />
      <stop offset="60%" stopColor="#799357" stopOpacity="0.26" />
      <stop offset="100%" stopColor="#8DA568" stopOpacity="0" />
    </radialGradient>

    {/* Rich, luminous spring foreground meadow with warm sunlit crest to deep mossy foreground */}
    <linearGradient id="foreground-meadow-wash" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#D7DC8D" />
      <stop offset="30%" stopColor="#BCCC75" />
      <stop offset="66%" stopColor="#95B060" />
      <stop offset="100%" stopColor="#718E4A" />
    </linearGradient>

    {/* Warm stone countryside path with sunlit limestone cream & soft sandy ochre shading */}
    <linearGradient id="stone-path-wash" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stopColor="#F6EFE0" stopOpacity="0.96" />
      <stop offset="50%" stopColor="#E7DAC2" stopOpacity="0.91" />
      <stop offset="100%" stopColor="#D3C2A6" stopOpacity="0.86" />
    </linearGradient>

    {/* Luminous pink flowering blossom canopy washes (sakura blush, expressive coral-rose, warm peach) */}
    <radialGradient id="blossom-cloud-pink" cx="38%" cy="34%" r="60%">
      <stop offset="0%" stopColor="#FFF6F1" stopOpacity="0.97" />
      <stop offset="44%" stopColor="#F4BCB4" stopOpacity="0.9" />
      <stop offset="80%" stopColor="#E0948B" stopOpacity="0.56" />
      <stop offset="100%" stopColor="#D3847B" stopOpacity="0" />
    </radialGradient>

    <radialGradient id="blossom-cloud-rose" cx="44%" cy="42%" r="56%">
      <stop offset="0%" stopColor="#FACFC8" stopOpacity="0.95" />
      <stop offset="50%" stopColor="#E49B92" stopOpacity="0.8" />
      <stop offset="84%" stopColor="#CD7E76" stopOpacity="0.4" />
      <stop offset="100%" stopColor="#BF7068" stopOpacity="0" />
    </radialGradient>

    {/* Soft shaded underside blossom wash for natural top-left sunlight vs. shaded canopy depth */}
    <radialGradient id="blossom-cloud-shadow" cx="55%" cy="58%" r="54%">
      <stop offset="0%" stopColor="#C47873" stopOpacity="0.46" />
      <stop offset="60%" stopColor="#CE8883" stopOpacity="0.24" />
      <stop offset="100%" stopColor="#D89892" stopOpacity="0" />
    </radialGradient>

    <radialGradient id="blossom-cloud-peach" cx="40%" cy="36%" r="56%">
      <stop offset="0%" stopColor="#FFF8E8" stopOpacity="0.93" />
      <stop offset="54%" stopColor="#F6D1BC" stopOpacity="0.68" />
      <stop offset="100%" stopColor="#EAB8A4" stopOpacity="0" />
    </radialGradient>

    <radialGradient id="blossom-cloud-lavender" cx="48%" cy="46%" r="52%">
      <stop offset="0%" stopColor="#F7EFFA" stopOpacity="0.9" />
      <stop offset="56%" stopColor="#D2C1E2" stopOpacity="0.64" />
      <stop offset="100%" stopColor="#BAA6D1" stopOpacity="0" />
    </radialGradient>

    {/* Richer dappled tree shadow wash grounding trunks onto sunlit meadow */}
    <radialGradient id="tree-ground-shadow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stopColor="#485E35" stopOpacity="0.42" />
      <stop offset="62%" stopColor="#5E7546" stopOpacity="0.2" />
      <stop offset="100%" stopColor="#728956" stopOpacity="0" />
    </radialGradient>

    {/* Khushi's soft sage-cream linen tunic wash (preserved palette, enhanced luminous fold depth) */}
    <linearGradient id="girl-tunic-wash" x1="15%" y1="0%" x2="88%" y2="100%">
      <stop offset="0%" stopColor="#F9F4E8" />
      <stop offset="54%" stopColor="#E7E3CE" />
      <stop offset="100%" stopColor="#C5D0B1" />
    </linearGradient>

    {/* Khushi's soft dark sepia bob hair wash (preserved dark sepia identity with subtle sunlit crown) */}
    <linearGradient id="girl-hair-wash" x1="25%" y1="0%" x2="75%" y2="100%">
      <stop offset="0%" stopColor="#4B3C35" />
      <stop offset="42%" stopColor="#372C27" />
      <stop offset="100%" stopColor="#261D19" />
    </linearGradient>

    {/* Puppy luminous fluffy white watercolor wash (strictly white, clean warm-paper edge shadow) */}
    <radialGradient id="puppy-fur-wash" cx="38%" cy="32%" r="66%">
      <stop offset="0%" stopColor="#FFFFFF" />
      <stop offset="68%" stopColor="#FAF8F2" />
      <stop offset="100%" stopColor="#E4DDD0" />
    </radialGradient>
  </defs>
);
