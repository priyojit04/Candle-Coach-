import type { MarketCandlesResponse, MarketTimeframe, OhlcCandle } from '../types';
import { getMarketMeta } from '../data/markets';

function getGranularity(tf: MarketTimeframe): { granularity: number; maxCandles: number } {
  switch (tf) {
    case '1m':
      return { granularity: 60, maxCandles: 60 };
    case '5m':
      return { granularity: 300, maxCandles: 60 };
    case '15m':
      return { granularity: 900, maxCandles: 60 };
    case '1h':
      return { granularity: 3600, maxCandles: 60 };
    case '1w_range':
      return { granularity: 3600, maxCandles: 168 };
    default:
      return { granularity: 86400, maxCandles: tf === '3mo_range' ? 95 : 35 };
  }
}

function formatCryptoLabel(unixSec: number, tf: MarketTimeframe): string {
  const date = new Date(unixSec * 1000);
  if (tf === '5y_range') {
    return date.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', year: '2-digit' });
  }
  if (tf === '1mo_range' || tf === '3mo_range' || tf === '1y_range') {
    return date.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  }
  if (tf === '1h' || tf === '1w_range') {
    return date.toLocaleString('en-US', {
      timeZone: 'UTC',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      hour12: false,
    });
  }
  return date.toLocaleTimeString('en-US', {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export async function fetchDirectCryptoCandles(
  symbol: string,
  timeframe: MarketTimeframe
): Promise<MarketCandlesResponse | null> {
  const upper = symbol.trim().toUpperCase();
  if (!upper.endsWith('-USD')) return null;

  const { granularity, maxCandles } = getGranularity(timeframe);
  const candlesUrl = `https://api.exchange.coinbase.com/products/${encodeURIComponent(
    upper
  )}/candles?granularity=${granularity}`;
  const tickerUrl = `https://api.exchange.coinbase.com/products/${encodeURIComponent(upper)}/ticker`;

  const [res, tickerRes] = await Promise.all([
    fetch(candlesUrl, { headers: { Accept: 'application/json' } }),
    fetch(tickerUrl, { headers: { Accept: 'application/json' } }).catch(() => null),
  ]);

  if (!res.ok) return null;
  const rows = (await res.json()) as unknown;
  if (!Array.isArray(rows) || rows.length === 0) return null;

  const candles: OhlcCandle[] = rows
    .slice(0, maxCandles)
    .reverse()
    .filter((r): r is number[] => Array.isArray(r) && r.length >= 6)
    .map((r) => ({
      timestamp: Number(r[0]),
      label: formatCryptoLabel(Number(r[0]), timeframe),
      low: Number(r[1]),
      high: Number(r[2]),
      open: Number(r[3]),
      close: Number(r[4]),
      volume: Number(r[5]),
    }))
    .filter((c) => Number.isFinite(c.open) && Number.isFinite(c.close) && c.high >= c.low);

  if (candles.length < 2) return null;

  if (tickerRes && tickerRes.ok) {
    try {
      const tickerJson = (await tickerRes.json()) as { price?: string };
      const spot = Number(tickerJson.price);
      if (Number.isFinite(spot) && spot > 0) {
        const last = candles[candles.length - 1];
        last.close = spot;
        if (spot > last.high) last.high = spot;
        if (spot < last.low) last.low = spot;
      }
    } catch {
      // ignore
    }
  }

  const meta = getMarketMeta(upper);
  const firstOpen = candles[0]?.open ?? 0;
  const lastClose = candles[candles.length - 1]?.close ?? 0;
  const changePercent = firstOpen > 0 ? ((lastClose - firstOpen) / firstOpen) * 100 : 0;

  return {
    symbol: upper,
    name: meta.name,
    assetType: 'Crypto',
    marketRegion: 'Crypto',
    timeframe,
    currency: 'USD',
    exchangeLabel: 'Coinbase',
    lastPrice: lastClose,
    previousClose: firstOpen,
    sessionOpen: firstOpen,
    dayHigh: Math.max(...candles.map((c) => c.high)),
    dayLow: Math.min(...candles.map((c) => c.low)),
    changePercent: Number(changePercent.toFixed(2)),
    updatedAt: new Date().toISOString(),
    source: 'Coinbase Exchange',
    candles,
  };
}
