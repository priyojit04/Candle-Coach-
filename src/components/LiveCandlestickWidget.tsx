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
  Calendar,
  Camera,
  Check,
  Clock,
  Loader2,
  Lock,
  Pause,
  Pin,
  PinOff,
  Play,
  Plus,
  Radio,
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
import {
  formatCandleFullDateTime,
  formatTimeframeBadge,
  getMarketSessionInfo,
} from '../utils/marketHours';
import { safeFetchJson } from '../utils/safeFetchJson';
import { ChargingBullGraphic } from './ChargingBullArt';
import { roundPriceForAsset } from '../utils/priceAlerts';

const DIRECT_TICKER_RE = /^(\^[A-Z0-9._-]{1,12}|[A-Z0-9]{1,15}([.-][A-Z0-9]{1,6})?)$/;
const LIVE_POLL_INTERVAL_MS = 5_000;

type ChartViewMode = 'live' | 'history';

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

const LIVE_TIMEFRAMES: { id: MarketTimeframe; label: string; hint: string }[] = [
  { id: '1m', label: '1m', hint: 'Live 1-minute candles' },
  { id: '5m', label: '5m', hint: 'Live 5-minute candles' },
  { id: '15m', label: '15m', hint: 'Live 15-minute candles' },
  { id: '1h', label: '1H', hint: 'Live 1-hour candles' },
];

const HISTORY_TIMEFRAMES: { id: MarketTimeframe; label: string; hint: string }[] = [
  { id: '1w_range', label: '1W', hint: '1 Week history' },
  { id: '1mo_range', label: '1M', hint: '1 Month history (Daily)' },
  { id: '3mo_range', label: '3M', hint: '3 Months history (Daily)' },
  { id: '1y_range', label: '1Y', hint: '1 Year history (Weekly)' },
  { id: '5y_range', label: '5Y', hint: '5 Years history (Monthly)' },
];

function getTimeframeCandleDescription(tf: MarketTimeframe): string {
  switch (tf) {
    case '1m':
      return '1m live candles';
    case '5m':
      return '5m live candles';
    case '15m':
      return '15m live candles';
    case '1h':
      return '1H live candles';
    case '1w_range':
      return '1W · History candles';
    case '1mo_range':
      return '1M · Daily candles';
    case '3mo_range':
      return '3M · Daily candles';
    case '1y_range':
      return '1Y · Weekly candles';
    case '5y_range':
      return '5Y · Monthly candles';
  }
}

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
    <div className="rounded-xl border border-[#334155] bg-[#090F1A]/95 px-3 py-2 text-xs shadow-xl backdrop-blur-md">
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
  const [viewMode, setViewMode] = useState<ChartViewMode>(() =>
    selection.timeframe.endsWith('_range') ? 'history' : 'live'
  );
  const [autoStream, setAutoStream] = useState<boolean>(true);
  const [nowClock, setNowClock] = useState<Date>(() => new Date());

  useEffect(() => {
    setRegionFilter(symbolMeta.marketRegion);
  }, [symbolMeta.marketRegion]);

  useEffect(() => {
    setViewMode(selection.timeframe.endsWith('_range') ? 'history' : 'live');
  }, [selection.timeframe]);

  // 1-second local exchange clock ticker
  useEffect(() => {
    const id = window.setInterval(() => setNowClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const sessionInfo = useMemo(
    () => getMarketSessionInfo(symbolMeta.marketRegion, nowClock),
    [symbolMeta.marketRegion, nowClock]
  );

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
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);
  const [tickDirection, setTickDirection] = useState<'up' | 'down' | null>(null);
  const prevPriceRef = useRef<number | null>(null);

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
        const json = await safeFetchJson<{ results?: MarketSymbolMeta[] }>(
          `/api/market-search?q=${encodeURIComponent(trimmed)}`,
          {
            init: { signal: controller.signal },
            retryOnHtml: false,
          }
        );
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
    async (mode: 'initial' | 'manual' | 'silentLive' = 'initial') => {
      if (mode === 'manual') {
        setRefreshing(true);
      } else if (mode === 'initial') {
        setLoading(true);
      }
      if (mode !== 'silentLive') {
        setError('');
      }

      try {
        const params = new URLSearchParams({
          symbol: selection.symbol,
          timeframe: selection.timeframe,
        });
        if (mode === 'manual') {
          params.set('refresh', '1');
        }
        if (mode === 'silentLive' || (viewMode === 'live' && sessionInfo.isLiveActive)) {
          params.set('live', '1');
        }

        const json = await safeFetchJson<MarketCandlesResponse>(
          `/api/market-candles?${params.toString()}`,
          { fallbackError: 'Could not load live candles.', retryOnHtml: mode !== 'silentLive' }
        );

        const prevPrice = prevPriceRef.current;
        if (prevPrice !== null && json.lastPrice !== prevPrice) {
          setTickDirection(json.lastPrice > prevPrice ? 'up' : 'down');
        }
        prevPriceRef.current = json.lastPrice;

        setData(json);
        if (mode === 'initial') {
          setHoveredIdx(null);
          setPinnedIdx(null);
        }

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
        if (mode !== 'silentLive') {
          setError(err instanceof Error ? err.message : 'Unable to reach market data.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selection.symbol, selection.timeframe, viewMode, sessionInfo.isLiveActive, onAddCustomMarket, onPriceObserved]
  );

  // Reset tick baseline on symbol change
  useEffect(() => {
    prevPriceRef.current = null;
    setTickDirection(null);
    setPinnedIdx(null);
  }, [selection.symbol, selection.timeframe]);

  useEffect(() => {
    void fetchCandles('initial');
  }, [selection.symbol, selection.timeframe]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clear tick direction glow after 800ms
  useEffect(() => {
    if (!tickDirection) return;
    const t = window.setTimeout(() => setTickDirection(null), 800);
    return () => window.clearTimeout(t);
  }, [tickDirection]);

  // Fast live polling every 5s when in Live Mode + exchange is open + autoStream enabled
  useEffect(() => {
    if (viewMode !== 'live' || !autoStream || !sessionInfo.isLiveActive) {
      return;
    }
    const timer = window.setInterval(() => {
      void fetchCandles('silentLive');
    }, LIVE_POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [viewMode, autoStream, sessionInfo.isLiveActive, fetchCandles]);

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
  const activeRegion: MarketRegion = data?.marketRegion ?? symbolMeta.marketRegion;

  const symbolAlerts = useMemo(
    () => alerts.filter((a) => a.symbol === selection.symbol && a.enabled),
    [alerts, selection.symbol]
  );

  const candles = data?.candles ?? [];
  const chartHeight = variant === 'full' ? 305 : 235;
  const margin = useMemo(
    () => ({
      top: 16,
      right: variant === 'full' ? 100 : 88,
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

  const focusedIdx = hoveredIdx !== null ? hoveredIdx : pinnedIdx;
  const activeCandle: OhlcCandle | null =
    candles.length === 0
      ? null
      : focusedIdx !== null && candles[focusedIdx]
        ? candles[focusedIdx]
        : candles[candles.length - 1];

  const activeCandleChangePct = useMemo(() => {
    if (!activeCandle || activeCandle.open <= 0) return 0;
    return ((activeCandle.close - activeCandle.open) / activeCandle.open) * 100;
  }, [activeCandle]);

  const historySummary = useMemo(() => {
    if (candles.length === 0) return null;
    const periodHigh = Math.max(...candles.map((c) => c.high));
    const periodLow = Math.min(...candles.map((c) => c.low));
    const greenCount = candles.filter((c) => c.close >= c.open).length;
    const redCount = candles.length - greenCount;
    return { periodHigh, periodLow, greenCount, redCount };
  }, [candles]);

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

  const getIndexFromClientX = (clientX: number): number | null => {
    if (!svgContainerRef.current || !d3Geometry || candles.length === 0) return null;
    const rect = svgContainerRef.current.getBoundingClientRect();
    const localX = clientX - rect.left - margin.left;
    if (localX < 0 || localX > d3Geometry.innerW) {
      return null;
    }
    const step = d3Geometry.innerW / candles.length;
    return Math.max(0, Math.min(candles.length - 1, Math.floor(localX / step)));
  };

  const handlePointerMove = (clientX: number) => {
    setHoveredIdx(getIndexFromClientX(clientX));
  };

  const handleChartClick = (clientX: number) => {
    const idx = getIndexFromClientX(clientX);
    if (idx === null) return;
    setPinnedIdx((prev) => (prev === idx ? null : idx));
  };

  const handleSwitchMode = (nextMode: ChartViewMode) => {
    setViewMode(nextMode);
    setPinnedIdx(null);
    if (nextMode === 'live') {
      if (selection.timeframe.endsWith('_range')) {
        const mapped: MarketTimeframe =
          selection.timeframe === '1w_range'
            ? '15m'
            : selection.timeframe === '1mo_range' ||
                selection.timeframe === '3mo_range' ||
                selection.timeframe === '1y_range' ||
                selection.timeframe === '5y_range'
              ? '1h'
              : '5m';
        onSelectionChange({ symbol: selection.symbol, timeframe: mapped });
      }
    } else if (!selection.timeframe.endsWith('_range')) {
      const mapped: MarketTimeframe =
        selection.timeframe === '1m' || selection.timeframe === '5m' || selection.timeframe === '15m'
          ? '1w_range'
          : '1mo_range';
      onSelectionChange({ symbol: selection.symbol, timeframe: mapped });
    }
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

  const activeTimeframes = viewMode === 'live' ? LIVE_TIMEFRAMES : HISTORY_TIMEFRAMES;
  const isLiveRunning = sessionInfo.isLiveActive && autoStream;
  const liveTimeframesLocked = viewMode === 'live' && !isLiveRunning;
  const liveLineY =
    d3Geometry &&
    data &&
    data.lastPrice >= d3Geometry.domainMin &&
    data.lastPrice <= d3Geometry.domainMax
      ? Math.round(d3Geometry.yScale(data.lastPrice)) + 0.5
      : null;

  return (
    <div className="cc-panel rounded-2xl p-5 sm:p-6">
      {/* Row 1: Market Region Switcher + Real-Time Market Timing & Session Clock */}
      <div className="flex flex-col gap-3 border-b border-[#1E293B] pb-4 xl:flex-row xl:items-center xl:justify-between">
        <div
          role="group"
          aria-label="Select market region"
          className="cc-panel-inset flex flex-wrap items-center gap-1 rounded-xl p-1"
        >
          {REGIONS.map((r) => {
            const active = regionFilter === r.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => handleSwitchRegion(r.id)}
                className={`cc-pressable min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'cc-btn-primary font-semibold'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {r.label}
              </button>
            );
          })}
        </div>

        {/* Market Hours & Session Status Pill */}
        <div className="cc-panel-inset flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl px-3.5 py-2 text-xs">
          <div className="flex items-center gap-2">
            {sessionInfo.isLiveActive ? (
              <span className="relative flex h-2.5 w-2.5 items-center justify-center">
                <span className="cc-live-ring absolute inset-0 rounded-full bg-[#22C55E]" />
                <span className="relative h-2 w-2 rounded-full bg-[#4ADE80]" />
              </span>
            ) : (
              <Clock
                className={`h-3.5 w-3.5 ${
                  sessionInfo.phase === 'PRE_MARKET' || sessionInfo.phase === 'AFTER_HOURS'
                    ? 'text-[#FBBF24]'
                    : 'text-[#64748B]'
                }`}
                aria-hidden="true"
              />
            )}
            <span
              className={`font-semibold ${
                sessionInfo.isLiveActive
                  ? 'text-[#86EFAC]'
                  : sessionInfo.phase === 'PRE_MARKET' || sessionInfo.phase === 'AFTER_HOURS'
                    ? 'text-[#FCD34D]'
                    : 'text-[#CBD5E1]'
              }`}
            >
              {sessionInfo.statusLabel}
            </span>
          </div>

          <span className="hidden h-3 w-px bg-[#1E293B] sm:inline-block" aria-hidden="true" />

          <span className="font-mono text-[11px] text-[#E2E8F0] tabular-nums">
            {sessionInfo.localClock}
          </span>

          <span className="hidden h-3 w-px bg-[#1E293B] sm:inline-block" aria-hidden="true" />

          <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
            {sessionInfo.hoursLabel} · {sessionInfo.countdownLabel}
          </span>
        </div>
      </div>

      {/* Row 2: Groww/Upstox Style Mode Toggle (Live vs History) + Timeframes + Actions */}
      <div className="mt-3.5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {/* Live vs History Mode Switcher */}
          <div
            role="group"
            aria-label="Chart mode: Live or History"
            className="cc-panel-inset flex items-center gap-1 rounded-xl p-1"
          >
            <button
              type="button"
              onClick={() => handleSwitchMode('live')}
              className={`cc-pressable inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                viewMode === 'live'
                  ? 'bg-[#14532D]/75 text-[#86EFAC] shadow-sm border border-[#22C55E]/40'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Live</span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchMode('history')}
              className={`cc-pressable inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                viewMode === 'history'
                  ? 'bg-[#1E293B] text-[#F8FAFC] shadow-sm border border-[#334663]'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              <span>History</span>
            </button>
          </div>

          {/* Timeframe / Range Selector */}
          <div
            role="group"
            aria-label="Select chart timeframe"
            className="cc-panel-inset flex flex-wrap items-center gap-1 rounded-xl p-1"
          >
            {activeTimeframes.map((tf) => {
              const active = selection.timeframe === tf.id;
              const disabled = liveTimeframesLocked;
              const lockedTitle = !sessionInfo.isLiveActive
                ? `${tf.hint} · Works only while this market is Live (${sessionInfo.hoursLabel})`
                : `${tf.hint} · Turn Live ON to switch live intervals`;

              return (
                <button
                  key={`${viewMode}-${tf.id}`}
                  type="button"
                  disabled={disabled}
                  title={disabled ? lockedTitle : tf.hint}
                  onClick={() => {
                    if (disabled) return;
                    onSelectionChange({ symbol: selection.symbol, timeframe: tf.id });
                  }}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 font-mono text-xs font-medium whitespace-nowrap shrink-0 ${
                    disabled
                      ? active
                        ? 'cursor-not-allowed bg-[#1E293B]/60 text-[#64748B] opacity-75'
                        : 'cursor-not-allowed text-[#475569] opacity-55'
                      : active
                        ? 'cc-pressable cursor-pointer bg-[#1E293B] text-[#F8FAFC] shadow-sm'
                        : 'cc-pressable cursor-pointer text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  {tf.label}
                </button>
              );
            })}
            {liveTimeframesLocked && (
              <span
                className="inline-flex items-center gap-1 px-2 text-[11px] text-[#94A3B8] whitespace-nowrap"
                title={
                  !sessionInfo.isLiveActive
                    ? 'Live intervals unlock only when the exchange is live'
                    : 'Live stream paused'
                }
              >
                <Lock className="h-3 w-3 text-[#64748B]" aria-hidden="true" />
                <span>{sessionInfo.isLiveActive ? 'Live paused' : 'Live only when open'}</span>
              </span>
            )}
          </div>

          {viewMode === 'live' && sessionInfo.isLiveActive && (
            <button
              type="button"
              onClick={() => setAutoStream((prev) => !prev)}
              aria-pressed={autoStream}
              className={`cc-pressable inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                autoStream
                  ? 'border-[#166534] bg-[#14532D]/45 text-[#86EFAC]'
                  : 'border-[#1E293B] bg-[#090F1A] text-[#CBD5E1] hover:border-[#4ADE80] hover:text-[#F8FAFC]'
              }`}
            >
              {autoStream ? (
                <>
                  <Pause className="h-3 w-3" aria-hidden="true" />
                  <span>Live ON · 5s</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 text-[#4ADE80]" aria-hidden="true" />
                  <span>Start Live</span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onCreateAlert && (
            <button
              type="button"
              onClick={handleOpenAlertForm}
              className={`cc-pressable inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                showAlertForm
                  ? 'border-[#F59E0B] bg-[#78350F]/40 text-[#FCD34D]'
                  : 'border-[#1E293B] bg-[#090F1A] text-[#CBD5E1] hover:border-[#334663] hover:text-[#F8FAFC]'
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
            onClick={() => void fetchCandles('manual')}
            aria-label="Refresh live candlestick data"
            className="cc-panel-inset cc-pressable inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#334663] hover:text-[#F8FAFC] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-[#4ADE80]' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Row 3: Symbols within Selected Region + Any Stock Search */}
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
                  className={`cc-pressable min-h-[36px] border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80] ${
                    opt.isCustom && onRemoveCustomMarket ? 'rounded-l-lg border-r-0' : 'rounded-lg'
                  } ${
                    active
                      ? 'border-[#4ADE80]/80 bg-[#14532D]/60 font-semibold text-[#86EFAC] shadow-[0_0_16px_-6px_rgba(34,197,94,0.65)]'
                      : 'border-[#1A2438] bg-[#090F1A] text-[#CBD5E1] hover:border-[#334663] hover:text-[#F8FAFC]'
                  }`}
                >
                  {opt.shortLabel}
                </button>
                {opt.isCustom && onRemoveCustomMarket && (
                  <button
                    type="button"
                    aria-label={`Remove custom symbol ${opt.shortLabel}`}
                    onClick={() => onRemoveCustomMarket(opt.symbol)}
                    className={`cc-pressable inline-flex min-h-[36px] items-center justify-center rounded-r-lg border px-1.5 cursor-pointer ${
                      active
                        ? 'border-[#4ADE80]/80 bg-[#14532D]/60 text-[#86EFAC] hover:text-[#F8FAFC]'
                        : 'border-[#1A2438] bg-[#090F1A] text-[#64748B] hover:border-[#334663] hover:text-[#FCA5A5]'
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
              className="cc-panel-inset min-h-[38px] w-full rounded-xl pl-8 pr-8 text-xs text-[#F8FAFC] placeholder-[#64748B] transition-colors focus:border-[#4ADE80] focus:outline-none"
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
              className="cc-dropdown-in absolute right-0 z-30 mt-1.5 max-h-64 w-full overflow-y-auto rounded-xl border border-[#2D3B55] bg-[#090F1A]/95 shadow-2xl backdrop-blur-xl"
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

      {/* Market Closed Banner when user views Live Mode outside exchange hours */}
      {viewMode === 'live' && !sessionInfo.isLiveActive && (
        <div className="cc-card-enter cc-panel-inset mt-4 flex flex-col justify-between gap-3 rounded-xl border-[#334663] px-4 py-3 sm:flex-row sm:items-center">
          <div className="space-y-0.5 text-xs">
            <p className="font-semibold text-[#E2E8F0]">
              {sessionInfo.statusLabel} · Live timeframes (1m, 5m, 15m, 1H) locked
            </p>
            <p className="text-[#94A3B8]">
              Regular hours are <span className="font-mono text-[#CBD5E1]">{sessionInfo.hoursLabel}</span> ({sessionInfo.countdownLabel}). Showing last close — use History (1W–5Y) anytime or switch to 24/7 Crypto.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleSwitchMode('history')}
              className="cc-panel cc-pressable rounded-lg px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#4ADE80] hover:text-[#F8FAFC] cursor-pointer whitespace-nowrap"
            >
              View History (1W–5Y)
            </button>
            {activeRegion !== 'Crypto' && (
              <button
                type="button"
                onClick={() => {
                  setRegionFilter('Crypto');
                  setAutoStream(true);
                  onSelectionChange({ symbol: 'BTC-USD', timeframe: '1m' });
                }}
                className="cc-pressable rounded-lg border border-[#166534] bg-[#14532D]/45 px-3 py-1.5 text-xs font-medium text-[#86EFAC] hover:bg-[#14532D]/70 cursor-pointer whitespace-nowrap"
              >
                Watch 24/7 Crypto Live
              </button>
            )}
          </div>
        </div>
      )}

      {/* Inline Price Alert Trigger Form */}
      {showAlertForm && onCreateAlert && (
        <form
          onSubmit={handleSaveInlineAlert}
          className="cc-card-enter cc-panel-inset mt-4 rounded-xl border-[#2D3B55] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-2.5">
            <p className="text-xs font-semibold text-[#F8FAFC]">
              Set High / Low Price Alert for {symbolMeta.shortLabel} ({activeCurrency})
            </p>
            <button
              type="button"
              onClick={() => setShowAlertForm(false)}
              aria-label="Close alert form"
              className="cc-pressable inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-[#162235] hover:text-[#F8FAFC] cursor-pointer"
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
                className="mt-1 min-h-[38px] w-full rounded-lg border border-[#1E293B] bg-[#101827] px-3 font-mono text-xs text-[#F8FAFC] tabular-nums focus:border-[#4ADE80] focus:outline-none"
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
                className="mt-1 min-h-[38px] w-full rounded-lg border border-[#1E293B] bg-[#101827] px-3 font-mono text-xs text-[#F8FAFC] tabular-nums focus:border-[#4ADE80] focus:outline-none"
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
                className="mt-1 min-h-[38px] w-full rounded-lg border border-[#1E293B] bg-[#101827] px-3 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#4ADE80] focus:outline-none"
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
              className="cc-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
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
      <div className="mt-4 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h3 className="font-display text-lg font-bold text-[#F8FAFC] sm:text-xl">
              {symbolMeta.shortLabel}
            </h3>
            <span className="text-xs text-[#94A3B8]">
              {data
                ? `${data.name} · ${data.exchangeLabel || symbolMeta.exchangeLabel} · ${activeCurrency}`
                : `${symbolMeta.name} · ${symbolMeta.exchangeLabel}`}
            </span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <span
              className={`font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums ${
                tickDirection === 'up'
                  ? 'cc-tick-up'
                  : tickDirection === 'down'
                    ? 'cc-tick-down'
                    : ''
              }`}
            >
              {data ? formatMarketPrice(data.lastPrice, activeCurrency) : '—'}
            </span>

            {data && (
              <>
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
                    {data.changePercent.toFixed(2)}% ({formatTimeframeBadge(data.timeframe)})
                  </span>
                </span>
                <ChargingBullGraphic
                  mood={isPositiveChange ? 'bull' : 'bear'}
                  compact
                  className="h-7 w-12 shrink-0"
                />
              </>
            )}
            <span className="font-mono text-[11px] text-[#64748B]">
              {getTimeframeCandleDescription(selection.timeframe)}
            </span>
          </div>
        </div>

        {/* Live / Pinned Candle OHLC Bar in Exchange Timezone */}
        {activeCandle && (
          <div className="cc-panel-inset flex flex-col gap-1.5 rounded-xl px-3.5 py-2.5 font-mono text-xs tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-[#CBD5E1]">
                {pinnedIdx !== null && hoveredIdx === null && (
                  <Pin className="h-3 w-3 text-[#38BDF8]" aria-hidden="true" />
                )}
                <span>
                  {formatCandleFullDateTime(activeCandle.timestamp, activeRegion, selection.timeframe)}
                </span>
              </span>

              <div className="flex items-center gap-2.5">
                <span
                  className={
                    activeCandleChangePct >= 0 ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                  }
                >
                  {activeCandleChangePct >= 0 ? '+' : ''}
                  {activeCandleChangePct.toFixed(2)}%
                </span>
                {pinnedIdx !== null && (
                  <button
                    type="button"
                    onClick={() => setPinnedIdx(null)}
                    className="inline-flex items-center gap-1 rounded border border-[#2D3B55] bg-[#101827] px-1.5 py-0.5 text-[10px] text-[#94A3B8] hover:text-[#F8FAFC] cursor-pointer"
                  >
                    <PinOff className="h-2.5 w-2.5" aria-hidden="true" />
                    <span>Unpin</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:flex sm:flex-wrap sm:items-center sm:gap-4">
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
              <span className="text-[#94A3B8]">
                Vol <strong className="font-medium text-[#CBD5E1]">{formatVolumeCompact(activeCandle.volume)}</strong>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Main Chart Viewport */}
      <div className="mt-4">
        {loading && (
          <div className="cc-panel-inset space-y-3 rounded-xl p-4">
            <div style={{ height: chartHeight }} className="cc-skeleton w-full rounded-lg" />
            <div className="cc-skeleton h-24 w-full rounded-lg" />
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="flex flex-col items-start justify-between gap-4 rounded-xl border border-[#7F1D1D] bg-[#450A0A]/40 p-5 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-2.5 text-sm text-[#FCA5A5]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchCandles('manual')}
              className="cc-pressable min-h-[40px] rounded-xl border border-[#991B1B] bg-[#090F1A] px-4 py-2 text-xs font-semibold text-[#FCA5A5] hover:border-[#FCA5A5] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry Feed
            </button>
          </div>
        )}

        {!loading && !error && d3Geometry && (
          <div className="cc-panel-inset space-y-3 rounded-xl p-3 sm:p-4">
            <div
              ref={svgContainerRef}
              className="relative w-full select-none cursor-crosshair"
              onMouseMove={(e) => handlePointerMove(e.clientX)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={(e) => handleChartClick(e.clientX)}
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
                aria-label={`${selection.symbol} candlestick chart built with D3`}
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

                  {/* Live Current Price Reference Line + Y-Axis Badge (Live Mode) */}
                  {viewMode === 'live' && liveLineY !== null && data && (
                    <g>
                      <line
                        x1={0}
                        y1={liveLineY}
                        x2={d3Geometry.innerW}
                        y2={liveLineY}
                        stroke={isPositiveChange ? '#22C55E' : '#EF4444'}
                        strokeWidth="1"
                        strokeDasharray="4 3"
                        strokeOpacity="0.8"
                      />
                      <rect
                        x={d3Geometry.innerW + 4}
                        y={liveLineY - 9}
                        width={margin.right - 8}
                        height={18}
                        rx={4}
                        fill={isPositiveChange ? '#14532D' : '#7F1D1D'}
                        stroke={isPositiveChange ? '#22C55E' : '#EF4444'}
                        strokeWidth="0.9"
                      />
                      <text
                        x={d3Geometry.innerW + 9}
                        y={liveLineY + 3.5}
                        fill={isPositiveChange ? '#86EFAC' : '#FCA5A5'}
                        fontSize="10"
                        fontWeight="600"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {formatMarketPrice(data.lastPrice, activeCurrency)}
                      </text>
                    </g>
                  )}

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
                            fill="#090F1A"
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

                  {focusedIdx !== null && (
                    <line
                      x1={(d3Geometry.xScale(focusedIdx) ?? 0) + d3Geometry.bandwidth / 2}
                      y1={0}
                      x2={(d3Geometry.xScale(focusedIdx) ?? 0) + d3Geometry.bandwidth / 2}
                      y2={d3Geometry.innerH}
                      stroke={pinnedIdx !== null && hoveredIdx === null ? '#38BDF8' : '#475569'}
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                  )}

                  {candles.map((c, idx) => {
                    const x = d3Geometry.xScale(idx) ?? 0;
                    const cx = x + d3Geometry.bandwidth / 2;
                    const isGreen = c.close >= c.open;
                    const color = isGreen ? '#22C55E' : '#EF4444';
                    const isFocused = focusedIdx === idx;
                    const isLastForming =
                      viewMode === 'live' &&
                      sessionInfo.isLiveActive &&
                      idx === candles.length - 1;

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
                        style={{ '--cc-delay': `${Math.min(idx, 36) * 8}ms` } as CSSProperties}
                      >
                        {isFocused && (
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
                        {isLastForming && (
                          <rect
                            x={x - 3}
                            y={bodyTop - 3}
                            width={Math.max(4, d3Geometry.bandwidth) + 6}
                            height={bodyH + 6}
                            fill="none"
                            stroke={color}
                            strokeOpacity="0.45"
                            strokeWidth="1"
                            rx="2.5"
                          />
                        )}
                        <line
                          x1={cx}
                          y1={yHigh}
                          x2={cx}
                          y2={yLow}
                          stroke={color}
                          strokeWidth={isFocused ? 2.3 : 1.5}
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

            {/* Session Stats / Historical Period Strip */}
            {data && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1E293B]/80 pt-2.5 font-mono text-[11px] tabular-nums text-[#94A3B8]">
                {viewMode === 'live' ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {data.sessionOpen !== undefined && (
                      <span>
                        Open{' '}
                        <strong className="font-medium text-[#E2E8F0]">
                          {formatMarketPrice(data.sessionOpen, activeCurrency)}
                        </strong>
                      </span>
                    )}
                    {data.dayHigh !== undefined && (
                      <span>
                        Session High{' '}
                        <strong className="font-medium text-[#86EFAC]">
                          {formatMarketPrice(data.dayHigh, activeCurrency)}
                        </strong>
                      </span>
                    )}
                    {data.dayLow !== undefined && (
                      <span>
                        Session Low{' '}
                        <strong className="font-medium text-[#FCA5A5]">
                          {formatMarketPrice(data.dayLow, activeCurrency)}
                        </strong>
                      </span>
                    )}
                    {data.previousClose !== undefined && (
                      <span>
                        Prev Close{' '}
                        <strong className="font-medium text-[#CBD5E1]">
                          {formatMarketPrice(data.previousClose, activeCurrency)}
                        </strong>
                      </span>
                    )}
                  </div>
                ) : (
                  historySummary && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span>
                        Period High{' '}
                        <strong className="font-medium text-[#86EFAC]">
                          {formatMarketPrice(historySummary.periodHigh, activeCurrency)}
                        </strong>
                      </span>
                      <span>
                        Period Low{' '}
                        <strong className="font-medium text-[#FCA5A5]">
                          {formatMarketPrice(historySummary.periodLow, activeCurrency)}
                        </strong>
                      </span>
                      <span>
                        Candles{' '}
                        <strong className="font-medium text-[#86EFAC]">
                          {historySummary.greenCount}↑
                        </strong>{' '}
                        /{' '}
                        <strong className="font-medium text-[#FCA5A5]">
                          {historySummary.redCount}↓
                        </strong>
                      </span>
                    </div>
                  )
                )}

                <span className="text-[#64748B]">
                  {viewMode === 'history'
                    ? 'Click or tap any candle to pin date'
                    : sessionInfo.isLiveActive && autoStream
                      ? 'Streaming live every 5s'
                      : 'Click any candle to pin'}
                </span>
              </div>
            )}

            <div className="border-t border-[#1E293B] pt-3">
              <div className="mb-1 flex items-center justify-between text-xs text-[#64748B]">
                <span>Volume &amp; Close Trend (Recharts)</span>
                <span className="font-mono tabular-nums">{candles.length} candles</span>
              </div>
              <div className={variant === 'full' ? 'h-[115px] w-full' : 'h-[95px] w-full'}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={volumeSeries}
                    margin={{ top: 4, right: variant === 'full' ? 100 : 88, bottom: 0, left: 12 }}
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
                {data.source} · {sessionInfo.tzAbbrev} · Updated {formattedUpdated} · Educational view only
              </span>
            </p>
          )}
        </div>

        {onAnalyzeSnapshot && data && (
          <button
            type="button"
            disabled={loading || analyzing}
            onClick={() => onAnalyzeSnapshot(data)}
            className="cc-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80]"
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
