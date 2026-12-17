import { useState, type CSSProperties } from 'react';
import { ArrowRight, BookOpen, ScanSearch, Sparkles, TrendingDown, TrendingUp, UploadCloud } from 'lucide-react';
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
import { ChargingBullGraphic } from './ChargingBullArt';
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
  const [momentumView, setMomentumView] = useState<'bull' | 'bear'>('bull');
  const isBull = momentumView === 'bull';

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
        aria-labelledby="bull-bear-momentum-heading"
        className="cc-card-enter cc-panel rounded-2xl p-6 sm:p-8"
      >
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-medium text-[#94A3B8]">
                Market momentum · Visual guide
              </p>

              <div
                role="tablist"
                aria-label="Preview market momentum"
                className="inline-flex items-center gap-1 rounded-xl border border-[#1E293B] bg-[#090F1A] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isBull}
                  onClick={() => setMomentumView('bull')}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    isBull
                      ? 'bg-[#14532D]/80 text-[#86EFAC]'
                      : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Bull Run</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isBull}
                  onClick={() => setMomentumView('bear')}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    !isBull
                      ? 'bg-[#7F1D1D]/80 text-[#FCA5A5]'
                      : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Bear Drop</span>
                </button>
              </div>
            </div>

            <h2
              id="bull-bear-momentum-heading"
              className="mt-4 font-display text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl"
            >
              {isBull
                ? 'Bullish momentum: buyers charge prices higher'
                : 'Bearish momentum: sellers push prices lower'}
            </h2>

            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#94A3B8]">
              {isBull
                ? 'Just like a charging bull lifting its horns upward, a Bull Market happens when confident buyers stack higher green candles and push through resistance.'
                : 'Like a bear swiping downward, a Bear Market forms when heavy selling prints lower red candles and buyers step back to wait for support.'}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-6 border-t border-[#1E293B] pt-4 text-xs text-[#CBD5E1]">
              <div>
                <span className="text-[#64748B]">Candle color: </span>
                <span className={isBull ? 'font-semibold text-[#4ADE80]' : 'font-semibold text-[#FCA5A5]'}>
                  {isBull ? 'Green ascending bodies' : 'Red descending bodies'}
                </span>
              </div>
              <div>
                <span className="text-[#64748B]">Key signal: </span>
                <span className="font-medium text-[#F8FAFC]">
                  {isBull ? 'Higher highs & strong close' : 'Lower lows & upper rejection wicks'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-center lg:col-span-5">
            <div className="flex w-full max-w-[340px] flex-col items-center justify-center rounded-xl border border-[#1A2438] bg-[#090F1A] px-5 py-5">
              <ChargingBullGraphic
                mood={momentumView}
                className="h-36 w-full max-w-[260px] transition-opacity duration-200"
              />
              <p className="mt-2 font-mono text-[11px] text-[#94A3B8]">
                {isBull
                  ? 'Bullish breakout · Buyers in control'
                  : 'Bearish pressure · Sellers leading'}
              </p>
            </div>
          </div>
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
