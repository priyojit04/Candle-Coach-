import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  AlertCircle,
  CandlestickChart,
  ImagePlus,
  Loader2,
  Minus,
  RotateCcw,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type {
  CandleAnalysisResult,
  CreateAlertInput,
  MarketCandlesResponse,
  MarketSelection,
  MarketSymbol,
  MarketSymbolMeta,
  OverallView,
  PageId,
  PriceAlert,
} from '../types';
import { generateSampleChartFile, type SampleChartKind } from '../utils/sampleCharts';
import { renderLiveCandlesToFile } from '../utils/liveChartSnapshot';
import { formatTimeframeBadge } from '../utils/marketHours';
import { safeFetchJson } from '../utils/safeFetchJson';
import { ChargingBullGraphic } from './ChargingBullArt';
import { LiveCandlestickWidget } from './LiveCandlestickWidget';

interface AnalyzeViewProps {
  onNavigate: (page: PageId) => void;
  marketSelection: MarketSelection;
  onMarketSelectionChange: (next: MarketSelection) => void;
  queuedLiveChart: MarketCandlesResponse | null;
  onConsumeQueuedLiveChart: () => void;
  alerts: PriceAlert[];
  onCreateAlert: (input: CreateAlertInput) => void;
  onPriceObserved: (symbol: MarketSymbol, price: number) => void;
  customMarkets: MarketSymbolMeta[];
  onAddCustomMarket: (meta: MarketSymbolMeta) => void;
  onRemoveCustomMarket: (symbol: MarketSymbol) => void;
}

type InputTab = 'upload' | 'live';

const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function OverallReadout({ overall }: { overall: OverallView }) {
  if (overall === 'Bullish') {
    return (
      <div className="inline-flex items-center gap-2 rounded-md border border-[#166534] bg-[#14532D]/70 px-3.5 py-1.5 text-sm font-semibold text-[#86EFAC]">
        <TrendingUp className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Bullish</span>
      </div>
    );
  }
  if (overall === 'Bearish') {
    return (
      <div className="inline-flex items-center gap-2 rounded-md border border-[#991B1B] bg-[#7F1D1D]/70 px-3.5 py-1.5 text-sm font-semibold text-[#FCA5A5]">
        <TrendingDown className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Bearish</span>
      </div>
    );
  }
  return (
    <div className="inline-flex items-center gap-2 rounded-md border border-[#3F3F46] bg-[#27272A]/80 px-3.5 py-1.5 text-sm font-semibold text-[#E4E4E7]">
      <Minus className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>Neutral</span>
    </div>
  );
}

export function AnalyzeView({
  onNavigate,
  marketSelection,
  onMarketSelectionChange,
  queuedLiveChart,
  onConsumeQueuedLiveChart,
  alerts,
  onCreateAlert,
  onPriceObserved,
  customMarkets,
  onAddCustomMarket,
  onRemoveCustomMarket,
}: AnalyzeViewProps) {
  const [inputTab, setInputTab] = useState<InputTab>(queuedLiveChart ? 'live' : 'upload');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CandleAnalysisResult | null>(null);
  const [analyzedSourceLabel, setAnalyzedSourceLabel] = useState<string>('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const resultSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const submitChartFile = useCallback(async (targetFile: File, sourceLabel: string) => {
    setLoading(true);
    setError('');
    setResult(null);
    setAnalyzedSourceLabel(sourceLabel);

    try {
      const data = await safeFetchJson<CandleAnalysisResult>('/api/analyze', {
        createInit: () => {
          const form = new FormData();
          form.append('chart', targetFile);
          return {
            method: 'POST',
            body: form,
          };
        },
        fallbackError: 'Something went wrong while analyzing the chart. Please try again.',
      });

      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  const pickFile = useCallback(
    (picked: File | null | undefined) => {
      setError('');
      setResult(null);
      setAnalyzedSourceLabel('');
      if (!picked) return;

      if (!ALLOWED_TYPES.includes(picked.type)) {
        setError('Please choose a PNG, JPG or WEBP image.');
        return;
      }

      if (picked.size > MAX_SIZE_BYTES) {
        setError('Image is too big. Maximum size is 5 MB.');
        return;
      }

      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(picked);
      });
      setFile(picked);
    },
    []
  );

  const handleAnalyzeLivePayload = useCallback(
    async (payload: MarketCandlesResponse) => {
      try {
        const snapshotFile = await renderLiveCandlesToFile(payload);
        pickFile(snapshotFile);
        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
          requestAnimationFrame(() => {
            resultSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        }
        await submitChartFile(
          snapshotFile,
          `${payload.symbol} (${formatTimeframeBadge(payload.timeframe)} · ${payload.source})`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to capture live chart.');
      }
    },
    [pickFile, submitChartFile]
  );

  useEffect(() => {
    if (!queuedLiveChart) return;
    const payload = queuedLiveChart;
    onConsumeQueuedLiveChart();
    setInputTab('live');
    void handleAnalyzeLivePayload(payload);
  }, [queuedLiveChart, onConsumeQueuedLiveChart, handleAnalyzeLivePayload]);

  const handleLoadSample = async (kind: SampleChartKind) => {
    try {
      setError('');
      const sampleFile = await generateSampleChartFile(kind);
      pickFile(sampleFile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load sample chart.');
    }
  };

  const handleClear = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setFile(null);
    setPreviewUrl(null);
    setResult(null);
    setError('');
    setAnalyzedSourceLabel('');
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  const handleAnalyzeUpload = async () => {
    if (!file || loading) return;
    await submitChartFile(file, file.name);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1E293B] pb-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-3xl">
            Analyze your chart
          </h1>
          <p className="mt-1.5 text-sm text-[#94A3B8]">
            Upload a screenshot (PNG, JPG, WEBP up to 5 MB) or inspect a live crypto/stock chart and analyze it in one click.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('learn')}
          className="text-sm font-medium text-[#4ADE80] hover:text-[#86EFAC] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#4ADE80]"
        >
          Need a quick refresher? Open Candle Basics
        </button>
      </div>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <section aria-label="Chart source" className="space-y-5 lg:col-span-6">
          <div
            role="tablist"
            aria-label="Chart input source"
            className="cc-panel grid grid-cols-2 gap-1.5 rounded-xl p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={inputTab === 'upload'}
              onClick={() => setInputTab('upload')}
              className={`cc-pressable inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                inputTab === 'upload'
                  ? 'cc-btn-primary font-semibold'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              <span>Upload Screenshot</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={inputTab === 'live'}
              onClick={() => setInputTab('live')}
              className={`cc-pressable inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                inputTab === 'live'
                  ? 'cc-btn-primary font-semibold'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              <CandlestickChart className="h-4 w-4" aria-hidden="true" />
              <span>Live Market Widget</span>
            </button>
          </div>

          {inputTab === 'upload' ? (
            <div className="space-y-5">
              <div
                role="button"
                tabIndex={0}
                aria-label="Upload chart image. Drag and drop or press Enter to choose a file."
                onClick={() => inputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    inputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  pickFile(e.dataTransfer.files?.[0]);
                }}
                className={`group relative flex min-h-[260px] flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed p-5 text-center transition-all duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80] ${
                  isDragging
                    ? 'scale-[1.01] border-[#4ADE80] bg-[#142236] shadow-[0_0_0_4px_rgba(34,197,94,0.12)]'
                    : 'border-[#2B3A54] bg-[#101827] hover:border-[#4ADE80]/80 hover:bg-[#121C2E]'
                }`}
              >
                {previewUrl ? (
                  <div className="relative w-full space-y-3">
                    <div className="relative overflow-hidden rounded-xl border border-[#1E293B] bg-[#090F1A]">
                      <img
                        src={previewUrl}
                        alt="Uploaded trading chart preview"
                        className="mx-auto max-h-[320px] w-full object-contain"
                      />
                      {loading && (
                        <div
                          aria-hidden="true"
                          className="cc-scanline pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-transparent via-[#4ADE80]/20 to-transparent"
                        />
                      )}
                    </div>
                    {file && (
                      <p className="font-mono text-xs text-[#94A3B8] tabular-nums">
                        {file.name} · {formatFileSize(file.size)} · Click to replace
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="max-w-xs space-y-3">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#1E293B] bg-[#090F1A] text-[#4ADE80] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:border-[#22C55E]/50">
                      <ImagePlus className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#F8FAFC]">
                        Drag and drop a chart image here
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                        Or click to choose a file from your device. PNG, JPG, or WEBP up to 5 MB.
                      </p>
                    </div>
                  </div>
                )}

                <input
                  ref={inputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => pickFile(e.target.files?.[0])}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={!file || loading}
                  onClick={handleAnalyzeUpload}
                  className="cc-btn-primary inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80]"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Reading candles...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      <span>Analyze Chart</span>
                    </>
                  )}
                </button>

                {file && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleClear}
                    className="cc-pressable cc-panel inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-medium text-[#CBD5E1] hover:border-[#334663] hover:text-[#F8FAFC] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80]"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              <div className="cc-panel rounded-2xl p-4">
                <p className="text-xs font-medium text-[#94A3B8]">
                  Do not have a chart screenshot handy? Try a demo image:
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleLoadSample('bullish-bounce')}
                    className="cc-pressable min-h-[40px] rounded-lg border border-[#1E293B] bg-[#090F1A] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#4ADE80] hover:text-[#F8FAFC] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    Load Bullish Bounce Sample
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleLoadSample('bearish-reversal')}
                    className="cc-pressable min-h-[40px] rounded-lg border border-[#1E293B] bg-[#090F1A] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#4ADE80] hover:text-[#F8FAFC] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    Load Bearish Reversal Sample
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <LiveCandlestickWidget
              variant="compact"
              selection={marketSelection}
              onSelectionChange={onMarketSelectionChange}
              onAnalyzeSnapshot={handleAnalyzeLivePayload}
              analyzing={loading}
              alerts={alerts}
              onCreateAlert={onCreateAlert}
              onPriceObserved={onPriceObserved}
              customMarkets={customMarkets}
              onAddCustomMarket={onAddCustomMarket}
              onRemoveCustomMarket={onRemoveCustomMarket}
            />
          )}

          {error && (
            <div
              role="alert"
              className="cc-card-enter flex items-start gap-2.5 rounded-xl border border-[#7F1D1D] bg-[#450A0A]/50 p-3.5 text-sm text-[#FCA5A5]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </section>

        <section ref={resultSectionRef} aria-label="Analysis result" className="lg:col-span-6">
          {!loading && !result && (
            <div className="cc-panel rounded-2xl p-6 sm:p-8">
              <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
                What your analysis card will show
              </h2>
              <p className="mt-1.5 text-sm text-[#94A3B8]">
                Upload a chart screenshot or capture a live crypto/stock chart on the left to break down the visible candles into five plain-English sections:
              </p>

              <div className="mt-6 divide-y divide-[#1E293B] border-y border-[#1E293B]">
                {[
                  ['Overall view & confidence', 'Whether the visible candles lean Bullish, Bearish, or Neutral, plus Low, Medium, or High clarity.'],
                  ['Patterns found', 'Named patterns, where they sit on the chart, and a 1–2 line plain-English explanation.'],
                  ['Trend read', 'What the recent candles together suggest (uptrend, downtrend, or sideways).'],
                  ['Support and resistance', 'Rough price zones where buyers or sellers recently stepped in.'],
                  ['Beginner summary', 'Three or four short sentences wrapping up what you are looking at.'],
                ].map(([label, desc]) => (
                  <div key={label} className="py-3.5">
                    <p className="text-sm font-medium text-[#E2E8F0]">{label}</p>
                    <p className="mt-0.5 text-sm text-[#94A3B8]">{desc}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {loading && (
            <div
              aria-live="polite"
              className="cc-card-enter cc-panel rounded-2xl p-6 sm:p-8"
            >
              <div className="flex items-center justify-between gap-4 border-b border-[#1E293B] pb-5">
                <div className="flex items-center gap-3">
                  <Loader2 className="h-5 w-5 animate-spin text-[#4ADE80]" aria-hidden="true" />
                  <span className="font-display text-base font-semibold text-[#F8FAFC]">
                    Reading candles...
                  </span>
                </div>
                <span className="font-mono text-xs text-[#94A3B8]">
                  {analyzedSourceLabel || 'Inspecting chart'}
                </span>
              </div>

              <div className="mt-6 space-y-5">
                <div className="cc-skeleton h-16 rounded-xl" />
                <div className="cc-skeleton h-24 rounded-xl" />
                <div className="cc-skeleton h-14 rounded-xl" />
                <div className="cc-skeleton h-20 rounded-xl" />
              </div>
            </div>
          )}

          {!loading && result && !result.readable && (
            <div className="cc-card-enter cc-panel rounded-2xl border-[#78350F] p-6 sm:p-8">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#FBBF24]" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
                    Could not read this chart clearly
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#CBD5E1]">
                    {result.message || 'This image does not look like a readable candlestick chart. Please upload a clearer chart screenshot.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setInputTab('upload');
                      setTimeout(() => inputRef.current?.click(), 0);
                    }}
                    className="cc-pressable mt-5 inline-flex min-h-[40px] items-center rounded-xl border border-[#334155] bg-[#090F1A] px-4 py-2 text-sm font-medium text-[#F8FAFC] hover:border-[#4ADE80] cursor-pointer"
                  >
                    Choose Another Screenshot
                  </button>
                </div>
              </div>
            </div>
          )}

          {!loading && result && result.readable && (
            <article className="cc-card-enter cc-panel rounded-2xl p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E293B] pb-5">
                <div className="flex flex-wrap items-center gap-3">
                  {(result.overall === 'Bullish' || result.overall === 'Bearish') && (
                    <ChargingBullGraphic
                      mood={result.overall === 'Bullish' ? 'bull' : 'bear'}
                      compact
                      className="h-8 w-14 shrink-0"
                    />
                  )}
                  <OverallReadout overall={result.overall} />
                  <span className="text-sm text-[#94A3B8]">
                    Confidence:{' '}
                    <strong className="font-semibold text-[#F8FAFC] tabular-nums">
                      {result.confidence}
                    </strong>
                  </span>
                </div>
                <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                  {analyzedSourceLabel ? `${analyzedSourceLabel} · ` : ''}
                  {result.patterns.length} {result.patterns.length === 1 ? 'pattern' : 'patterns'}
                </span>
              </div>

              <div className="mt-6 space-y-6">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#4ADE80]">
                    Patterns found
                  </h2>
                  {result.patterns.length === 0 ? (
                    <p className="mt-2 text-sm text-[#94A3B8]">
                      No classic named candlestick patterns stood out cleanly, so focus on the trend and summary below.
                    </p>
                  ) : (
                    <div className="mt-3 divide-y divide-[#1E293B] border-y border-[#1E293B]">
                      {result.patterns.map((pattern, idx) => (
                        <div
                          key={`${pattern.name}-${idx}`}
                          style={{ '--cc-delay': `${idx * 50}ms` } as CSSProperties}
                          className="cc-card-enter py-3.5"
                        >
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="text-sm font-semibold text-[#F8FAFC]">
                              {pattern.name}
                            </span>
                            <span aria-hidden="true" className="text-[#475569]">
                              ·
                            </span>
                            <span className="text-xs text-[#94A3B8]">
                              {pattern.where}
                            </span>
                          </div>
                          <p className="mt-1.5 text-sm leading-relaxed text-[#CBD5E1]">
                            {pattern.explanation}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#4ADE80]">
                      Trend
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#CBD5E1]">
                      {result.trend}
                    </p>
                  </div>

                  <div>
                    <h3 className="font-display text-base font-semibold text-[#4ADE80]">
                      Support and resistance
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#CBD5E1]">
                      {result.support_resistance}
                    </p>
                  </div>
                </div>

                <div className="cc-panel-inset rounded-xl p-4">
                  <h3 className="font-display text-base font-semibold text-[#4ADE80]">
                    Beginner summary
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#E2E8F0]">
                    {result.summary}
                  </p>
                </div>
              </div>

              <p className="mt-6 border-t border-[#1E293B] pt-4 text-xs text-[#94A3B8]">
                This is a candlestick analysis for learning. It is not financial advice and not a guarantee.
              </p>
            </article>
          )}
        </section>
      </div>
    </div>
  );
}
