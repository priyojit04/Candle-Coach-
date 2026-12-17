import type { CSSProperties } from 'react';
import { ArrowRight, BookOpen, ScanSearch, Sparkles, UploadCloud } from 'lucide-react';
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
    icon: UploadCloud,
    title: 'Upload your chart screenshot',
    description: 'Drop any PNG, JPG, or WEBP screenshot from your trading app or browser.',
  },
  {
    number: '02',
    icon: ScanSearch,
    title: 'AI reads the candles',
    description: 'Vision analysis inspects candle bodies, wicks, recent direction, and price zones.',
  },
  {
    number: '03',
    icon: Sparkles,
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
    <div className="space-y-16">
      <section className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="cc-card-enter flex flex-col justify-center lg:col-span-6">
          <p className="text-sm font-medium text-[#4ADE80]">
            Beginner candlestick guide · Plain English
          </p>

          <h1 className="mt-4 font-display text-[clamp(2.25rem,4.1vw,3.55rem)] font-bold leading-[1.08] tracking-tight text-[#F8FAFC]">
            Understand any chart,{' '}
            <span className="bg-gradient-to-r from-[#86EFAC] via-[#4ADE80] to-[#38BDF8] bg-clip-text text-transparent">
              even if you are new
            </span>
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-[#94A3B8]">
            Upload a screenshot of a stock or crypto chart. Candle Coach reads the candles and explains them in clear, everyday English.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('analyze')}
              className="cc-btn-primary group inline-flex min-h-[48px] items-center gap-2.5 rounded-xl px-7 py-3.5 text-base font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80]"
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
              className="cc-pressable cc-panel inline-flex min-h-[48px] items-center gap-2 rounded-xl px-5 py-3 text-sm font-medium text-[#E2E8F0] hover:border-[#334663] hover:text-[#F8FAFC] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80]"
            >
              <BookOpen className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
              <span>Learn Candle Basics</span>
            </button>
          </div>

          <p className="mt-7 text-xs text-[#64748B]">
            US &amp; India NSE stocks · Crypto charts · High/Low price alerts · Learning tool only
          </p>
        </div>

        <div className="lg:col-span-6">
          <HeroChartIllustration />
        </div>
      </section>

      <section
        aria-labelledby="how-it-works-heading"
        className="border-t border-[#1E293B] pt-12"
      >
        <div className="mb-7 flex flex-wrap items-baseline justify-between gap-4">
          <h2
            id="how-it-works-heading"
            className="font-display text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl"
          >
            How it works
          </h2>
          <p className="text-sm text-[#94A3B8]">
            Three quick steps from screenshot to plain-English summary
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {STEPS.map((step, idx) => {
            const StepIcon = step.icon;
            return (
              <div
                key={step.number}
                style={{ '--cc-delay': `${idx * 65}ms` } as CSSProperties}
                className="group cc-card-enter cc-panel cc-surface-hover rounded-2xl p-6"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#1E293B] bg-[#090F1A] text-[#4ADE80] transition-colors duration-200 group-hover:border-[#22C55E]/40">
                    <StepIcon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#64748B] tabular-nums transition-colors duration-200 group-hover:text-[#4ADE80]">
                    {step.number}
                  </span>
                </div>
                <h3 className="mt-4 font-display text-base font-semibold text-[#F8FAFC]">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
                  {step.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section
        aria-labelledby="live-markets-heading"
        className="border-t border-[#1E293B] pt-12"
      >
        <div className="mb-7 flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <h2
              id="live-markets-heading"
              className="font-display text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl"
            >
              Live US, India &amp; crypto candlesticks
            </h2>
            <p className="mt-1.5 text-sm text-[#94A3B8]">
              Explore any US stock, Indian NSE/BSE stock, or crypto pair, set high/low price alerts, or send any chart straight to Candle Coach.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('alerts')}
            className="cc-pressable inline-flex items-center gap-1 text-xs font-medium text-[#4ADE80] hover:text-[#86EFAC] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Manage all price alerts</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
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
