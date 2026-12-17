interface CandleBar {
  open: number;
  high: number;
  low: number;
  close: number;
}

const BULLISH_BOUNCE_CANDLES: CandleBar[] = [
  { open: 148, high: 150, low: 143, close: 144 },
  { open: 144, high: 145, low: 138, close: 139 },
  { open: 139, high: 140, low: 133, close: 134 },
  { open: 134, high: 136, low: 129, close: 131 },
  { open: 131, high: 132, low: 125, close: 127 },
  { open: 127, high: 128, low: 121, close: 123 },
  { open: 123, high: 124, low: 118, close: 120 },
  // Hammer at support zone ~116-118
  { open: 120, high: 121, low: 112, close: 120.5 },
  // Small red hesitation
  { open: 120.5, high: 122, low: 118.5, close: 119.5 },
  // Bullish engulfing candle
  { open: 119, high: 127.5, low: 118.5, close: 127 },
  { open: 127, high: 132, low: 126, close: 131.5 },
  { open: 131.5, high: 137, low: 130, close: 136 },
  { open: 136, high: 141, low: 135, close: 140 },
];

const BEARISH_REVERSAL_CANDLES: CandleBar[] = [
  { open: 116, high: 121, low: 115, close: 120 },
  { open: 120, high: 126, low: 119, close: 125 },
  { open: 125, high: 130, low: 124, close: 129 },
  { open: 129, high: 135, low: 128, close: 134 },
  { open: 134, high: 140, low: 133, close: 139 },
  { open: 139, high: 144, low: 138, close: 143 },
  // Shooting star at resistance ~149
  { open: 143, high: 151.5, low: 142, close: 143.5 },
  // Evening star sequence
  { open: 143.5, high: 145, low: 142, close: 142.8 },
  { open: 142.5, high: 143, low: 135, close: 136 },
  { open: 136, high: 137, low: 130, close: 131 },
  { open: 131, high: 132, low: 125, close: 126 },
  { open: 126, high: 127, low: 121, close: 122 },
];

export type SampleChartKind = 'bullish-bounce' | 'bearish-reversal';

export async function generateSampleChartFile(kind: SampleChartKind): Promise<File> {
  const width = 960;
  const height = 540;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Could not initialize canvas for sample chart.');
  }

  const candles = kind === 'bullish-bounce' ? BULLISH_BOUNCE_CANDLES : BEARISH_REVERSAL_CANDLES;
  const title =
    kind === 'bullish-bounce'
      ? 'SAMPLE CHART A · 1D CANDLESTICKS (DEMO)'
      : 'SAMPLE CHART B · 1D CANDLESTICKS (DEMO)';

  // Background
  ctx.fillStyle = '#0B111B';
  ctx.fillRect(0, 0, width, height);

  const padLeft = 56;
  const padRight = 84;
  const padTop = 58;
  const padBottom = 56;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const minPrice = 110;
  const maxPrice = 154;
  const priceToY = (price: number) =>
    padTop + ((maxPrice - price) / (maxPrice - minPrice)) * chartH;

  // Horizontal grid & price axis
  ctx.strokeStyle = '#1B2538';
  ctx.lineWidth = 1;
  ctx.font = '12px monospace';
  ctx.fillStyle = '#7E8BA3';
  ctx.textAlign = 'left';

  for (let p = 115; p <= 150; p += 5) {
    const y = Math.round(priceToY(p)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(width - padRight, y);
    ctx.stroke();
    ctx.fillText(`$${p}`, width - padRight + 12, y + 4);
  }

  // Highlight rough zone subtly
  if (kind === 'bullish-bounce') {
    const zTop = priceToY(121);
    const zBot = priceToY(112);
    ctx.fillStyle = 'rgba(34, 197, 94, 0.06)';
    ctx.fillRect(padLeft, zTop, chartW, zBot - zTop);
  } else {
    const zTop = priceToY(151.5);
    const zBot = priceToY(143);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.06)';
    ctx.fillRect(padLeft, zTop, chartW, zBot - zTop);
  }

  // Header label
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 13px sans-serif';
  ctx.fillText(title, padLeft, 32);

  // Candles
  const step = chartW / candles.length;
  const bodyW = Math.min(28, step * 0.55);

  candles.forEach((c, idx) => {
    const cx = padLeft + step * idx + step / 2;
    const isGreen = c.close >= c.open;
    const color = isGreen ? '#22C55E' : '#EF4444';

    const yHigh = priceToY(c.high);
    const yLow = priceToY(c.low);
    const yOpen = priceToY(c.open);
    const yClose = priceToY(c.close);

    // Wick
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, yHigh);
    ctx.lineTo(cx, yLow);
    ctx.stroke();

    // Body
    const top = Math.min(yOpen, yClose);
    const bodyH = Math.max(3, Math.abs(yClose - yOpen));
    ctx.fillStyle = color;
    ctx.fillRect(cx - bodyW / 2, top, bodyW, bodyH);
  });

  // Footer axis line
  ctx.strokeStyle = '#243147';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padLeft, height - padBottom);
  ctx.lineTo(width - padRight, height - padBottom);
  ctx.stroke();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Failed to render sample chart image.'));
    }, 'image/png');
  });

  const filename =
    kind === 'bullish-bounce' ? 'sample-bullish-bounce.png' : 'sample-bearish-reversal.png';
  return new File([blob], filename, { type: 'image/png' });
}
