import type {
  MarketCandlesResponse,
  MarketQuote,
  MarketSymbol,
  MarketSymbolMeta,
  MarketTimeframe,
  OhlcCandle,
} from '../types';
import { getMarketMeta, TRACKED_MARKETS } from '../data/markets';

function getCryptoGranularity(tf: MarketTimeframe): { granularity: number; maxCandles: number } {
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

function formatLabelInZone(
  unixSec: number,
  tf: MarketTimeframe,
  timeZone: 'UTC' | 'Asia/Kolkata'
): string {
  const date = new Date(unixSec * 1000);
  if (tf === '5y_range') {
    return date.toLocaleDateString('en-US', { timeZone, month: 'short', year: '2-digit' });
  }
  if (tf === '1mo_range' || tf === '3mo_range' || tf === '1y_range') {
    return date.toLocaleDateString('en-US', { timeZone, month: 'short', day: 'numeric' });
  }
  if (tf === '1h' || tf === '1w_range') {
    return date.toLocaleString('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      hour12: false,
    });
  }
  return date.toLocaleTimeString('en-US', {
    timeZone,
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

  const { granularity, maxCandles } = getCryptoGranularity(timeframe);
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
      label: formatLabelInZone(Number(r[0]), timeframe, 'UTC'),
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

function getIndiaMcResolution(tf: MarketTimeframe): {
  resolution: string;
  lookbackSec: number;
  maxCandles: number;
} {
  switch (tf) {
    case '1m':
      return { resolution: '1', lookbackSec: 2 * 86400, maxCandles: 60 };
    case '5m':
      return { resolution: '5', lookbackSec: 5 * 86400, maxCandles: 60 };
    case '15m':
      return { resolution: '15', lookbackSec: 7 * 86400, maxCandles: 60 };
    case '1h':
      return { resolution: '60', lookbackSec: 30 * 86400, maxCandles: 60 };
    case '1w_range':
      return { resolution: '30', lookbackSec: 7 * 86400, maxCandles: 168 };
    case '1mo_range':
      return { resolution: 'D', lookbackSec: 45 * 86400, maxCandles: 35 };
    case '3mo_range':
      return { resolution: 'D', lookbackSec: 110 * 86400, maxCandles: 95 };
    case '1y_range':
      return { resolution: 'W', lookbackSec: 390 * 86400, maxCandles: 56 };
    case '5y_range':
      return { resolution: 'M', lookbackSec: 1900 * 86400, maxCandles: 65 };
  }
}

export async function fetchDirectIndiaStockCandles(
  symbol: string,
  timeframe: MarketTimeframe
): Promise<MarketCandlesResponse | null> {
  const upper = symbol.trim().toUpperCase();
  const isNifty = upper === '^NSEI';
  if (!isNifty && !upper.endsWith('.NS')) {
    return null;
  }

  const { resolution, lookbackSec, maxCandles } = getIndiaMcResolution(timeframe);
  const toSec = Math.floor(Date.now() / 1000);
  const fromSec = toSec - lookbackSec;
  const mcSymbol = isNifty ? 'in%3BNSX' : encodeURIComponent(upper.replace(/\.NS$/, ''));
  const kind = isNifty ? 'index' : 'stock';
  const url = `https://priceapi.moneycontrol.com/techCharts/indianMarket/${kind}/history?symbol=${mcSymbol}&resolution=${encodeURIComponent(
    resolution
  )}&from=${fromSec}&to=${toSec}&countback=${maxCandles}`;

  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) return null;

  const json = (await res.json()) as {
    s?: string;
    t?: number[];
    o?: number[];
    h?: number[];
    l?: number[];
    c?: number[];
    v?: number[];
  };

  if (json.s !== 'ok' || !Array.isArray(json.t) || json.t.length === 0) {
    return null;
  }

  const candles: OhlcCandle[] = [];
  for (let i = 0; i < json.t.length; i++) {
    const ts = json.t[i];
    const open = json.o?.[i];
    const high = json.h?.[i];
    const low = json.l?.[i];
    const close = json.c?.[i];
    const vol = json.v?.[i] ?? 0;
    if (
      typeof ts === 'number' &&
      typeof open === 'number' &&
      typeof high === 'number' &&
      typeof low === 'number' &&
      typeof close === 'number' &&
      Number.isFinite(open) &&
      Number.isFinite(close) &&
      high >= low
    ) {
      candles.push({
        timestamp: ts,
        label: formatLabelInZone(ts, timeframe, 'Asia/Kolkata'),
        open: Number(open.toFixed(2)),
        high: Number(high.toFixed(2)),
        low: Number(low.toFixed(2)),
        close: Number(close.toFixed(2)),
        volume: typeof vol === 'number' && Number.isFinite(vol) && vol > 0 ? vol : 0,
      });
    }
  }

  const recent = candles.slice(-maxCandles);
  if (recent.length === 0) return null;

  const meta = getMarketMeta(upper);
  const firstOpen = recent[0].open;
  const lastClose = recent[recent.length - 1].close;
  const changePercent = firstOpen > 0 ? ((lastClose - firstOpen) / firstOpen) * 100 : 0;

  return {
    symbol: upper,
    name: meta.name,
    assetType: 'Stock',
    marketRegion: 'India',
    timeframe,
    currency: 'INR',
    exchangeLabel: 'NSE India',
    lastPrice: lastClose,
    previousClose: recent.length >= 2 ? recent[recent.length - 2].close : firstOpen,
    sessionOpen: firstOpen,
    dayHigh: Math.max(...recent.map((c) => c.high)),
    dayLow: Math.min(...recent.map((c) => c.low)),
    changePercent: Number(changePercent.toFixed(2)),
    updatedAt: new Date().toISOString(),
    source: 'NSE India (Moneycontrol)',
    candles: recent,
  };
}

function formatUsLabel(unixSec: number, tf: MarketTimeframe): string {
  const date = new Date(unixSec * 1000);
  const timeZone = 'America/New_York';
  if (tf === '5y_range') {
    return date.toLocaleDateString('en-US', { timeZone, month: 'short', year: '2-digit' });
  }
  if (tf === '1mo_range' || tf === '3mo_range' || tf === '1y_range') {
    return date.toLocaleDateString('en-US', { timeZone, month: 'short', day: 'numeric' });
  }
  if (tf === '1h' || tf === '1w_range') {
    return date.toLocaleString('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      hour12: false,
    });
  }
  return date.toLocaleTimeString('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function getCnbcPeriod(tf: MarketTimeframe): { period: string; maxCandles: number } {
  switch (tf) {
    case '1m':
    case '5m':
      return { period: '1D', maxCandles: 60 };
    case '15m':
    case '1h':
      return { period: '5D', maxCandles: 60 };
    case '1w_range':
      return { period: '5D', maxCandles: 168 };
    case '1mo_range':
      return { period: '1M', maxCandles: 35 };
    case '3mo_range':
      return { period: '3M', maxCandles: 95 };
    case '1y_range':
      return { period: '1Y', maxCandles: 56 };
    case '5y_range':
      return { period: '5Y', maxCandles: 65 };
  }
}

export async function fetchDirectUsStockCandles(
  symbol: string,
  timeframe: MarketTimeframe
): Promise<MarketCandlesResponse | null> {
  const upper = symbol.trim().toUpperCase();
  if (upper.endsWith('-USD') || upper.endsWith('.NS') || upper.endsWith('.BO') || upper.startsWith('^')) {
    return null;
  }

  const { period, maxCandles } = getCnbcPeriod(timeframe);
  const url = `https://ts-api.cnbc.com/harmony/app/charts/${period}.json?symbol=${encodeURIComponent(
    upper
  )}`;

  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) return null;

  const json = (await res.json()) as {
    barData?: {
      companyName?: string;
      exchange?: { name?: string } | null;
      priceBars?: Array<{
        open?: string | number;
        high?: string | number;
        low?: string | number;
        close?: string | number;
        volume?: number;
        tradeTimeinMills?: number;
      }>;
    };
  };

  const bars = json.barData?.priceBars ?? [];
  if (bars.length === 0) return null;

  const candles: OhlcCandle[] = [];
  for (const bar of bars) {
    const tsMs = bar.tradeTimeinMills;
    const open = Number(bar.open);
    const high = Number(bar.high);
    const low = Number(bar.low);
    const close = Number(bar.close);
    const vol = typeof bar.volume === 'number' && Number.isFinite(bar.volume) ? bar.volume : 0;

    if (
      typeof tsMs === 'number' &&
      Number.isFinite(tsMs) &&
      Number.isFinite(open) &&
      Number.isFinite(high) &&
      Number.isFinite(low) &&
      Number.isFinite(close) &&
      high >= low
    ) {
      const tsSec = Math.floor(tsMs / 1000);
      candles.push({
        timestamp: tsSec,
        label: formatUsLabel(tsSec, timeframe),
        open: Number(open.toFixed(2)),
        high: Number(high.toFixed(2)),
        low: Number(low.toFixed(2)),
        close: Number(close.toFixed(2)),
        volume: vol > 0 ? vol : 0,
      });
    }
  }

  const recent = candles.slice(-maxCandles);
  if (recent.length === 0) return null;

  const meta = getMarketMeta(upper);
  const firstOpen = recent[0].open;
  const lastClose = recent[recent.length - 1].close;
  const changePercent = firstOpen > 0 ? ((lastClose - firstOpen) / firstOpen) * 100 : 0;
  const exchangeName = json.barData?.exchange?.name || meta.exchangeLabel;

  return {
    symbol: upper,
    name: meta.name !== upper ? meta.name : json.barData?.companyName || upper,
    assetType: 'Stock',
    marketRegion: 'US',
    timeframe,
    currency: 'USD',
    exchangeLabel: exchangeName,
    lastPrice: lastClose,
    previousClose: recent.length >= 2 ? recent[recent.length - 2].close : firstOpen,
    sessionOpen: firstOpen,
    dayHigh: Math.max(...recent.map((c) => c.high)),
    dayLow: Math.min(...recent.map((c) => c.low)),
    changePercent: Number(changePercent.toFixed(2)),
    updatedAt: new Date().toISOString(),
    source: `${exchangeName} (CNBC)`,
    candles: recent,
  };
}

export async function fetchDirectMarketCandles(
  symbol: string,
  timeframe: MarketTimeframe
): Promise<MarketCandlesResponse | null> {
  const upper = symbol.trim().toUpperCase();
  if (upper.endsWith('-USD')) {
    return fetchDirectCryptoCandles(upper, timeframe);
  }
  if (upper === '^NSEI' || upper.endsWith('.NS')) {
    return fetchDirectIndiaStockCandles(upper, timeframe);
  }
  return fetchDirectUsStockCandles(upper, timeframe);
}

export async function fetchDirectQuotesFallback(
  symbols: string[]
): Promise<Partial<Record<MarketSymbol, MarketQuote>>> {
  const quotes: Partial<Record<MarketSymbol, MarketQuote>> = {};
  const tasks = symbols.slice(0, 15).map(async (sym) => {
    const upper = sym.toUpperCase();
    try {
      if (upper.endsWith('-USD')) {
        const res = await fetch(
          `https://api.exchange.coinbase.com/products/${encodeURIComponent(upper)}/ticker`,
          { headers: { Accept: 'application/json' } }
        );
        if (!res.ok) return;
        const json = (await res.json()) as { price?: string };
        const price = Number(json.price);
        if (Number.isFinite(price) && price > 0) {
          const meta = getMarketMeta(upper);
          quotes[upper] = {
            symbol: upper,
            name: meta.name,
            assetType: 'Crypto',
            marketRegion: 'Crypto',
            currency: 'USD',
            price,
            source: 'Coinbase Exchange',
            updatedAt: new Date().toISOString(),
          };
        }
      } else if (upper === '^NSEI' || upper.endsWith('.NS')) {
        const feed = await fetchDirectIndiaStockCandles(upper, '1mo_range');
        if (feed && feed.lastPrice > 0) {
          quotes[upper] = {
            symbol: upper,
            name: feed.name,
            assetType: 'Stock',
            marketRegion: 'India',
            currency: 'INR',
            price: feed.lastPrice,
            source: feed.source,
            updatedAt: feed.updatedAt,
          };
        }
      } else if (!upper.startsWith('^') && !upper.endsWith('.BO')) {
        const feed = await fetchDirectUsStockCandles(upper, '1mo_range');
        if (feed && feed.lastPrice > 0) {
          quotes[upper] = {
            symbol: upper,
            name: feed.name,
            assetType: 'Stock',
            marketRegion: 'US',
            currency: 'USD',
            price: feed.lastPrice,
            source: feed.source,
            updatedAt: feed.updatedAt,
          };
        }
      }
    } catch {
      // ignore individual quote failure
    }
  });

  await Promise.allSettled(tasks);
  return quotes;
}

export function searchMarketsFallback(query: string): MarketSymbolMeta[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return TRACKED_MARKETS.filter(
    (m) => m.symbol.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)
  );
}
