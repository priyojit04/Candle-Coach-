import type { CSSProperties } from 'react';
import { ArrowRight, BookOpen } from 'lucide-react';
import type {
  CreateAlertInput,
  MarketCandlesResponse,
  MarketSelection,
  MarketSymbol,
  MarketSymbolMeta,
  PageId,
  PriceAlert,
} from '../types';
import { HeroChartIllustration } from './CandleDiagram';
import { LiveCandlestickWidget } from './LiveCandlestickWidget';

interface HomeViewProps {
  onNavigate: (page: PageId) => void;
  marketSelection: MarketSelection;
  onMarketSelectionChange: (next: MarketSelection) => void;
  onAnalyzeLiveChart: (payload: MarketCandlesResponse) => void;
  alerts: PriceAlert[];
  onCreateAlert: (input: CreateAlertInput) => void;
  onPriceObserved: (symbol: MarketSymbol, price: number) => void;
  customMarkets: MarketSymbolMeta[];
  onAddCustomMarket: (meta: MarketSymbolMeta) => void;
  onRemoveCustomMarket: (symbol: MarketSymbol) => void;
}

const STEPS = [
  {
    number: '01',
    title: 'Upload your chart screenshot',
    description: 'Drop any PNG, JPG, or WEBP screenshot from your trading app or browser.',
  },
  {
    number: '02',
    title: 'AI reads the candles',
    description: 'Vision analysis inspects candle bodies, wicks, recent direction, and price zones.',
  },
  {
    number: '03',
    title: 'Get a simple explanation',
    description: 'See whether the pattern leans bullish, bearish, or neutral in plain English.',
  },
];

export function HomeView({
  onNavigate,
  marketSelection,
  onMarketSelectionChange,
  onAnalyzeLiveChart,
  alerts,
  onCreateAlert,
  onPriceObserved,
  customMarkets,
  onAddCustomMarket,
  onRemoveCustomMarket,
}: HomeViewProps) {
  return (
    <div className="space-y-14">
      <section className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="cc-card-enter flex flex-col justify-center lg:col-span-6">
          <p className="text-sm font-medium text-[#4ADE80]">
            Beginner candlestick guide · Plain English
          </p>

          <h1 className="mt-4 font-display text-[clamp(2.25rem,4vw,3.5rem)] font-bold leading-[1.1] tracking-tight text-[#F8FAFC]">
            Understand any chart, even if you are new
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-[#94A3B8]">
            Upload a screenshot of a stock chart. Candle Coach reads the candles and explains them in simple English.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('analyze')}
              className="cc-pressable group inline-flex min-h-[48px] items-center gap-2.5 rounded-lg bg-[#22C55E] px-7 py-3.5 text-base font-semibold text-[#052E16] hover:bg-[#4ADE80] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80]"
            >
              <span>Upload Chart</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('learn')}
              className="cc-pressable inline-flex min-h-[48px] items-center gap-2 rounded-lg border border-[#1E293B] bg-[#111927] px-5 py-3 text-sm font-medium text-[#E2E8F0] hover:border-[#334155] hover:text-[#F8FAFC] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80]"
            >
              <BookOpen className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
              <span>Learn Candle Basics</span>
            </button>
          </div>

          <p className="mt-6 text-xs text-[#64748B]">
            Learning tool only · Practice on live charts below · Never guarantees market direction
          </p>
        </div>

        <div className="lg:col-span-6">
          <HeroChartIllustration />
        </div>
      </section>

      <section
        aria-labelledby="how-it-works-heading"
        className="border-t border-[#1E293B] pt-10"
      >
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
          <h2
            id="how-it-works-heading"
            className="font-display text-xl font-semibold tracking-tight text-[#F8FAFC]"
          >
            How it works
          </h2>
          <p className="text-sm text-[#94A3B8]">
            Three quick steps from screenshot to plain-English summary
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {STEPS.map((step, idx) => (
            <div
              key={step.number}
              style={{ '--cc-delay': `${idx * 55}ms` } as CSSProperties}
              className="cc-card-enter cc-surface-hover rounded-xl border border-[#1E293B] bg-[#111927] p-6"
            >
              <p className="font-mono text-xs font-semibold text-[#4ADE80] tabular-nums">
                {step.number}
              </p>
              <h3 className="mt-2.5 font-display text-base font-semibold text-[#F8FAFC]">
                {step.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="live-markets-heading"
        className="border-t border-[#1E293B] pt-10"
      >
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <h2
              id="live-markets-heading"
              className="font-display text-xl font-semibold tracking-tight text-[#F8FAFC]"
            >
              Live US, India &amp; crypto candlesticks
            </h2>
            <p className="mt-1 text-sm text-[#94A3B8]">
              Explore US stocks, Indian NSE stocks &amp; NIFTY 50, and crypto candles, set high/low price alerts, or send any chart straight to Candle Coach.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('alerts')}
            className="text-xs font-medium text-[#4ADE80] hover:text-[#86EFAC] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Manage all price alerts
          </button>
        </div>

        <LiveCandlestickWidget
          variant="full"
          selection={marketSelection}
          onSelectionChange={onMarketSelectionChange}
          onAnalyzeSnapshot={onAnalyzeLiveChart}
          alerts={alerts}
          onCreateAlert={onCreateAlert}
          onPriceObserved={onPriceObserved}
          customMarkets={customMarkets}
          onAddCustomMarket={onAddCustomMarket}
          onRemoveCustomMarket={onRemoveCustomMarket}
        />
      </section>
    </div>
  );
}
