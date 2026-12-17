import { useEffect, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import type { CandleDiagramId } from '../types';

interface HeroCandlePoint {
  id: number;
  label: string;
  note: string;
  open: number;
  high: number;
  low: number;
  close: number;
}

const HERO_CANDLES: HeroCandlePoint[] = [
  {
    id: 0,
    label: 'Red Candle',
    note: 'Sellers pushed price lower from open to close.',
    open: 78,
    high: 82,
    low: 64,
    close: 66,
  },
  {
    id: 1,
    label: 'Red Candle',
    note: 'Selling pressure continued toward the lower zone.',
    open: 66,
    high: 69,
    low: 52,
    close: 55,
  },
  {
    id: 2,
    label: 'Doji',
    note: 'Open and close ended near the same price — buyers and sellers paused.',
    open: 55,
    high: 60,
    low: 48,
    close: 55.5,
  },
  {
    id: 3,
    label: 'Hammer',
    note: 'Long lower wick shows sellers pushed down, then buyers lifted price back up.',
    open: 54,
    high: 57,
    low: 33,
    close: 55,
  },
  {
    id: 4,
    label: 'Bullish Engulfing',
    note: 'A taller green candle climbed past the previous small body, showing stronger buying.',
    open: 54,
    high: 70,
    low: 52,
    close: 68,
  },
  {
    id: 5,
    label: 'Green Candle',
    note: 'Price closed near the top of the candle, continuing the recovery.',
    open: 68,
    high: 81,
    low: 66,
    close: 79,
  },
  {
    id: 6,
    label: 'Upper Wick',
    note: 'A tall top wick shows price briefly tested higher before pulling back.',
    open: 79,
    high: 92,
    low: 77,
    close: 81,
  },
];

export function HeroChartIllustration() {
  const [selectedId, setSelectedId] = useState<number>(3);
  const [autoTour, setAutoTour] = useState<boolean>(false);
  const active = HERO_CANDLES[selectedId] ?? HERO_CANDLES[3];

  useEffect(() => {
    if (!autoTour) return;
    const timer = window.setInterval(() => {
      setSelectedId((prev) => (prev + 1) % HERO_CANDLES.length);
    }, 2800);
    return () => window.clearInterval(timer);
  }, [autoTour]);

  const toY = (val: number) => 195 - (val / 100) * 165;
  const activeCx = 46 + selectedId * 54;
  const isActiveBull = active.close >= active.open;

  const handleStep = (delta: number) => {
    setAutoTour(false);
    setSelectedId((prev) => (prev + delta + HERO_CANDLES.length) % HERO_CANDLES.length);
  };

  return (
    <div className="cc-card-enter cc-panel flex h-full flex-col justify-between rounded-2xl p-5 sm:p-6">
      <div className="flex items-center justify-between gap-4 border-b border-[#1E293B] pb-4">
        <div>
          <p className="text-xs font-medium text-[#94A3B8]">Interactive preview</p>
          <p className="mt-0.5 font-display text-sm font-semibold text-[#F8FAFC]">
            Click any candle to inspect its story
          </p>
        </div>

        <button
          type="button"
          onClick={() => setAutoTour((prev) => !prev)}
          aria-pressed={autoTour}
          className={`cc-pressable inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
            autoTour
              ? 'border-[#22C55E]/50 bg-[#14532D]/40 text-[#86EFAC]'
              : 'border-[#1E293B] bg-[#090F1A] text-[#CBD5E1] hover:border-[#4ADE80] hover:text-[#F8FAFC]'
          }`}
        >
          {autoTour ? (
            <>
              <Pause className="h-3 w-3 text-[#4ADE80]" aria-hidden="true" />
              <span>Pause Tour</span>
            </>
          ) : (
            <>
              <Play className="h-3 w-3 text-[#4ADE80]" aria-hidden="true" />
              <span>Play Tour</span>
            </>
          )}
        </button>
      </div>

      {/* Live OHLC telemetry readout for selected candle */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1A2438] bg-[#090F1A] px-3.5 py-2 font-mono text-xs tabular-nums">
        <span className={isActiveBull ? 'font-semibold text-[#4ADE80]' : 'font-semibold text-[#FCA5A5]'}>
          {active.label}
        </span>
        <div className="flex items-center gap-3 text-[#94A3B8]">
          <span>
            O <strong className="font-medium text-[#E2E8F0]">${active.open.toFixed(0)}</strong>
          </span>
          <span>
            H <strong className="font-medium text-[#86EFAC]">${active.high.toFixed(0)}</strong>
          </span>
          <span>
            L <strong className="font-medium text-[#FCA5A5]">${active.low.toFixed(0)}</strong>
          </span>
          <span>
            C <strong className="font-medium text-[#F8FAFC]">${active.close.toFixed(0)}</strong>
          </span>
        </div>
      </div>

      <div className="my-3 rounded-xl border border-[#1A2438] bg-[#090F1A] px-2 py-2">
        <svg
          viewBox="0 0 420 210"
          className="h-48 w-full select-none sm:h-52"
          role="img"
          aria-label="Interactive candlestick chart preview"
        >
          <defs>
            <linearGradient id="cc-support-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22C55E" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#22C55E" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal grid lines */}
          {[35, 75, 115, 155].map((y) => (
            <line
              key={y}
              x1="16"
              y1={y}
              x2="404"
              y2={y}
              stroke="#192336"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          ))}

          {/* Support zone band */}
          <rect
            x="16"
            y={toY(57)}
            width="388"
            height={toY(33) - toY(57)}
            fill="url(#cc-support-grad)"
            rx="4"
          />

          {/* Sliding highlight capsule using compositor transform */}
          <g
            style={{
              transform: `translateX(${activeCx - 18}px)`,
              transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            <rect
              x={0}
              y={18}
              width={36}
              height={172}
              rx={7}
              fill="#1E293B"
              fillOpacity="0.65"
              stroke="#3B4D6B"
              strokeWidth="1"
            />
          </g>

          {HERO_CANDLES.map((c, idx) => {
            const cx = 46 + idx * 54;
            const isGreen = c.close >= c.open;
            const fill = isGreen ? '#22C55E' : '#EF4444';
            const isSelected = c.id === selectedId;
            const yHigh = toY(c.high);
            const yLow = toY(c.low);
            const yTop = toY(Math.max(c.open, c.close));
            const bodyHeight = Math.max(4, Math.abs(toY(c.close) - toY(c.open)));

            return (
              <g
                key={c.id}
                onClick={() => {
                  setAutoTour(false);
                  setSelectedId(c.id);
                }}
                className="group cursor-pointer"
                role="button"
                tabIndex={0}
                aria-label={`${c.label}: ${c.note}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setAutoTour(false);
                    setSelectedId(c.id);
                  }
                }}
              >
                <rect x={cx - 22} y={14} width={44} height={180} fill="transparent" />

                <g
                  className="cc-candle-anim transition-opacity duration-150"
                  style={
                    {
                      '--cc-delay': `${idx * 45}ms`,
                      opacity: isSelected ? 1 : 0.82,
                    } as CSSProperties
                  }
                >
                  <line
                    x1={cx}
                    y1={yHigh}
                    x2={cx}
                    y2={yLow}
                    stroke={fill}
                    strokeWidth={isSelected ? '2.6' : '2'}
                    strokeLinecap="round"
                  />
                  <rect
                    x={cx - 10}
                    y={yTop}
                    width={20}
                    height={bodyHeight}
                    rx={2.5}
                    fill={fill}
                  />
                </g>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-[#1A2438] bg-[#090F1A] p-4">
        {autoTour && (
          <div
            key={`tour-bar-${selectedId}`}
            aria-hidden="true"
            className="cc-tour-progress absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-[#22C55E] to-[#38BDF8]"
          />
        )}
        <div key={active.id} className="cc-card-enter">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[#F8FAFC]">{active.label}</span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-[#4ADE80] tabular-nums">
                {selectedId + 1} / {HERO_CANDLES.length}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous candle"
                  onClick={() => handleStep(-1)}
                  className="cc-pressable inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#1E293B] bg-[#101827] text-[#94A3B8] hover:border-[#334155] hover:text-[#F8FAFC] cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Next candle"
                  onClick={() => handleStep(1)}
                  className="cc-pressable inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#1E293B] bg-[#101827] text-[#94A3B8] hover:border-[#334155] hover:text-[#F8FAFC] cursor-pointer"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-[#CBD5E1]">{active.note}</p>
        </div>
      </div>
    </div>
  );
}

export function GlossaryCandleIllustration({ id }: { id: CandleDiagramId }) {
  return (
    <svg
      viewBox="0 0 160 110"
      className="h-28 w-full rounded-lg border border-[#1A2438] bg-[#090F1A]"
      role="img"
      aria-label={`${id} diagram`}
    >
      <line x1="12" y1="55" x2="148" y2="55" stroke="#182234" strokeWidth="1" strokeDasharray="3 3" />

      {id === 'green-candle' && (
        <g className="cc-candle-anim">
          <line x1="80" y1="16" x2="80" y2="94" stroke="#22C55E" strokeWidth="2.5" />
          <rect x="66" y="30" width="28" height="48" rx="2.5" fill="#22C55E" />
          <text x="102" y="34" fill="#94A3B8" fontSize="9" fontFamily="monospace">
            Close
          </text>
          <text x="102" y="78" fill="#94A3B8" fontSize="9" fontFamily="monospace">
            Open
          </text>
        </g>
      )}

      {id === 'red-candle' && (
        <g className="cc-candle-anim">
          <line x1="80" y1="16" x2="80" y2="94" stroke="#EF4444" strokeWidth="2.5" />
          <rect x="66" y="30" width="28" height="48" rx="2.5" fill="#EF4444" />
          <text x="102" y="34" fill="#94A3B8" fontSize="9" fontFamily="monospace">
            Open
          </text>
          <text x="102" y="78" fill="#94A3B8" fontSize="9" fontFamily="monospace">
            Close
          </text>
        </g>
      )}

      {id === 'body' && (
        <g className="cc-candle-anim">
          <line x1="68" y1="18" x2="68" y2="92" stroke="#475569" strokeWidth="2" />
          <rect x="54" y="32" width="28" height="44" rx="2.5" fill="#22C55E" />
          <line x1="88" y1="32" x2="104" y2="32" stroke="#94A3B8" strokeWidth="1" />
          <line x1="88" y1="76" x2="104" y2="76" stroke="#94A3B8" strokeWidth="1" />
          <line x1="104" y1="32" x2="104" y2="76" stroke="#94A3B8" strokeWidth="1" />
          <text x="110" y="57" fill="#E2E8F0" fontSize="9.5" fontFamily="monospace">
            Body
          </text>
        </g>
      )}

      {id === 'wick' && (
        <g className="cc-candle-anim">
          <line x1="68" y1="14" x2="68" y2="96" stroke="#F8FAFC" strokeWidth="2.5" />
          <rect x="56" y="42" width="24" height="26" rx="2.5" fill="#475569" />
          <line x1="74" y1="22" x2="98" y2="22" stroke="#94A3B8" strokeWidth="1" />
          <text x="102" y="25" fill="#E2E8F0" fontSize="9" fontFamily="monospace">
            Upper wick
          </text>
          <line x1="74" y1="86" x2="98" y2="86" stroke="#94A3B8" strokeWidth="1" />
          <text x="102" y="89" fill="#E2E8F0" fontSize="9" fontFamily="monospace">
            Lower wick
          </text>
        </g>
      )}

      {id === 'doji' && (
        <g className="cc-candle-anim">
          <line x1="80" y1="20" x2="80" y2="90" stroke="#CBD5E1" strokeWidth="2.5" />
          <rect x="64" y="53" width="32" height="4" rx="1.5" fill="#CBD5E1" />
        </g>
      )}

      {id === 'hammer' && (
        <g className="cc-candle-anim">
          <line x1="80" y1="22" x2="80" y2="92" stroke="#22C55E" strokeWidth="2.5" />
          <rect x="66" y="24" width="28" height="16" rx="2.5" fill="#22C55E" />
        </g>
      )}

      {id === 'shooting-star' && (
        <g className="cc-candle-anim">
          <line x1="80" y1="18" x2="80" y2="88" stroke="#EF4444" strokeWidth="2.5" />
          <rect x="66" y="70" width="28" height="16" rx="2.5" fill="#EF4444" />
        </g>
      )}

      {id === 'engulfing' && (
        <g>
          <g className="cc-candle-anim" style={{ '--cc-delay': '0ms' } as CSSProperties}>
            <line x1="60" y1="36" x2="60" y2="74" stroke="#EF4444" strokeWidth="2" />
            <rect x="50" y="44" width="20" height="22" rx="2.5" fill="#EF4444" />
          </g>
          <g className="cc-candle-anim" style={{ '--cc-delay': '80ms' } as CSSProperties}>
            <line x1="100" y1="18" x2="100" y2="92" stroke="#22C55E" strokeWidth="2.5" />
            <rect x="86" y="26" width="28" height="58" rx="2.5" fill="#22C55E" />
          </g>
        </g>
      )}

      {id === 'morning-star' && (
        <g>
          <g className="cc-candle-anim" style={{ '--cc-delay': '0ms' } as CSSProperties}>
            <line x1="42" y1="20" x2="42" y2="72" stroke="#EF4444" strokeWidth="2" />
            <rect x="32" y="24" width="20" height="40" rx="2.5" fill="#EF4444" />
          </g>
          <g className="cc-candle-anim" style={{ '--cc-delay': '65ms' } as CSSProperties}>
            <line x1="80" y1="68" x2="80" y2="92" stroke="#CBD5E1" strokeWidth="2" />
            <rect x="72" y="75" width="16" height="9" rx="1.5" fill="#CBD5E1" />
          </g>
          <g className="cc-candle-anim" style={{ '--cc-delay': '130ms' } as CSSProperties}>
            <line x1="118" y1="24" x2="118" y2="78" stroke="#22C55E" strokeWidth="2" />
            <rect x="108" y="30" width="20" height="42" rx="2.5" fill="#22C55E" />
          </g>
        </g>
      )}

      {id === 'evening-star' && (
        <g>
          <g className="cc-candle-anim" style={{ '--cc-delay': '0ms' } as CSSProperties}>
            <line x1="42" y1="36" x2="42" y2="88" stroke="#22C55E" strokeWidth="2" />
            <rect x="32" y="44" width="20" height="40" rx="2.5" fill="#22C55E" />
          </g>
          <g className="cc-candle-anim" style={{ '--cc-delay': '65ms' } as CSSProperties}>
            <line x1="80" y1="18" x2="80" y2="42" stroke="#CBD5E1" strokeWidth="2" />
            <rect x="72" y="25" width="16" height="9" rx="1.5" fill="#CBD5E1" />
          </g>
          <g className="cc-candle-anim" style={{ '--cc-delay': '130ms' } as CSSProperties}>
            <line x1="118" y1="30" x2="118" y2="84" stroke="#EF4444" strokeWidth="2" />
            <rect x="108" y="36" width="20" height="42" rx="2.5" fill="#EF4444" />
          </g>
        </g>
      )}
    </svg>
  );
}
