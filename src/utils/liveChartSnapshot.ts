import type { MarketCandlesResponse, MarketCurrency, OhlcCandle } from '../types';
import { formatTimeframeBadge } from './marketHours';

export function formatMarketPrice(price: number, currency: MarketCurrency = 'USD'): string {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  if (!Number.isFinite(price)) {
    return currency === 'INR' ? '₹0.00' : '$0.00';
  }
  if (price >= 1000) {
    return price.toLocaleString(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    });
  }
  if (price >= 1) {
    return price.toLocaleString(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  return price.toLocaleString(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

export function formatVolumeCompact(volume: number): string {
  if (!Number.isFinite(volume) || volume <= 0) return '0';
  if (volume >= 1_000_000_000) return `${(volume / 1_000_000_000).toFixed(2)}B`;
  if (volume >= 1_000_000) return `${(volume / 1_000_000).toFixed(2)}M`;
  if (volume >= 1_000) return `${(volume / 1_000).toFixed(1)}K`;
  return volume.toFixed(1);
}

export function detectBeginnerCandleNote(candles: OhlcCandle[]): {
  label: string;
  explanation: string;
} | null {
  if (candles.length < 2) return null;
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];

  const range = Math.max(0.00001, last.high - last.low);
  const body = Math.abs(last.close - last.open);
  const upperWick = last.high - Math.max(last.open, last.close);
  const lowerWick = Math.min(last.open, last.close) - last.low;

  const prevBody = Math.abs(prev.close - prev.open);
  const lastBull = last.close > last.open;
  const prevBull = prev.close > prev.open;

  if (body / range <= 0.12) {
    return {
      label: 'Latest candle looks like a Doji',
      explanation: 'Open and close finished very close together, showing buyers and sellers paused in balance.',
    };
  }

  if (lowerWick >= body * 2 && upperWick <= body * 0.6 && body > 0) {
    return {
      label: 'Latest candle shows a long lower wick (Hammer shape)',
      explanation: 'Price dipped during this candle, then buyers lifted it back near the top before it closed.',
    };
  }

  if (upperWick >= body * 2 && lowerWick <= body * 0.6 && body > 0) {
    return {
      label: 'Latest candle shows a long upper wick (Shooting star shape)',
      explanation: 'Price pushed higher during this candle, then sellers pulled it back down toward the close.',
    };
  }

  if (
    lastBull &&
    !prevBull &&
    prevBody > 0 &&
    last.open <= prev.close &&
    last.close >= prev.open &&
    body > prevBody
  ) {
    return {
      label: 'Bullish engulfing pair spotted on the last two candles',
      explanation: 'The latest green body covered the previous red body, showing stronger buying in this candle.',
    };
  }

  if (
    !lastBull &&
    prevBull &&
    prevBody > 0 &&
    last.open >= prev.close &&
    last.close <= prev.open &&
    body > prevBody
  ) {
    return {
      label: 'Bearish engulfing pair spotted on the last two candles',
      explanation: 'The latest red body covered the previous green body, showing stronger selling in this candle.',
    };
  }

  return {
    label: lastBull ? 'Latest candle closed green' : 'Latest candle closed red',
    explanation: lastBull
      ? 'Buyers finished this period higher than where it opened.'
      : 'Sellers finished this period lower than where it opened.',
  };
}

export async function renderLiveCandlesToFile(payload: MarketCandlesResponse): Promise<File> {
  const width = 960;
  const height = 540;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Could not initialize canvas for live chart snapshot.');
  }

  const candles = payload.candles;
  if (candles.length === 0) {
    throw new Error('No candles available to capture.');
  }

  ctx.fillStyle = '#0B111B';
  ctx.fillRect(0, 0, width, height);

  const padLeft = 48;
  const padRight = 112;
  const padTop = 58;
  const padBottom = 56;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  let minPrice = Infinity;
  let maxPrice = -Infinity;
  for (const c of candles) {
    if (c.low < minPrice) minPrice = c.low;
    if (c.high > maxPrice) maxPrice = c.high;
  }
  const span = Math.max(0.0001, maxPrice - minPrice);
  minPrice -= span * 0.08;
  maxPrice += span * 0.08;

  const priceToY = (price: number) =>
    padTop + ((maxPrice - price) / (maxPrice - minPrice)) * chartH;

  ctx.strokeStyle = '#1B2538';
  ctx.lineWidth = 1;
  ctx.font = '12px monospace';
  ctx.fillStyle = '#94A3B8';
  ctx.textAlign = 'left';

  const tickCount = 5;
  for (let i = 0; i <= tickCount; i++) {
    const price = minPrice + ((maxPrice - minPrice) * i) / tickCount;
    const y = Math.round(priceToY(price)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(width - padRight, y);
    ctx.stroke();
    ctx.fillText(formatMarketPrice(price, payload.currency), width - padRight + 10, y + 4);
  }

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 13px sans-serif';
  ctx.fillText(
    `${payload.symbol} (${payload.name}) · ${payload.marketRegion} · ${formatTimeframeBadge(payload.timeframe)}`,
    padLeft,
    32
  );

  const step = chartW / candles.length;
  const bodyW = Math.max(4, Math.min(18, step * 0.58));

  candles.forEach((c, idx) => {
    const cx = padLeft + step * idx + step / 2;
    const isGreen = c.close >= c.open;
    const color = isGreen ? '#22C55E' : '#EF4444';

    const yHigh = priceToY(c.high);
    const yLow = priceToY(c.low);
    const yOpen = priceToY(c.open);
    const yClose = priceToY(c.close);

    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx, yHigh);
    ctx.lineTo(cx, yLow);
    ctx.stroke();

    const top = Math.min(yOpen, yClose);
    const bodyH = Math.max(2.5, Math.abs(yClose - yOpen));
    ctx.fillStyle = color;
    ctx.fillRect(cx - bodyW / 2, top, bodyW, bodyH);
  });

  ctx.fillStyle = '#7E8BA3';
  ctx.font = '11px monospace';
  ctx.textAlign = 'center';
  const labelStep = Math.max(1, Math.floor(candles.length / 6));
  candles.forEach((c, idx) => {
    if (idx % labelStep === 0 || idx === candles.length - 1) {
      const cx = padLeft + step * idx + step / 2;
      ctx.fillText(c.label, cx, height - 26);
    }
  });

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Could not convert live chart to PNG.'));
    }, 'image/png');
  });

  const cleanSymbol = payload.symbol.toLowerCase().replace(/[^a-z0-9-]/g, '');
  return new File([blob], `live-${cleanSymbol}-${formatTimeframeBadge(payload.timeframe).toLowerCase()}.png`, {
    type: 'image/png',
  });
}
