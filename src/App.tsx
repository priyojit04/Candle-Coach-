import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import type {
  AlertNotification,
  CreateAlertInput,
  MarketCandlesResponse,
  MarketQuote,
  MarketSelection,
  MarketSymbol,
  MarketSymbolMeta,
  PageId,
  PriceAlert,
} from './types';
import { TopBar } from './components/TopBar';
import { HomeView } from './components/HomeView';
import { AnalyzeView } from './components/AnalyzeView';
import { AlertsView } from './components/AlertsView';
import { LearnView } from './components/LearnView';
import { AboutView } from './components/AboutView';
import {
  getMarketMeta,
  loadCustomMarkets,
  saveCustomMarkets,
  TRACKED_MARKETS,
} from './data/markets';
import { formatMarketPrice } from './utils/liveChartSnapshot';
import { ApiResponseError, safeFetchJson } from './utils/safeFetchJson';
import { fetchDirectQuotesFallback } from './utils/clientMarketFallback';
import {
  createAlertId,
  evaluateAlertsAgainstPrices,
  loadAlerts,
  loadNotifications,
  loadSoundEnabled,
  playAlertChime,
  saveAlerts,
  saveNotifications,
  saveSoundEnabled,
  sendBrowserNotification,
} from './utils/priceAlerts';

const POLL_INTERVAL_MS = 20_000;

export default function App() {
  const [page, setPage] = useState<PageId>('home');
  const [marketSelection, setMarketSelection] = useState<MarketSelection>({
    symbol: 'BTC-USD',
    timeframe: '1h',
  });
  const [queuedLiveChart, setQueuedLiveChart] = useState<MarketCandlesResponse | null>(null);

  const [customMarkets, setCustomMarkets] = useState<MarketSymbolMeta[]>(() =>
    loadCustomMarkets()
  );
  const [alerts, setAlerts] = useState<PriceAlert[]>(() => loadAlerts());
  const [notifications, setNotifications] = useState<AlertNotification[]>(() => loadNotifications());
  const [quotes, setQuotes] = useState<Partial<Record<MarketSymbol, MarketQuote>>>({});
  const [checkingQuotes, setCheckingQuotes] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => loadSoundEnabled());
  const [toastQueue, setToastQueue] = useState<AlertNotification[]>([]);

  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;
  const customMarketsRef = useRef(customMarkets);
  customMarketsRef.current = customMarkets;
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  useEffect(() => {
    saveCustomMarkets(customMarkets);
  }, [customMarkets]);

  useEffect(() => {
    saveAlerts(alerts);
  }, [alerts]);

  useEffect(() => {
    saveNotifications(notifications);
  }, [notifications]);

  useEffect(() => {
    saveSoundEnabled(soundEnabled);
  }, [soundEnabled]);

  const navigate = (nextPage: PageId) => {
    setPage(nextPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddCustomMarket = useCallback((meta: MarketSymbolMeta) => {
    const upper = meta.symbol.trim().toUpperCase();
    if (!upper) return;
    const isPreset = TRACKED_MARKETS.some((m) => m.symbol.toUpperCase() === upper);
    if (isPreset) return;

    setCustomMarkets((prev) => {
      const idx = prev.findIndex((m) => m.symbol.toUpperCase() === upper);
      const normalized: MarketSymbolMeta = { ...meta, symbol: upper, isCustom: true };
      if (idx >= 0) {
        const existing = prev[idx];
        if (
          existing.name === normalized.name &&
          existing.currency === normalized.currency &&
          existing.exchangeLabel === normalized.exchangeLabel
        ) {
          return prev;
        }
        const copy = [...prev];
        copy[idx] = normalized;
        return copy;
      }
      return [normalized, ...prev].slice(0, 24);
    });
  }, []);

  const handleRemoveCustomMarket = useCallback((symbol: MarketSymbol) => {
    const upper = symbol.toUpperCase();
    setCustomMarkets((prev) => prev.filter((m) => m.symbol.toUpperCase() !== upper));
    setMarketSelection((prev) =>
      prev.symbol.toUpperCase() === upper
        ? { symbol: 'AAPL', timeframe: prev.timeframe }
        : prev
    );
  }, []);

  const applyPriceEvaluation = useCallback(
    (priceMap: Partial<Record<MarketSymbol, number>>) => {
      const currentAlerts = alertsRef.current;
      if (currentAlerts.length === 0) return;

      const { updatedAlerts, triggeredNotifications } = evaluateAlertsAgainstPrices(
        currentAlerts,
        priceMap
      );

      if (triggeredNotifications.length > 0) {
        setAlerts(updatedAlerts);
        setNotifications((prev) => [...triggeredNotifications, ...prev].slice(0, 50));
        setToastQueue((prev) => [...triggeredNotifications, ...prev].slice(0, 3));

        if (soundRef.current) {
          playAlertChime();
        }
        triggeredNotifications.forEach((n) => sendBrowserNotification(n));
      }
    },
    []
  );

  const checkLiveQuotes = useCallback(
    async (forceRefresh = false) => {
      setCheckingQuotes(true);
      try {
        const symbolSet = new Set<string>(TRACKED_MARKETS.map((m) => m.symbol));
        for (const cm of customMarketsRef.current) {
          symbolSet.add(cm.symbol);
        }
        for (const al of alertsRef.current) {
          symbolSet.add(al.symbol);
        }

        const params = new URLSearchParams();
        params.set('symbols', Array.from(symbolSet).slice(0, 30).join(','));
        if (forceRefresh) params.set('refresh', '1');

        let resolvedQuotes: Partial<Record<MarketSymbol, MarketQuote>> | undefined;
        let resolvedCheckedAt: string | undefined;

        try {
          const json = await safeFetchJson<{
            quotes?: Partial<Record<MarketSymbol, MarketQuote>>;
            checkedAt?: string;
          }>(`/api/market-quotes?${params.toString()}`, { retryOnHtml: false });
          resolvedQuotes = json.quotes;
          resolvedCheckedAt = json.checkedAt;
        } catch (err) {
          if (err instanceof ApiResponseError && err.isHtml) {
            resolvedQuotes = await fetchDirectQuotesFallback(Array.from(symbolSet));
            resolvedCheckedAt = new Date().toISOString();
          } else {
            throw err;
          }
        }

        if (resolvedQuotes) {
          setQuotes((prev) => ({ ...prev, ...resolvedQuotes }));
          setLastCheckedAt(resolvedCheckedAt ?? new Date().toISOString());

          const priceMap: Partial<Record<MarketSymbol, number>> = {};
          for (const [sym, q] of Object.entries(resolvedQuotes)) {
            if (q && typeof q.price === 'number') {
              priceMap[sym as MarketSymbol] = q.price;
            }
          }
          applyPriceEvaluation(priceMap);
        }
      } catch {
        // Silent background poll retry next cycle
      } finally {
        setCheckingQuotes(false);
      }
    },
    [applyPriceEvaluation]
  );

  const hasArmedAlerts = useMemo(() => alerts.some((a) => a.enabled), [alerts]);

  // Fetch initial quotes on Alerts page or whenever armed alerts exist, and poll every 20s while armed
  useEffect(() => {
    if (page === 'alerts' || hasArmedAlerts) {
      void checkLiveQuotes(false);
    }
  }, [page, hasArmedAlerts, customMarkets.length, checkLiveQuotes]);

  useEffect(() => {
    if (!hasArmedAlerts && page !== 'alerts') return;
    const timer = window.setInterval(() => {
      void checkLiveQuotes(true);
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [hasArmedAlerts, page, checkLiveQuotes]);

  const handlePriceObserved = useCallback(
    (symbol: MarketSymbol, price: number) => {
      const meta = getMarketMeta(symbol, customMarketsRef.current);
      setQuotes((prev) => {
        const existing = prev[symbol];
        return {
          ...prev,
          [symbol]: {
            symbol,
            name: existing?.name ?? meta.name,
            assetType: existing?.assetType ?? meta.assetType,
            marketRegion: existing?.marketRegion ?? meta.marketRegion,
            currency: existing?.currency ?? meta.currency,
            price,
            source: existing?.source ?? meta.exchangeLabel,
            updatedAt: new Date().toISOString(),
          },
        };
      });
      applyPriceEvaluation({ [symbol]: price });
    },
    [applyPriceEvaluation]
  );

  const handleCreateAlert = useCallback(
    (input: CreateAlertInput) => {
      const nextAlert: PriceAlert = {
        id: createAlertId(),
        symbol: input.symbol,
        highPrice: input.highPrice,
        lowPrice: input.lowPrice,
        note: input.note ?? '',
        enabled: true,
        createdAt: new Date().toISOString(),
        lastTriggeredAt: null,
        lastTriggeredSide: null,
        lastTriggeredPrice: null,
      };
      setAlerts((prev) => [nextAlert, ...prev]);
    },
    []
  );

  const handleToggleAlertEnabled = (id: string) => {
    setAlerts((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        if (!a.enabled) {
          return {
            ...a,
            enabled: true,
            lastTriggeredAt: null,
            lastTriggeredSide: null,
            lastTriggeredPrice: null,
          };
        }
        return { ...a, enabled: false };
      })
    );
  };

  const handleDeleteAlert = (id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  };

  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleClearNotifications = () => {
    setNotifications([]);
    setToastQueue([]);
  };

  const handleAnalyzeFromHome = (payload: MarketCandlesResponse) => {
    setMarketSelection({ symbol: payload.symbol, timeframe: payload.timeframe });
    setQueuedLiveChart(payload);
    navigate('analyze');
  };

  const handleOpenChartForSymbol = (sym: MarketSymbol) => {
    setMarketSelection((prev) => ({ symbol: sym, timeframe: prev.timeframe }));
    navigate('home');
  };

  const unreadAlertsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  return (
    <div className="flex min-h-screen flex-col text-[#E6ECF5]">
      <TopBar
        activePage={page}
        onNavigate={navigate}
        unreadAlertsCount={unreadAlertsCount}
      />

      <main className="mx-auto w-full max-w-[1160px] flex-1 px-6 py-10 sm:py-12">
        <div key={page} className="cc-view-enter">
          {page === 'home' && (
            <HomeView
              onNavigate={navigate}
              marketSelection={marketSelection}
              onMarketSelectionChange={setMarketSelection}
              onAnalyzeLiveChart={handleAnalyzeFromHome}
              alerts={alerts}
              onCreateAlert={handleCreateAlert}
              onPriceObserved={handlePriceObserved}
              customMarkets={customMarkets}
              onAddCustomMarket={handleAddCustomMarket}
              onRemoveCustomMarket={handleRemoveCustomMarket}
            />
          )}
          {page === 'analyze' && (
            <AnalyzeView
              onNavigate={navigate}
              marketSelection={marketSelection}
              onMarketSelectionChange={setMarketSelection}
              queuedLiveChart={queuedLiveChart}
              onConsumeQueuedLiveChart={() => setQueuedLiveChart(null)}
              alerts={alerts}
              onCreateAlert={handleCreateAlert}
              onPriceObserved={handlePriceObserved}
              customMarkets={customMarkets}
              onAddCustomMarket={handleAddCustomMarket}
              onRemoveCustomMarket={handleRemoveCustomMarket}
            />
          )}
          {page === 'alerts' && (
            <AlertsView
              alerts={alerts}
              notifications={notifications}
              quotes={quotes}
              checkingQuotes={checkingQuotes}
              lastCheckedAt={lastCheckedAt}
              soundEnabled={soundEnabled}
              onToggleSound={() => setSoundEnabled((prev) => !prev)}
              onCheckNow={() => void checkLiveQuotes(true)}
              onCreateAlert={handleCreateAlert}
              onToggleAlertEnabled={handleToggleAlertEnabled}
              onDeleteAlert={handleDeleteAlert}
              onMarkAllNotificationsRead={handleMarkAllRead}
              onClearNotifications={handleClearNotifications}
              onOpenChart={handleOpenChartForSymbol}
              customMarkets={customMarkets}
              onAddCustomMarket={handleAddCustomMarket}
              onRemoveCustomMarket={handleRemoveCustomMarket}
            />
          )}
          {page === 'learn' && <LearnView onNavigate={navigate} />}
          {page === 'about' && <AboutView onNavigate={navigate} />}
        </div>
      </main>

      {/* Non-blocking Triggered Alert Notifications */}
      {toastQueue.length > 0 && (
        <aside
          aria-label="Triggered price alert notifications"
          className="fixed bottom-4 right-4 z-40 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2.5"
        >
          {toastQueue.slice(0, 2).map((toast) => {
            const meta = getMarketMeta(toast.symbol, customMarkets);
            return (
              <div
                key={toast.id}
                role="status"
                className="cc-toast-in cc-panel rounded-2xl border-[#F59E0B]/55 bg-[#101827]/95 p-4 shadow-2xl backdrop-blur-xl"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" aria-hidden="true" />
                    <div>
                      <p className="font-display text-sm font-semibold text-[#F8FAFC]">
                        {meta.shortLabel} Price Trigger Hit
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#CBD5E1]">
                        {toast.side === 'high' ? 'Rose above' : 'Dropped below'}{' '}
                        <span className="font-mono font-semibold tabular-nums">
                          {formatMarketPrice(toast.targetPrice, meta.currency)}
                        </span>{' '}
                        (now{' '}
                        <span className="font-mono font-semibold text-[#4ADE80] tabular-nums">
                          {formatMarketPrice(toast.triggeredPrice, meta.currency)}
                        </span>
                        ).
                      </p>
                    <div className="mt-2.5 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setToastQueue((prev) => prev.filter((t) => t.id !== toast.id));
                          handleMarkAllRead();
                          navigate('alerts');
                        }}
                        className="cc-pressable text-xs font-semibold text-[#4ADE80] hover:text-[#86EFAC] cursor-pointer"
                      >
                        Open Alerts
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setToastQueue((prev) => prev.filter((t) => t.id !== toast.id))
                        }
                        className="cc-pressable text-xs text-[#94A3B8] hover:text-[#F8FAFC] cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close notification"
                  onClick={() =>
                    setToastQueue((prev) => prev.filter((t) => t.id !== toast.id))
                  }
                  className="cc-pressable text-[#64748B] hover:text-[#F8FAFC] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            );
          })}
        </aside>
      )}

      <footer className="border-t border-[#1E293B]/80 bg-[#080D16]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1160px] flex-col items-start justify-between gap-4 px-6 py-6 text-xs text-[#64748B] sm:flex-row sm:items-center">
          <p>Candle Coach · Candlestick learning tool · Not financial advice</p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => navigate('analyze')}
              className="cc-pressable hover:text-[#CBD5E1] cursor-pointer"
            >
              Analyze
            </button>
            <button
              type="button"
              onClick={() => navigate('alerts')}
              className="cc-pressable hover:text-[#CBD5E1] cursor-pointer"
            >
              Alerts
            </button>
            <button
              type="button"
              onClick={() => navigate('learn')}
              className="cc-pressable hover:text-[#CBD5E1] cursor-pointer"
            >
              Learn
            </button>
            <button
              type="button"
              onClick={() => navigate('about')}
              className="cc-pressable hover:text-[#CBD5E1] cursor-pointer"
            >
              About &amp; Disclaimer
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
