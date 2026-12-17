import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import * as d3 from 'd3';
import {
  Bar,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertCircle,
  BellPlus,
  Camera,
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  formatShortLabel,
  getMarketMeta,
  inferCurrencyFromSymbol,
  inferRegionFromSymbol,
  TRACKED_MARKETS,
} from '../data/markets';
import type {
  CreateAlertInput,
  MarketCandlesResponse,
  MarketCurrency,
  MarketRegion,
  MarketSelection,
  MarketSymbol,
  MarketSymbolMeta,
  MarketTimeframe,
  OhlcCandle,
  PriceAlert,
} from '../types';
import {
  detectBeginnerCandleNote,
  formatMarketPrice,
  formatVolumeCompact,
} from '../utils/liveChartSnapshot';
import { roundPriceForAsset } from '../utils/priceAlerts';

const DIRECT_TICKER_RE = /^(\^[A-Z0-9._-]{1,12}|[A-Z0-9]{1,15}([.-][A-Z0-9]{1,6})?)$/;

interface LiveCandlestickWidgetProps {
  variant: 'full' | 'compact';
  selection: MarketSelection;
  onSelectionChange: (next: MarketSelection) => void;
  onAnalyzeSnapshot?: (payload: MarketCandlesResponse) => void;
  analyzing?: boolean;
  alerts?: PriceAlert[];
  onCreateAlert?: (input: CreateAlertInput) => void;
  onPriceObserved?: (symbol: MarketSymbol, price: number) => void;
  customMarkets?: MarketSymbolMeta[];
  onAddCustomMarket?: (meta: MarketSymbolMeta) => void;
  onRemoveCustomMarket?: (symbol: MarketSymbol) => void;
}

const TIMEFRAMES: { id: MarketTimeframe; label: string }[] = [
  { id: '15m', label: '15m' },
  { id: '1h', label: '1H' },
  { id: '1d', label: '1D' },
];

const REGIONS: { id: MarketRegion; label: string }[] = [
  { id: 'US', label: 'US Market' },
  { id: 'India', label: 'India (NSE)' },
  { id: 'Crypto', label: 'Crypto' },
];

interface VolumePoint {
  label: string;
  close: number;
  volume: number;
  isBull: boolean;
  currency: MarketCurrency;
}

function RechartsVolumeTooltip(props: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: VolumePoint }>;
}) {
  if (!props.active || !props.payload || props.payload.length === 0) return null;
  const point = props.payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-lg border border-[#334155] bg-[#0B111B] px-3 py-2 text-xs shadow-lg">
      <p className="font-mono text-[#94A3B8]">{point.label}</p>
      <p className="mt-1 font-mono font-semibold text-[#F8FAFC] tabular-nums">
        Close: {formatMarketPrice(point.close, point.currency)}
      </p>
      <p className="font-mono text-[#CBD5E1] tabular-nums">
        Volume: {formatVolumeCompact(point.volume)}
      </p>
    </div>
  );
}

export function LiveCandlestickWidget({
  variant,
  selection,
  onSelectionChange,
  onAnalyzeSnapshot,
  analyzing = false,
  alerts = [],
  onCreateAlert,
  onPriceObserved,
  customMarkets = [],
  onAddCustomMarket,
  onRemoveCustomMarket,
}: LiveCandlestickWidgetProps) {
  const symbolMeta = useMemo(
    () => getMarketMeta(selection.symbol, customMarkets),
    [selection.symbol, customMarkets]
  );
  const [regionFilter, setRegionFilter] = useState<MarketRegion>(symbolMeta.marketRegion);

  useEffect(() => {
    setRegionFilter(symbolMeta.marketRegion);
  }, [symbolMeta.marketRegion]);

  const allMarkets = useMemo(
    () => [...TRACKED_MARKETS, ...customMarkets],
    [customMarkets]
  );

  const visibleSymbols = useMemo(
    () => allMarkets.filter((m) => m.marketRegion === regionFilter),
    [allMarkets, regionFilter]
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MarketSymbolMeta[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const [data, setData] = useState<MarketCandlesResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const [showAlertForm, setShowAlertForm] = useState(false);
  const [highInput, setHighInput] = useState('');
  const [lowInput, setLowInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [alertError, setAlertError] = useState('');
  const [alertSavedNotice, setAlertSavedNotice] = useState(false);

  const svgContainerRef = useRef<HTMLDivElement | null>(null);
  const [chartWidth, setChartWidth] = useState<number>(variant === 'full' ? 880 : 480);

  useEffect(() => {
    const handleDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, []);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/market-search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          setSearchResults([]);
          return;
        }
        const json = (await res.json()) as { results?: MarketSymbolMeta[] };
        setSearchResults(Array.isArray(json.results) ? json.results : []);
      } catch {
        if (!controller.signal.aborted) {
          setSearchResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const fetchCandles = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const params = new URLSearchParams({
          symbol: selection.symbol,
          timeframe: selection.timeframe,
        });
        if (forceRefresh) {
          params.set('refresh', '1');
        }
        const response = await fetch(`/api/market-candles?${params.toString()}`);
        const json = (await response.json()) as MarketCandlesResponse & { error?: string };
        if (!response.ok) {
          throw new Error(json.error || 'Could not load live candles.');
        }
        setData(json);
        setHoveredIdx(null);

        if (onAddCustomMarket) {
          const isPreset = TRACKED_MARKETS.some(
            (m) => m.symbol.toUpperCase() === json.symbol.toUpperCase()
          );
          if (!isPreset) {
            onAddCustomMarket({
              symbol: json.symbol,
              shortLabel: formatShortLabel(json.symbol),
              name: json.name,
              assetType: json.assetType,
              marketRegion: json.marketRegion,
              currency: json.currency,
              exchangeLabel:
                json.exchangeLabel ||
                (json.marketRegion === 'India'
                  ? 'NSE India'
                  : json.marketRegion === 'Crypto'
                    ? 'Crypto'
                    : 'US Market'),
              isCustom: true,
            });
          }
        }

        if (onPriceObserved && Number.isFinite(json.lastPrice) && json.lastPrice > 0) {
          onPriceObserved(json.symbol, json.lastPrice);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reach market data.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selection.symbol, selection.timeframe, onAddCustomMarket, onPriceObserved]
  );

  useEffect(() => {
    void fetchCandles(false);
  }, [fetchCandles]);

  useEffect(() => {
    setAlertError('');
    setAlertSavedNotice(false);
    setHighInput('');
    setLowInput('');
    setNoteInput('');
  }, [selection.symbol]);

  useEffect(() => {
    const el = svgContainerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.max(300, Math.floor(el.clientWidth));
      setChartWidth(next);
    };

    updateWidth();
    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const activeCurrency: MarketCurrency = data?.currency ?? symbolMeta.currency;

  const symbolAlerts = useMemo(
    () => alerts.filter((a) => a.symbol === selection.symbol && a.enabled),
    [alerts, selection.symbol]
  );

  const candles = data?.candles ?? [];
  const chartHeight = variant === 'full' ? 300 : 230;
  const margin = useMemo(
    () => ({
      top: 14,
      right: variant === 'full' ? 96 : 84,
      bottom: 26,
      left: 12,
    }),
    [variant]
  );

  const d3Geometry = useMemo(() => {
    if (candles.length === 0) return null;

    const innerW = Math.max(120, chartWidth - margin.left - margin.right);
    const innerH = Math.max(100, chartHeight - margin.top - margin.bottom);

    let minLow = d3.min(candles, (d) => d.low) ?? 0;
    let maxHigh = d3.max(candles, (d) => d.high) ?? 1;
    const baseSpan = Math.max(0.0001, maxHigh - minLow);

    for (const a of symbolAlerts) {
      if (a.highPrice !== null && a.highPrice <= maxHigh + baseSpan * 0.45) {
        maxHigh = Math.max(maxHigh, a.highPrice);
      }
      if (a.lowPrice !== null && a.lowPrice >= minLow - baseSpan * 0.45) {
        minLow = Math.min(minLow, a.lowPrice);
      }
    }

    const span = Math.max(0.0001, maxHigh - minLow);
    const domainMin = minLow - span * 0.08;
    const domainMax = maxHigh + span * 0.08;

    const xScale = d3
      .scaleBand<number>()
      .domain(candles.map((_, i) => i))
      .range([0, innerW])
      .padding(0.32);

    const yScale = d3
      .scaleLinear()
      .domain([domainMin, domainMax])
      .range([innerH, 0]);

    const yTicks = yScale.ticks(variant === 'full' ? 5 : 4);
    const xLabelEvery = Math.max(1, Math.ceil(candles.length / (variant === 'full' ? 7 : 5)));

    return {
      innerW,
      innerH,
      domainMin,
      domainMax,
      xScale,
      yScale,
      yTicks,
      xLabelEvery,
      bandwidth: xScale.bandwidth(),
    };
  }, [candles, chartWidth, chartHeight, margin, variant, symbolAlerts]);

  const activeCandle: OhlcCandle | null =
    candles.length === 0
      ? null
      : hoveredIdx !== null && candles[hoveredIdx]
        ? candles[hoveredIdx]
        : candles[candles.length - 1];

  const volumeSeries: VolumePoint[] = useMemo(
    () =>
      candles.map((c) => ({
        label: c.label,
        close: c.close,
        volume: c.volume,
        isBull: c.close >= c.open,
        currency: activeCurrency,
      })),
    [candles, activeCurrency]
  );

  const beginnerNote = useMemo(() => detectBeginnerCandleNote(candles), [candles]);

  const handlePointerMove = (clientX: number) => {
    if (!svgContainerRef.current || !d3Geometry || candles.length === 0) return;
    const rect = svgContainerRef.current.getBoundingClientRect();
    const localX = clientX - rect.left - margin.left;
    if (localX < 0 || localX > d3Geometry.innerW) {
      setHoveredIdx(null);
      return;
    }
    const step = d3Geometry.innerW / candles.length;
    const idx = Math.max(0, Math.min(candles.length - 1, Math.floor(localX / step)));
    setHoveredIdx(idx);
  };

  const handleSwitchRegion = (region: MarketRegion) => {
    setRegionFilter(region);
    if (symbolMeta.marketRegion !== region) {
      const firstInRegion = allMarkets.find((m) => m.marketRegion === region);
      if (firstInRegion) {
        onSelectionChange({ symbol: firstInRegion.symbol, timeframe: selection.timeframe });
      }
    }
  };

  const handleSelectSearchResult = (item: MarketSymbolMeta) => {
    if (onAddCustomMarket) {
      onAddCustomMarket(item);
    }
    setRegionFilter(item.marketRegion);
    onSelectionChange({ symbol: item.symbol, timeframe: selection.timeframe });
    setSearchQuery('');
    setSearchResults([]);
    setSearchOpen(false);
  };

  const handleLoadTypedTicker = () => {
    const upper = searchQuery.trim().toUpperCase();
    if (!DIRECT_TICKER_RE.test(upper)) return;
    const region = inferRegionFromSymbol(upper);
    const currency = inferCurrencyFromSymbol(upper);
    handleSelectSearchResult({
      symbol: upper,
      shortLabel: formatShortLabel(upper),
      name: upper,
      assetType: region === 'Crypto' ? 'Crypto' : 'Stock',
      marketRegion: region,
      currency,
      exchangeLabel:
        region === 'India' ? 'NSE / BSE' : region === 'Crypto' ? 'Crypto' : 'US Market',
      isCustom: true,
    });
  };

  const typedUpper = searchQuery.trim().toUpperCase();
  const canLoadTypedDirectly =
    DIRECT_TICKER_RE.test(typedUpper) &&
    !searchResults.some((r) => r.symbol.toUpperCase() === typedUpper);

  const handleOpenAlertForm = () => {
    setAlertError('');
    setAlertSavedNotice(false);
    if (!showAlertForm && data?.lastPrice) {
      if (!highInput) {
        setHighInput(String(roundPriceForAsset(data.lastPrice * 1.02)));
      }
      if (!lowInput) {
        setLowInput(String(roundPriceForAsset(data.lastPrice * 0.98)));
      }
    }
    setShowAlertForm((prev) => !prev);
  };

  const handleSaveInlineAlert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateAlert) return;
    setAlertError('');

    const parsedHigh = highInput.trim() === '' ? null : Number(highInput);
    const parsedLow = lowInput.trim() === '' ? null : Number(lowInput);

    if (parsedHigh === null && parsedLow === null) {
      setAlertError('Enter at least a High or Low target price.');
      return;
    }
    if (parsedHigh !== null && (!Number.isFinite(parsedHigh) || parsedHigh <= 0)) {
      setAlertError('High target must be a valid positive number.');
      return;
    }
    if (parsedLow !== null && (!Number.isFinite(parsedLow) || parsedLow <= 0)) {
      setAlertError('Low target must be a valid positive number.');
      return;
    }
    if (parsedHigh !== null && parsedLow !== null && parsedHigh <= parsedLow) {
      setAlertError('High target must be higher than Low target.');
      return;
    }

    onCreateAlert({
      symbol: selection.symbol,
      highPrice: parsedHigh,
      lowPrice: parsedLow,
      note: noteInput.trim(),
    });

    setAlertSavedNotice(true);
    setNoteInput('');
    setTimeout(() => {
      setShowAlertForm(false);
      setAlertSavedNotice(false);
    }, 1100);
  };

  const isPositiveChange = (data?.changePercent ?? 0) >= 0;
  const formattedUpdated = data?.updatedAt
    ? new Date(data.updatedAt).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
    : '';

  return (
    <div className="rounded-xl border border-[#1E293B] bg-[#111927] p-5 sm:p-6">
      {/* Row 1: Market Region Switcher + Timeframe + Alert + Refresh */}
      <div className="flex flex-col gap-3 border-b border-[#1E293B] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="group"
          aria-label="Select market region"
          className="flex flex-wrap items-center gap-1 rounded-lg border border-[#1E293B] bg-[#0B111B] p-1"
        >
          {REGIONS.map((r) => {
            const active = regionFilter === r.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => handleSwitchRegion(r.id)}
                className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#22C55E] font-semibold text-[#052E16]'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {r.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Select chart timeframe"
            className="flex items-center gap-1 rounded-lg border border-[#1E293B] bg-[#0B111B] p-1"
          >
            {TIMEFRAMES.map((tf) => {
              const active = selection.timeframe === tf.id;
              return (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() =>
                    onSelectionChange({ symbol: selection.symbol, timeframe: tf.id })
                  }
                  className={`min-h-[34px] rounded-md px-2.5 py-1 font-mono text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#1E293B] text-[#F8FAFC]'
                      : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  {tf.label}
                </button>
              );
            })}
          </div>

          {onCreateAlert && (
            <button
              type="button"
              onClick={handleOpenAlertForm}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showAlertForm
                  ? 'border-[#F59E0B] bg-[#78350F]/40 text-[#FCD34D]'
                  : 'border-[#1E293B] bg-[#0B111B] text-[#CBD5E1] hover:border-[#334155] hover:text-[#F8FAFC]'
              }`}
            >
              <BellPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {symbolAlerts.length > 0
                  ? `Set Alert · ${symbolAlerts.length} active`
                  : 'Set Alert'}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={loading || refreshing}
            onClick={() => void fetchCandles(true)}
            aria-label="Refresh live candlestick data"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#1E293B] bg-[#0B111B] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-[#F8FAFC] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-[#4ADE80]' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Row 2: Symbols within Selected Region + Any Stock Search */}
      <div className="mt-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="group"
          aria-label="Select symbol"
          className="flex flex-wrap items-center gap-1.5"
        >
          {visibleSymbols.map((opt) => {
            const active = selection.symbol === opt.symbol;
            return (
              <div key={opt.symbol} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() =>
                    onSelectionChange({ symbol: opt.symbol, timeframe: selection.timeframe })
                  }
                  className={`min-h-[36px] border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80] ${
                    opt.isCustom && onRemoveCustomMarket ? 'rounded-l-md border-r-0' : 'rounded-md'
                  } ${
                    active
                      ? 'border-[#4ADE80] bg-[#14532D]/60 font-semibold text-[#86EFAC]'
                      : 'border-[#1E293B] bg-[#0B111B] text-[#CBD5E1] hover:border-[#334155] hover:text-[#F8FAFC]'
                  }`}
                >
                  {opt.shortLabel}
                </button>
                {opt.isCustom && onRemoveCustomMarket && (
                  <button
                    type="button"
                    aria-label={`Remove custom symbol ${opt.shortLabel}`}
                    onClick={() => onRemoveCustomMarket(opt.symbol)}
                    className={`inline-flex min-h-[36px] items-center justify-center rounded-r-md border px-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#4ADE80] bg-[#14532D]/60 text-[#86EFAC] hover:text-[#F8FAFC]'
                        : 'border-[#1E293B] bg-[#0B111B] text-[#64748B] hover:border-[#334155] hover:text-[#FCA5A5]'
                    }`}
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Search any stock (US, India .NS/.BO, Crypto) */}
        <div ref={searchBoxRef} className="relative w-full lg:w-[290px] shrink-0">
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (searchResults.length > 0) {
                    handleSelectSearchResult(searchResults[0]);
                  } else if (canLoadTypedDirectly) {
                    handleLoadTypedTicker();
                  }
                } else if (e.key === 'Escape') {
                  setSearchOpen(false);
                }
              }}
              placeholder="Add any stock (TSLA, TATAMOTORS.NS...)"
              aria-label="Search any US, India NSE/BSE, or crypto ticker"
              className="min-h-[36px] w-full rounded-md border border-[#1E293B] bg-[#0B111B] pl-8 pr-8 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#4ADE80] focus:outline-none"
            />
            {searching ? (
              <Loader2
                className="absolute right-2.5 h-3.5 w-3.5 animate-spin text-[#4ADE80]"
                aria-hidden="true"
              />
            ) : (
              searchQuery && (
                <button
                  type="button"
                  aria-label="Clear ticker search"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                  }}
                  className="absolute right-2.5 text-[#64748B] hover:text-[#F8FAFC] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )
            )}
          </div>

          {searchOpen && searchQuery.trim().length > 0 && (
            <div
              role="listbox"
              aria-label="Matching stock and crypto tickers"
              className="cc-dropdown-in absolute right-0 z-30 mt-1.5 max-h-64 w-full overflow-y-auto rounded-lg border border-[#2D3B55] bg-[#0B111B] shadow-xl"
            >
              {searchResults.map((item) => (
                <button
                  key={item.symbol}
                  type="button"
                  role="option"
                  onClick={() => handleSelectSearchResult(item)}
                  className="flex w-full items-center justify-between gap-2 border-b border-[#1E293B] px-3 py-2 text-left transition-colors last:border-b-0 hover:bg-[#162235] cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-semibold text-[#F8FAFC] truncate">
                      {item.symbol}
                    </p>
                    <p className="text-[11px] text-[#94A3B8] truncate">{item.name}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-[#4ADE80]">
                    {item.exchangeLabel} · {item.currency}
                  </span>
                </button>
              ))}

              {canLoadTypedDirectly && (
                <button
                  type="button"
                  onClick={handleLoadTypedTicker}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-[#162235] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#86EFAC]">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Load ticker {typedUpper}</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">
                    {inferCurrencyFromSymbol(typedUpper)}
                  </span>
                </button>
              )}

              {!searching && searchResults.length === 0 && !canLoadTypedDirectly && (
                <p className="px-3 py-2.5 text-xs text-[#94A3B8]">
                  No matching stocks found. Try a ticker like AAPL or SBIN.NS.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Inline Price Alert Trigger Form */}
      {showAlertForm && onCreateAlert && (
        <form
          onSubmit={handleSaveInlineAlert}
          className="cc-card-enter mt-4 rounded-lg border border-[#2D3B55] bg-[#0B111B] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-2.5">
            <p className="text-xs font-semibold text-[#F8FAFC]">
              Set High / Low Price Alert for {symbolMeta.shortLabel} ({activeCurrency})
            </p>
            <button
              type="button"
              onClick={() => setShowAlertForm(false)}
              aria-label="Close alert form"
              className="inline-flex h-7 w-7 items-center justify-center rounded text-[#94A3B8] hover:text-[#F8FAFC] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-medium text-[#94A3B8]">
                High Target ({activeCurrency})
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={highInput}
                onChange={(e) => setHighInput(e.target.value)}
                placeholder={activeCurrency === 'INR' ? 'e.g. 2950' : 'e.g. 240'}
                className="mt-1 min-h-[38px] w-full rounded-md border border-[#1E293B] bg-[#111927] px-3 font-mono text-xs text-[#F8FAFC] tabular-nums focus:border-[#4ADE80] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#94A3B8]">
                Low Target ({activeCurrency})
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={lowInput}
                onChange={(e) => setLowInput(e.target.value)}
                placeholder={activeCurrency === 'INR' ? 'e.g. 2700' : 'e.g. 210'}
                className="mt-1 min-h-[38px] w-full rounded-md border border-[#1E293B] bg-[#111927] px-3 font-mono text-xs text-[#F8FAFC] tabular-nums focus:border-[#4ADE80] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#94A3B8]">
                Note (optional)
              </label>
              <input
                type="text"
                maxLength={60}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Resistance check"
                className="mt-1 min-h-[38px] w-full rounded-md border border-[#1E293B] bg-[#111927] px-3 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#4ADE80] focus:outline-none"
              />
            </div>
          </div>

          {alertError && (
            <p role="alert" className="mt-2.5 text-xs text-[#FCA5A5]">
              {alertError}
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="font-mono text-[11px] text-[#64748B] tabular-nums">
              Current price: {data ? formatMarketPrice(data.lastPrice, activeCurrency) : 'Loading...'}
            </p>
            <button
              type="submit"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#22C55E] px-4 py-1.5 text-xs font-semibold text-[#052E16] hover:bg-[#4ADE80] whitespace-nowrap cursor-pointer"
            >
              {alertSavedNotice ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Alert Armed</span>
                </>
              ) : (
                <span>Save Price Alert</span>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Header Readout: Symbol, Price, Change, Active OHLC */}
      <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h3 className="font-display text-lg font-bold text-[#F8FAFC] sm:text-xl">
              {symbolMeta.shortLabel}
            </h3>
            <span className="text-xs text-[#94A3B8]">
              {data
                ? `${data.name} · ${symbolMeta.exchangeLabel} · ${activeCurrency}`
                : `${symbolMeta.name} · ${symbolMeta.exchangeLabel}`}
            </span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <span className="font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
              {data ? formatMarketPrice(data.lastPrice, activeCurrency) : '—'}
            </span>

            {data && (
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${
                  isPositiveChange
                    ? 'border-[#166534] bg-[#14532D]/60 text-[#86EFAC]'
                    : 'border-[#991B1B] bg-[#7F1D1D]/60 text-[#FCA5A5]'
                }`}
              >
                {isPositiveChange ? (
                  <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {isPositiveChange ? '+' : ''}
                  {data.changePercent.toFixed(2)}% ({selection.timeframe.toUpperCase()})
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Live OHLC Bar */}
        {activeCandle && (
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg border border-[#1E293B] bg-[#0B111B] px-3.5 py-2 font-mono text-xs tabular-nums sm:flex sm:flex-wrap sm:items-center sm:gap-4">
            <span className="text-[#94A3B8]">{activeCandle.label}</span>
            <span className="text-[#CBD5E1]">
              O <strong className="font-medium text-[#F8FAFC]">{formatMarketPrice(activeCandle.open, activeCurrency)}</strong>
            </span>
            <span className="text-[#CBD5E1]">
              H <strong className="font-medium text-[#86EFAC]">{formatMarketPrice(activeCandle.high, activeCurrency)}</strong>
            </span>
            <span className="text-[#CBD5E1]">
              L <strong className="font-medium text-[#FCA5A5]">{formatMarketPrice(activeCandle.low, activeCurrency)}</strong>
            </span>
            <span className="text-[#CBD5E1]">
              C <strong className="font-medium text-[#F8FAFC]">{formatMarketPrice(activeCandle.close, activeCurrency)}</strong>
            </span>
          </div>
        )}
      </div>

      {/* Main Chart Viewport */}
      <div className="mt-4">
        {loading && (
          <div className="space-y-3 rounded-lg border border-[#1E293B] bg-[#0B111B] p-4">
            <div style={{ height: chartHeight }} className="cc-skeleton w-full rounded" />
            <div className="cc-skeleton h-24 w-full rounded" />
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="flex flex-col items-start justify-between gap-4 rounded-lg border border-[#7F1D1D] bg-[#450A0A]/40 p-5 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-2.5 text-sm text-[#FCA5A5]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchCandles(true)}
              className="min-h-[40px] rounded-lg border border-[#991B1B] bg-[#0B111B] px-4 py-2 text-xs font-semibold text-[#FCA5A5] hover:border-[#FCA5A5] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry Feed
            </button>
          </div>
        )}

        {!loading && !error && d3Geometry && (
          <div className="space-y-3 rounded-lg border border-[#1E293B] bg-[#0B111B] p-3 sm:p-4">
            <div
              ref={svgContainerRef}
              className="relative w-full select-none"
              onMouseMove={(e) => handlePointerMove(e.clientX)}
              onMouseLeave={() => setHoveredIdx(null)}
              onTouchMove={(e) => {
                if (e.touches[0]) handlePointerMove(e.touches[0].clientX);
              }}
            >
              <svg
                width={chartWidth}
                height={chartHeight}
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                className="block w-full overflow-visible"
                role="img"
                aria-label={`${selection.symbol} live candlestick chart built with D3`}
              >
                <g transform={`translate(${margin.left}, ${margin.top})`}>
                  {d3Geometry.yTicks.map((tick) => {
                    const y = Math.round(d3Geometry.yScale(tick)) + 0.5;
                    return (
                      <g key={tick}>
                        <line
                          x1={0}
                          y1={y}
                          x2={d3Geometry.innerW}
                          y2={y}
                          stroke="#1B2538"
                          strokeWidth="1"
                          strokeDasharray="3 3"
                        />
                        <text
                          x={d3Geometry.innerW + 8}
                          y={y + 4}
                          fill="#7E8BA3"
                          fontSize="11"
                          fontFamily="IBM Plex Mono, monospace"
                        >
                          {formatMarketPrice(tick, activeCurrency)}
                        </text>
                      </g>
                    );
                  })}

                  {symbolAlerts.map((alert) => {
                    const items: { price: number; label: string; color: string }[] = [];
                    if (
                      alert.highPrice !== null &&
                      alert.highPrice >= d3Geometry.domainMin &&
                      alert.highPrice <= d3Geometry.domainMax
                    ) {
                      items.push({
                        price: alert.highPrice,
                        label: `High ${formatMarketPrice(alert.highPrice, activeCurrency)}`,
                        color: '#38BDF8',
                      });
                    }
                    if (
                      alert.lowPrice !== null &&
                      alert.lowPrice >= d3Geometry.domainMin &&
                      alert.lowPrice <= d3Geometry.domainMax
                    ) {
                      items.push({
                        price: alert.lowPrice,
                        label: `Low ${formatMarketPrice(alert.lowPrice, activeCurrency)}`,
                        color: '#F59E0B',
                      });
                    }
                    return items.map((line, lIdx) => {
                      const yPos = Math.round(d3Geometry.yScale(line.price)) + 0.5;
                      return (
                        <g key={`${alert.id}-${lIdx}`}>
                          <line
                            x1={0}
                            y1={yPos}
                            x2={d3Geometry.innerW}
                            y2={yPos}
                            stroke={line.color}
                            strokeWidth="1.25"
                            strokeDasharray="5 4"
                          />
                          <rect
                            x={6}
                            y={Math.max(2, yPos - 15)}
                            width={line.label.length * 6.4 + 12}
                            height={14}
                            rx={3}
                            fill="#0B111B"
                            fillOpacity="0.92"
                            stroke={line.color}
                            strokeWidth="0.75"
                          />
                          <text
                            x={12}
                            y={Math.max(12, yPos - 5)}
                            fill={line.color}
                            fontSize="9.5"
                            fontFamily="IBM Plex Mono, monospace"
                          >
                            {line.label}
                          </text>
                        </g>
                      );
                    });
                  })}

                  {hoveredIdx !== null && (
                    <line
                      x1={(d3Geometry.xScale(hoveredIdx) ?? 0) + d3Geometry.bandwidth / 2}
                      y1={0}
                      x2={(d3Geometry.xScale(hoveredIdx) ?? 0) + d3Geometry.bandwidth / 2}
                      y2={d3Geometry.innerH}
                      stroke="#475569"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                  )}

                  {candles.map((c, idx) => {
                    const x = d3Geometry.xScale(idx) ?? 0;
                    const cx = x + d3Geometry.bandwidth / 2;
                    const isGreen = c.close >= c.open;
                    const color = isGreen ? '#22C55E' : '#EF4444';
                    const isHovered = hoveredIdx === idx;

                    const yHigh = d3Geometry.yScale(c.high);
                    const yLow = d3Geometry.yScale(c.low);
                    const yOpen = d3Geometry.yScale(c.open);
                    const yClose = d3Geometry.yScale(c.close);

                    const bodyTop = Math.min(yOpen, yClose);
                    const bodyH = Math.max(2, Math.abs(yClose - yOpen));

                    return (
                      <g
                        key={`${selection.symbol}-${selection.timeframe}-${c.timestamp}`}
                        className="cc-candle-anim"
                        style={{ '--cc-delay': `${Math.min(idx, 36) * 10}ms` } as CSSProperties}
                      >
                        {isHovered && (
                          <rect
                            x={x - 2}
                            y={0}
                            width={d3Geometry.bandwidth + 4}
                            height={d3Geometry.innerH}
                            fill="#1E293B"
                            fillOpacity="0.4"
                            rx="2"
                          />
                        )}
                        <line
                          x1={cx}
                          y1={yHigh}
                          x2={cx}
                          y2={yLow}
                          stroke={color}
                          strokeWidth={isHovered ? 2.3 : 1.5}
                        />
                        <rect
                          x={x}
                          y={bodyTop}
                          width={Math.max(2, d3Geometry.bandwidth)}
                          height={bodyH}
                          fill={color}
                          rx={1}
                        />
                      </g>
                    );
                  })}

                  {candles.map((c, idx) => {
                    if (idx % d3Geometry.xLabelEvery !== 0 && idx !== candles.length - 1) {
                      return null;
                    }
                    const cx = (d3Geometry.xScale(idx) ?? 0) + d3Geometry.bandwidth / 2;
                    return (
                      <text
                        key={`x-${c.timestamp}`}
                        x={cx}
                        y={d3Geometry.innerH + 18}
                        textAnchor="middle"
                        fill="#7E8BA3"
                        fontSize="10.5"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {c.label}
                      </text>
                    );
                  })}
                </g>
              </svg>
            </div>

            <div className="border-t border-[#1E293B] pt-3">
              <div className="mb-1 flex items-center justify-between text-xs text-[#64748B]">
                <span>Volume &amp; Close Trend (Recharts)</span>
                <span className="font-mono tabular-nums">{candles.length} candles</span>
              </div>
              <div className={variant === 'full' ? 'h-[115px] w-full' : 'h-[95px] w-full'}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={volumeSeries}
                    margin={{ top: 4, right: variant === 'full' ? 96 : 84, bottom: 0, left: 12 }}
                  >
                    <XAxis dataKey="label" hide />
                    <YAxis yAxisId="vol" hide domain={[0, 'dataMax']} />
                    <YAxis
                      yAxisId="price"
                      orientation="right"
                      hide
                      domain={['dataMin', 'dataMax']}
                    />
                    <Tooltip content={<RechartsVolumeTooltip />} />
                    <Bar yAxisId="vol" dataKey="volume" radius={[2, 2, 0, 0]} maxBarSize={14}>
                      {volumeSeries.map((entry, idx) => (
                        <Cell
                          key={`vol-${idx}`}
                          fill={entry.isBull ? 'rgba(34, 197, 94, 0.45)' : 'rgba(239, 68, 68, 0.45)'}
                        />
                      ))}
                    </Bar>
                    <Line
                      yAxisId="price"
                      type="monotone"
                      dataKey="close"
                      stroke="#94A3B8"
                      strokeWidth={1.5}
                      dot={false}
                      activeDot={{ r: 3.5, fill: '#4ADE80', stroke: '#0B111B', strokeWidth: 1.5 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-col justify-between gap-4 border-t border-[#1E293B] pt-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          {beginnerNote ? (
            <>
              <p className="text-xs font-semibold text-[#E2E8F0]">{beginnerNote.label}</p>
              <p className="text-xs text-[#94A3B8]">{beginnerNote.explanation}</p>
            </>
          ) : (
            <p className="text-xs text-[#94A3B8]">
              Hover or tap across the candlesticks to inspect individual open, high, low, and close prices.
            </p>
          )}
          {data && (
            <p className="flex items-center gap-1.5 font-mono text-[11px] text-[#64748B] tabular-nums">
              <Activity className="h-3 w-3 text-[#4ADE80]" aria-hidden="true" />
              <span>
                {data.source} · Updated {formattedUpdated} · Educational view only
              </span>
            </p>
          )}
        </div>

        {onAnalyzeSnapshot && data && (
          <button
            type="button"
            disabled={loading || analyzing}
            onClick={() => onAnalyzeSnapshot(data)}
            className="cc-pressable inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#22C55E] px-4 py-2 text-xs font-semibold text-[#052E16] hover:bg-[#4ADE80] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80]"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>
              {variant === 'full'
                ? 'Analyze This Live Chart'
                : analyzing
                  ? 'Reading candles...'
                  : 'Capture & Analyze Live Chart'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
