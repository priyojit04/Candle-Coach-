import { useId } from 'react';

interface ChargingBullGraphicProps {
  mood?: 'bull' | 'bear';
  compact?: boolean;
  className?: string;
}

/**
 * Geometric faceted Charging Bull & Market Bear illustrations crafted specifically
 * for trading momentum indicators, hero showcases, and AI pattern verdicts.
 */
export function ChargingBullGraphic({
  mood = 'bull',
  compact = false,
  className = '',
}: ChargingBullGraphicProps) {
  const uid = useId().replace(/:/g, '');
  const gradBody = `cc-bull-body-${uid}`;
  const gradHorn = `cc-bull-horn-${uid}`;
  const gradGlow = `cc-bull-glow-${uid}`;

  if (mood === 'bear') {
    return (
      <svg
        viewBox={compact ? '0 0 88 58' : '0 0 220 130'}
        className={className}
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={gradGlow} cx="50%" cy="55%" r="50%">
            <stop offset="0%" stopColor="#EF4444" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#EF4444" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={gradBody} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F87171" />
            <stop offset="55%" stopColor="#EF4444" />
            <stop offset="100%" stopColor="#991B1B" />
          </linearGradient>
        </defs>

        {!compact && (
          <>
            <ellipse cx="112" cy="74" rx="84" ry="42" fill={`url(#${gradGlow})`} className="cc-bull-aura" />
            <path
              d="M 24 34 Q 95 46 196 106"
              fill="none"
              stroke="#EF4444"
              strokeOpacity="0.45"
              strokeWidth="1.75"
              strokeDasharray="6 4"
              className="cc-arc-flow"
            />
          </>
        )}

        <g transform={compact ? 'scale(0.4) translate(4, 6)' : undefined}>
          <g className="cc-bear-stride">
            {/* Heavy Bear Back & Hump */}
            <polygon points="48,54 88,36 132,38 148,56 126,76 62,74" fill={`url(#${gradBody})`} />
            <polygon points="88,36 132,38 118,58 76,56" fill="#FCA5A5" fillOpacity="0.28" />
            {/* Head & Snout angled downward */}
            <polygon points="132,38 164,48 178,66 164,78 142,72 138,56" fill="#EF4444" />
            <polygon points="140,34 148,42 135,44" fill="#FCA5A5" />
            {/* Foreleg & Hindleg */}
            <polygon points="124,74 138,76 146,104 130,104" fill="#B91C1C" />
            <polygon points="62,72 80,74 72,104 54,104" fill="#991B1B" />
            <polygon points="94,72 110,72 104,98 90,98" fill="#DC2626" />
            {/* Eye glint */}
            <circle cx="158" cy="57" r="2.2" fill="#FEF2F2" />
          </g>
        </g>
      </svg>
    );
  }

  return (
    <svg
      viewBox={compact ? '0 0 92 58' : '0 0 240 138'}
      className={className}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={gradGlow} cx="52%" cy="54%" r="50%">
          <stop offset="0%" stopColor="#22C55E" stopOpacity="0.36" />
          <stop offset="55%" stopColor="#38BDF8" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#22C55E" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={gradBody} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#15803D" />
          <stop offset="52%" stopColor="#22C55E" />
          <stop offset="100%" stopColor="#4ADE80" />
        </linearGradient>
        <linearGradient id={gradHorn} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#4ADE80" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>

      {!compact && (
        <>
          <ellipse
            cx="126"
            cy="76"
            rx="94"
            ry="44"
            fill={`url(#${gradGlow})`}
            className="cc-bull-aura"
          />

          {/* Ascending candlestick steps behind the charging bull */}
          <g opacity="0.55">
            <line x1="28" y1="90" x2="28" y2="112" stroke="#22C55E" strokeWidth="1.5" />
            <rect x="24" y="96" width="8" height="12" rx="1.5" fill="#22C55E" />

            <line x1="44" y1="78" x2="44" y2="106" stroke="#22C55E" strokeWidth="1.5" />
            <rect x="40" y="84" width="8" height="16" rx="1.5" fill="#4ADE80" />

            <line x1="60" y1="64" x2="60" y2="96" stroke="#4ADE80" strokeWidth="1.5" />
            <rect x="56" y="68" width="8" height="20" rx="1.5" fill="#86EFAC" />
          </g>

          {/* Sweeping bullish breakout arc */}
          <path
            d="M 22 114 Q 112 104 214 38"
            fill="none"
            stroke={`url(#${gradHorn})`}
            strokeOpacity="0.5"
            strokeWidth="1.75"
            strokeDasharray="6 4"
            className="cc-arc-flow"
          />
          <polygon points="218,35 206,36 213,46" fill="#38BDF8" fillOpacity="0.7" />
        </>
      )}

      <g transform={compact ? 'scale(0.4) translate(-10, -4)' : undefined}>
        <g className="cc-bull-stride">
          {/* Whip tail */}
          <path
            d="M 60 56 Q 38 44 34 28 Q 42 36 58 49"
            fill="none"
            stroke="#4ADE80"
            strokeWidth="2.6"
            strokeLinecap="round"
          />

          {/* Hindquarter & Back */}
          <polygon points="58,52 108,38 118,72 68,78" fill={`url(#${gradBody})`} />
          <polygon points="74,50 108,38 114,56 80,62" fill="#86EFAC" fillOpacity="0.22" />

          {/* Muscular Shoulder Crest */}
          <polygon points="108,38 142,26 172,44 160,72 118,72" fill={`url(#${gradBody})`} />
          <polygon points="142,26 172,44 150,54 128,42" fill="#86EFAC" fillOpacity="0.32" />

          {/* Lowered Charging Head & Jaw */}
          <polygon points="164,44 194,48 202,64 186,76 160,70" fill="#22C55E" />
          <polygon points="170,48 194,48 188,60 166,58" fill="#86EFAC" fillOpacity="0.35" />

          {/* Iconic Sweeping Bull Horns */}
          <path
            d="M 178 46 Q 198 30 212 16 Q 204 34 186 50 Z"
            fill={`url(#${gradHorn})`}
          />
          <path
            d="M 170 43 Q 186 24 198 14 Q 191 29 178 46 Z"
            fill="#86EFAC"
            fillOpacity="0.82"
          />

          {/* Dynamic Charging Legs */}
          {/* Hind leg pushing back */}
          <polygon points="68,76 84,74 64,106 50,106" fill="#16A34A" />
          {/* Inner hind leg */}
          <polygon points="88,74 102,72 98,100 86,100" fill="#15803D" />
          {/* Front leg tucked forward */}
          <polygon points="142,70 158,70 176,94 164,98" fill="#22C55E" />
          {/* Planted front leg */}
          <polygon points="122,72 138,72 134,108 118,108" fill="#16A34A" />

          {/* Sharp glowing eye */}
          <circle cx="186" cy="55" r="2.2" fill="#ECFEFF" />
        </g>
      </g>
    </svg>
  );
}
