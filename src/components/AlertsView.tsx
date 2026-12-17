import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  BellOff,
  BellRing,
  CandlestickChart,
  CheckCircle2,
  Loader2,
  PauseCircle,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Volume2,
  VolumeX,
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
  AlertNotification,
  CreateAlertInput,
  MarketQuote,
  MarketRegion,
  MarketSymbol,
  MarketSymbolMeta,
  PriceAlert,
} from '../types';
import { formatMarketPrice } from '../utils/liveChartSnapshot';
import { safeFetchJson } from '../utils/safeFetchJson';
import { searchMarketsFallback } from '../utils/clientMarketFallback';
import { roundPriceForAsset } from '../utils/priceAlerts';

const DIRECT_TICKER_RE = /^(\^[A-Z0-9._-]{1,12}|[A-Z0-9]{1,15}([.-][A-Z0-9]{1,6})?)$/;

interface AlertsViewProps {
  alerts: PriceAlert[];
  notifications: AlertNotification[];
  quotes: Partial<Record<MarketSymbol, MarketQuote>>;
  checkingQuotes: boolean;
  lastCheckedAt: string | null;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onCheckNow: () => void;
  onCreateAlert: (input: CreateAlertInput) => void;
  onToggleAlertEnabled: (id: string) => void;
  onDeleteAlert: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onClearNotifications: () => void;
  onOpenChart: (symbol: MarketSymbol) => void;
  customMarkets: MarketSymbolMeta[];
  onAddCustomMarket: (meta: MarketSymbolMeta) => void;
  onRemoveCustomMarket: (symbol: MarketSymbol) => void;
}

type AlertFilter = 'all' | 'armed' | 'inactive';
type WatchlistRegionFilter = 'All' | MarketRegion;

export function AlertsView({
  alerts,
  notifications,
  quotes,
  checkingQuotes,
  lastCheckedAt,
  soundEnabled,
  onToggleSound,
  onCheckNow,
  onCreateAlert,
  onToggleAlertEnabled,
  onDeleteAlert,
  onMarkAllNotificationsRead,
  onClearNotifications,
  onOpenChart,
  customMarkets,
  onAddCustomMarket,
  onRemoveCustomMarket,
}: AlertsViewProps) {
  const [symbol, setSymbol] = useState<MarketSymbol>('AAPL');
  const [regionFilter, setRegionFilter] = useState<WatchlistRegionFilter>('All');
  const [highInput, setHighInput] = useState('');
  const [lowInput, setLowInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [filter, setFilter] = useState<AlertFilter>('all');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MarketSymbolMeta[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission;
  });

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
          setSearchResults(searchMarketsFallback(trimmed));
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

  const allMarkets = useMemo(
    () => [...TRACKED_MARKETS, ...customMarkets],
    [customMarkets]
  );

  const selectedMeta = useMemo(
    () => getMarketMeta(symbol, customMarkets),
    [symbol, customMarkets]
  );
  const activeQuote = quotes[symbol];
  const livePrice = activeQuote?.price ?? null;

  const visibleWatchlist = useMemo(() => {
    if (regionFilter === 'All') return allMarkets;
    return allMarkets.filter((m) => m.marketRegion === regionFilter);
  }, [allMarkets, regionFilter]);

  const handleSelectSearchResult = (item: MarketSymbolMeta) => {
    onAddCustomMarket(item);
    setSymbol(item.symbol);
    setHighInput('');
    setLowInput('');
    setFormError('');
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
      exchangeLabel: region === 'India' ? 'NSE / BSE' : region === 'Crypto' ? 'Crypto' : 'US Market',
      isCustom: true,
    });
  };

  const handleRequestBrowserPermission = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const perm = await Notification.requestPermission();
      setBrowserPerm(perm);
    } catch {
      // Ignore permission dialog cancellation
    }
  };

  const applyPercentPreset = (side: 'high' | 'low', pct: number) => {
    if (!livePrice) return;
    const computed = roundPriceForAsset(livePrice * (1 + pct));
    if (side === 'high') {
      setHighInput(String(computed));
    } else {
      setLowInput(String(computed));
    }
    setFormError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    const parsedHigh = highInput.trim() === '' ? null : Number(highInput);
    const parsedLow = lowInput.trim() === '' ? null : Number(lowInput);

    if (parsedHigh === null && parsedLow === null) {
      setFormError('Enter at least one target: a High trigger, a Low trigger, or both.');
      return;
    }
    if (parsedHigh !== null && (!Number.isFinite(parsedHigh) || parsedHigh <= 0)) {
      setFormError('High price trigger must be a valid positive number.');
      return;
    }
    if (parsedLow !== null && (!Number.isFinite(parsedLow) || parsedLow <= 0)) {
      setFormError('Low price trigger must be a valid positive number.');
      return;
    }
    if (parsedHigh !== null && parsedLow !== null && parsedHigh <= parsedLow) {
      setFormError('High trigger must be strictly greater than Low trigger.');
      return;
    }

    onCreateAlert({
      symbol,
      highPrice: parsedHigh,
      lowPrice: parsedLow,
      note: noteInput.trim(),
    });

    setHighInput('');
    setLowInput('');
    setNoteInput('');
    setFormSuccess(`Armed price alert for ${selectedMeta.shortLabel}.`);
    setTimeout(() => setFormSuccess(''), 3000);
  };

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (filter === 'armed') return a.enabled;
      if (filter === 'inactive') return !a.enabled;
      return true;
    });
  }, [alerts, filter]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const typedUpper = searchQuery.trim().toUpperCase();
  const canLoadTypedDirectly =
    DIRECT_TICKER_RE.test(typedUpper) &&
    !searchResults.some((r) => r.symbol.toUpperCase() === typedUpper);

  return (
    <div className="space-y-8">
      {/* Page Header & Monitoring Controls */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#1E293B] pb-6 lg:flex-row lg:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-3xl">
            Price alerts
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#94A3B8]">
            Set custom high and low price triggers for US stocks, Indian NSE stocks &amp; NIFTY 50, and crypto. Live prices are checked automatically every 20 seconds while open.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={checkingQuotes}
            onClick={onCheckNow}
            className="cc-panel cc-pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#334663] hover:text-[#F8FAFC] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${checkingQuotes ? 'animate-spin text-[#4ADE80]' : ''}`}
              aria-hidden="true"
            />
            <span>{checkingQuotes ? 'Checking...' : 'Check Prices Now'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            aria-pressed={soundEnabled}
            className="cc-panel cc-pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#334663] hover:text-[#F8FAFC] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {soundEnabled ? (
              <>
                <Volume2 className="h-3.5 w-3.5 text-[#4ADE80]" aria-hidden="true" />
                <span>Chime On</span>
              </>
            ) : (
              <>
                <VolumeX className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                <span>Chime Off</span>
              </>
            )}
          </button>

          {browserPerm !== 'unsupported' && (
            <button
              type="button"
              disabled={browserPerm === 'denied' || browserPerm === 'granted'}
              onClick={handleRequestBrowserPermission}
              className={`cc-pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 ${
                browserPerm === 'granted'
                  ? 'border-[#166534] bg-[#14532D]/40 text-[#86EFAC]'
                  : browserPerm === 'denied'
                    ? 'border-[#7F1D1D] bg-[#450A0A]/40 text-[#FCA5A5]'
                    : 'cc-panel text-[#CBD5E1] hover:border-[#4ADE80] hover:text-[#F8FAFC] cursor-pointer'
              }`}
            >
              {browserPerm === 'granted' ? (
                <>
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Browser Alerts Ready</span>
                </>
              ) : browserPerm === 'denied' ? (
                <>
                  <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Browser Alerts Blocked</span>
                </>
              ) : (
                <>
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Enable Browser Alerts</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Live Watchlist Strip with Region Filter + Add Any Stock Search */}
      <section aria-label="Tracked live prices" className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <p className="text-xs font-medium text-[#94A3B8]">
            Select any symbol or search to add US, India (.NS/.BO), or crypto stocks:
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <div ref={searchBoxRef} className="relative w-full sm:w-[280px]">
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
                  placeholder="Add stock (e.g. TSLA, SBIN.NS)"
                  aria-label="Search any US, India NSE/BSE, or crypto symbol for alerts"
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
                      aria-label="Clear search"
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
                  aria-label="Matching stocks and crypto"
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
                        <span>Add ticker {typedUpper}</span>
                      </span>
                      <span className="font-mono text-[10px] text-[#94A3B8]">
                        {inferCurrencyFromSymbol(typedUpper)}
                      </span>
                    </button>
                  )}

                  {!searching && searchResults.length === 0 && !canLoadTypedDirectly && (
                    <p className="px-3 py-2.5 text-xs text-[#94A3B8]">
                      No matches found. Try AAPL, NVDA, or TATAMOTORS.NS.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div
              role="group"
              aria-label="Filter watchlist by market"
              className="cc-panel-inset flex flex-wrap items-center gap-1 rounded-xl p-1"
            >
              {(['All', 'US', 'India', 'Crypto'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRegionFilter(r)}
                  className={`cc-pressable min-h-[32px] rounded-lg px-3 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    regionFilter === r
                      ? 'cc-btn-primary font-semibold'
                      : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  {r === 'All' ? 'All Markets' : r === 'India' ? 'India (NSE)' : r === 'US' ? 'US Market' : 'Crypto'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {visibleWatchlist.map((m, idx) => {
            const quote = quotes[m.symbol];
            const isSelected = symbol === m.symbol;
            const activeCount = alerts.filter((a) => a.symbol === m.symbol && a.enabled).length;
            return (
              <div
                key={m.symbol}
                style={{ '--cc-delay': `${Math.min(idx, 12) * 24}ms` } as CSSProperties}
                className={`cc-card-enter cc-surface-hover cc-panel relative flex flex-col rounded-2xl ${
                  isSelected
                    ? 'border-[#22C55E] shadow-[0_0_24px_-12px_rgba(34,197,94,0.65)]'
                    : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSymbol(m.symbol);
                    setHighInput('');
                    setLowInput('');
                    setFormError('');
                  }}
                  className="flex flex-1 flex-col items-start p-3.5 text-left cursor-pointer"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-display text-xs font-bold text-[#F8FAFC] truncate">
                      {m.shortLabel}
                    </span>
                    <span className="text-[11px] text-[#64748B] shrink-0">
                      {m.marketRegion}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-sm font-semibold text-[#E2E8F0] tabular-nums">
                    {quote ? formatMarketPrice(quote.price, m.currency) : '—'}
                  </p>
                  <p className="mt-1 text-[11px] text-[#94A3B8] tabular-nums">
                    {activeCount > 0 ? `${activeCount} armed` : m.currency}
                  </p>
                </button>
                {m.isCustom && (
                  <button
                    type="button"
                    aria-label={`Remove ${m.shortLabel} from watchlist`}
                    onClick={() => {
                      onRemoveCustomMarket(m.symbol);
                      if (symbol === m.symbol) setSymbol('AAPL');
                    }}
                    className="absolute bottom-2 right-2 rounded p-1 text-[#64748B] hover:text-[#FCA5A5] cursor-pointer"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Main 2-Column Alerts Workspace */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Left: Create New Trigger Form */}
        <section aria-label="Create price alert" className="lg:col-span-5">
          <form
            onSubmit={handleSubmit}
            className="cc-panel rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-baseline justify-between gap-3 border-b border-[#1E293B] pb-4">
              <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
                Create price trigger
              </h2>
              <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                {livePrice
                  ? `Live: ${formatMarketPrice(livePrice, selectedMeta.currency)}`
                  : 'Fetching price...'}
              </span>
            </div>

            <div>
              <label htmlFor="alert-symbol" className="block text-xs font-medium text-[#CBD5E1]">
                Market Symbol (US, India NSE &amp; Crypto)
              </label>
              <select
                id="alert-symbol"
                value={symbol}
                onChange={(e) => {
                  setSymbol(e.target.value as MarketSymbol);
                  setHighInput('');
                  setLowInput('');
                  setFormError('');
                }}
                className="cc-panel-inset mt-1.5 min-h-[42px] w-full rounded-xl px-3 text-sm text-[#F8FAFC] transition-colors focus:border-[#4ADE80] focus:outline-none"
              >
                {customMarkets.length > 0 && (
                  <optgroup label="Added Custom Stocks">
                    {customMarkets.map((m) => (
                      <option key={m.symbol} value={m.symbol}>
                        {m.shortLabel} ({m.symbol}) — {m.name} [{m.currency}]
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="US Market (USD)">
                  {TRACKED_MARKETS.filter((m) => m.marketRegion === 'US').map((m) => (
                    <option key={m.symbol} value={m.symbol}>
                      {m.shortLabel} — {m.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="India Market · NSE (INR)">
                  {TRACKED_MARKETS.filter((m) => m.marketRegion === 'India').map((m) => (
                    <option key={m.symbol} value={m.symbol}>
                      {m.shortLabel} — {m.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Crypto (USD)">
                  {TRACKED_MARKETS.filter((m) => m.marketRegion === 'Crypto').map((m) => (
                    <option key={m.symbol} value={m.symbol}>
                      {m.shortLabel} — {m.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div>
              <label htmlFor="alert-high" className="block text-xs font-medium text-[#CBD5E1]">
                High Price Trigger in {selectedMeta.currency} (alert when price rises to or above)
              </label>
              <input
                id="alert-high"
                type="number"
                step="any"
                min="0"
                value={highInput}
                onChange={(e) => setHighInput(e.target.value)}
                placeholder={livePrice ? `e.g. ${roundPriceForAsset(livePrice * 1.03)}` : 'Optional'}
                className="cc-panel-inset mt-1.5 min-h-[42px] w-full rounded-xl px-3 font-mono text-sm text-[#F8FAFC] tabular-nums placeholder-[#64748B] transition-colors focus:border-[#4ADE80] focus:outline-none"
              />
              {livePrice && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[0.01, 0.03, 0.05].map((pct) => (
                    <button
                      key={`h-${pct}`}
                      type="button"
                      onClick={() => applyPercentPreset('high', pct)}
                      className="cc-panel-inset cc-pressable rounded-lg px-2.5 py-1 font-mono text-[11px] text-[#86EFAC] hover:border-[#22C55E] cursor-pointer"
                    >
                      +{Math.round(pct * 100)}% ({formatMarketPrice(roundPriceForAsset(livePrice * (1 + pct)), selectedMeta.currency)})
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="alert-low" className="block text-xs font-medium text-[#CBD5E1]">
                Low Price Trigger in {selectedMeta.currency} (alert when price drops to or below)
              </label>
              <input
                id="alert-low"
                type="number"
                step="any"
                min="0"
                value={lowInput}
                onChange={(e) => setLowInput(e.target.value)}
                placeholder={livePrice ? `e.g. ${roundPriceForAsset(livePrice * 0.97)}` : 'Optional'}
                className="cc-panel-inset mt-1.5 min-h-[42px] w-full rounded-xl px-3 font-mono text-sm text-[#F8FAFC] tabular-nums placeholder-[#64748B] transition-colors focus:border-[#4ADE80] focus:outline-none"
              />
              {livePrice && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[-0.01, -0.03, -0.05].map((pct) => (
                    <button
                      key={`l-${pct}`}
                      type="button"
                      onClick={() => applyPercentPreset('low', pct)}
                      className="cc-panel-inset cc-pressable rounded-lg px-2.5 py-1 font-mono text-[11px] text-[#FCD34D] hover:border-[#F59E0B] cursor-pointer"
                    >
                      {Math.round(pct * 100)}% ({formatMarketPrice(roundPriceForAsset(livePrice * (1 + pct)), selectedMeta.currency)})
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="alert-note" className="block text-xs font-medium text-[#CBD5E1]">
                Beginner reminder note (optional)
              </label>
              <input
                id="alert-note"
                type="text"
                maxLength={80}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Check for hammer candle near support"
                className="cc-panel-inset mt-1.5 min-h-[42px] w-full rounded-xl px-3 text-sm text-[#F8FAFC] placeholder-[#64748B] transition-colors focus:border-[#4ADE80] focus:outline-none"
              />
            </div>

            {formError && (
              <p role="alert" className="cc-card-enter rounded-xl border border-[#7F1D1D] bg-[#450A0A]/40 px-3 py-2 text-xs text-[#FCA5A5]">
                {formError}
              </p>
            )}

            {formSuccess && (
              <p role="status" className="cc-card-enter rounded-xl border border-[#166534] bg-[#14532D]/40 px-3 py-2 text-xs text-[#86EFAC]">
                {formSuccess}
              </p>
            )}

            <button
              type="submit"
              className="cc-btn-primary inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80]"
            >
              <BellRing className="h-4 w-4" aria-hidden="true" />
              <span>Create Price Alert</span>
            </button>

            <p className="text-xs text-[#64748B]">
              Alerts stay saved in your browser and fire once when crossed, so you can re-arm them cleanly anytime.
            </p>
          </form>
        </section>

        {/* Right: Active Alerts & Notification Log */}
        <section aria-label="Tracked alerts and history" className="space-y-6 lg:col-span-7">
          <div className="cc-panel rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E293B] pb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
                  Tracked alerts ({alerts.length})
                </h2>
                <p className="mt-0.5 font-mono text-xs text-[#64748B] tabular-nums">
                  {lastCheckedAt
                    ? `Last price check: ${new Date(lastCheckedAt).toLocaleTimeString('en-US', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                        hour12: false,
                      })}`
                    : 'Waiting for initial check'}
                </p>
              </div>

              <div
                role="group"
                aria-label="Filter alerts"
                className="cc-panel-inset flex items-center gap-1 rounded-xl p-1"
              >
                {(['all', 'armed', 'inactive'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`cc-pressable min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-medium capitalize whitespace-nowrap cursor-pointer ${
                      filter === f
                        ? 'bg-[#1E293B] text-[#F8FAFC] shadow-sm'
                        : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                    }`}
                  >
                    {f === 'inactive' ? 'Triggered / Paused' : f}
                  </button>
                ))}
              </div>
            </div>

            {filteredAlerts.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-[#CBD5E1]">
                  {alerts.length === 0
                    ? 'No price alerts created yet.'
                    : 'No alerts match this filter.'}
                </p>
                <p className="mt-1 text-xs text-[#94A3B8]">
                  Use the form on the left to set a custom high or low trigger for US stocks, Indian NSE stocks, or crypto.
                </p>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-[#1E293B]">
                {filteredAlerts.map((alert, idx) => {
                  const meta = getMarketMeta(alert.symbol, customMarkets);
                  const q = quotes[alert.symbol];
                  const current = q?.price ?? null;

                  const highDist =
                    current && alert.highPrice
                      ? (((alert.highPrice - current) / current) * 100).toFixed(2)
                      : null;
                  const lowDist =
                    current && alert.lowPrice
                      ? (((alert.lowPrice - current) / current) * 100).toFixed(2)
                      : null;

                  return (
                    <div
                      key={alert.id}
                      style={{ '--cc-delay': `${Math.min(idx, 10) * 30}ms` } as CSSProperties}
                      className="cc-card-enter flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-display text-base font-bold text-[#F8FAFC]">
                            {meta.shortLabel}
                          </span>
                          <span className="text-xs text-[#64748B]">
                            {meta.marketRegion}
                          </span>
                          <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                            {current ? `Live ${formatMarketPrice(current, meta.currency)}` : 'Price pending'}
                          </span>
                          {alert.enabled ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#166534] bg-[#14532D]/50 px-2 py-0.5 text-[11px] font-semibold text-[#86EFAC]">
                              <BellRing className="h-3 w-3" aria-hidden="true" />
                              <span>Armed</span>
                            </span>
                          ) : alert.lastTriggeredAt ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#78350F] bg-[#78350F]/40 px-2 py-0.5 text-[11px] font-semibold text-[#FCD34D]">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              <span>Triggered</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#334155] bg-[#1E293B]/60 px-2 py-0.5 text-[11px] font-semibold text-[#CBD5E1]">
                              <PauseCircle className="h-3 w-3" aria-hidden="true" />
                              <span>Paused</span>
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums">
                          {alert.highPrice !== null && (
                            <span className="inline-flex items-center gap-1 text-[#38BDF8]">
                              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                High {formatMarketPrice(alert.highPrice, meta.currency)}
                                {highDist !== null ? ` (${Number(highDist) >= 0 ? '+' : ''}${highDist}%)` : ''}
                              </span>
                            </span>
                          )}
                          {alert.lowPrice !== null && (
                            <span className="inline-flex items-center gap-1 text-[#F59E0B]">
                              <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                Low {formatMarketPrice(alert.lowPrice, meta.currency)}
                                {lowDist !== null ? ` (${Number(lowDist) >= 0 ? '+' : ''}${lowDist}%)` : ''}
                              </span>
                            </span>
                          )}
                        </div>

                        {alert.note && (
                          <p className="text-xs text-[#94A3B8]">{alert.note}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleAlertEnabled(alert.id)}
                          className="cc-panel-inset cc-pressable min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#4ADE80] hover:text-[#F8FAFC] whitespace-nowrap cursor-pointer"
                        >
                          {alert.enabled ? 'Pause' : alert.lastTriggeredAt ? 'Re-arm' : 'Resume'}
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenChart(alert.symbol)}
                          aria-label={`Open live chart for ${meta.shortLabel}`}
                          className="cc-panel-inset cc-pressable inline-flex min-h-[36px] items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#334663] hover:text-[#F8FAFC] whitespace-nowrap cursor-pointer"
                        >
                          <CandlestickChart className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Chart</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteAlert(alert.id)}
                          aria-label={`Delete alert for ${meta.shortLabel}`}
                          className="cc-panel-inset cc-pressable inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#94A3B8] hover:border-[#7F1D1D] hover:text-[#FCA5A5] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="cc-panel rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E293B] pb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
                  Triggered notifications ({notifications.length})
                </h2>
                <p className="mt-0.5 text-xs text-[#94A3B8]">
                  {unreadCount > 0 ? `${unreadCount} unread alert notifications` : 'All notifications caught up'}
                </p>
              </div>

              {notifications.length > 0 && (
                <div className="flex items-center gap-2">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllNotificationsRead}
                      className="cc-panel-inset cc-pressable min-h-[34px] rounded-lg px-3 py-1 text-xs font-medium text-[#CBD5E1] hover:border-[#4ADE80] cursor-pointer"
                    >
                      Mark Read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClearNotifications}
                    className="cc-panel-inset cc-pressable min-h-[34px] rounded-lg px-3 py-1 text-xs font-medium text-[#94A3B8] hover:border-[#7F1D1D] hover:text-[#FCA5A5] cursor-pointer"
                  >
                    Clear History
                  </button>
                </div>
              )}
            </div>

            {notifications.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#94A3B8]">
                When a tracked symbol crosses your High or Low price trigger, it will be logged here.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[#1E293B]">
                {notifications.map((item, idx) => {
                  const meta = getMarketMeta(item.symbol, customMarkets);
                  return (
                    <div
                      key={item.id}
                      style={{ '--cc-delay': `${Math.min(idx, 10) * 28}ms` } as CSSProperties}
                      className="cc-card-enter flex flex-col justify-between gap-2 py-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-sm font-semibold text-[#F8FAFC]">
                            {meta.shortLabel}
                          </span>
                          <span className="text-xs text-[#CBD5E1]">
                            {item.side === 'high' ? 'crossed above' : 'dropped below'}{' '}
                            <span className="font-mono font-semibold tabular-nums text-[#F8FAFC]">
                              {formatMarketPrice(item.targetPrice, meta.currency)}
                            </span>
                          </span>
                          <span className="font-mono text-xs text-[#4ADE80] tabular-nums">
                            (Hit {formatMarketPrice(item.triggeredPrice, meta.currency)})
                          </span>
                        </div>
                        {item.note && (
                          <p className="text-xs text-[#94A3B8]">{item.note}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                          {new Date(item.triggeredAt).toLocaleString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          })}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenChart(item.symbol)}
                          className="cc-pressable text-xs font-medium text-[#4ADE80] hover:text-[#86EFAC] cursor-pointer"
                        >
                          View chart
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
