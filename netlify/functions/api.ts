import { Buffer } from 'node:buffer';
import process from 'node:process';
import {
  ALLOWED_MIME_TYPES,
  analyzeChartBuffer,
  getMarketCandles,
  getMarketQuotes,
  MAX_FILE_BYTES,
  searchMarkets,
} from '../../server/marketService.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const routePath =
    url.pathname
      .replace(/^\/\.netlify\/functions\/api/, '')
      .replace(/^\/api/, '') || '/';

  if (req.method === 'GET' && routePath === '/health') {
    return jsonResponse({ ok: true });
  }

  if (req.method === 'GET' && routePath === '/market-search') {
    try {
      const q = url.searchParams.get('q') ?? '';
      const payload = await searchMarkets(q);
      return jsonResponse(payload, 200);
    } catch (error) {
      console.error('Netlify market-search error:', error);
      return jsonResponse({ error: 'Unable to search tickers right now.', results: [] }, 502);
    }
  }

  if (req.method === 'GET' && routePath === '/market-candles') {
    const result = await getMarketCandles({
      symbol: url.searchParams.get('symbol') ?? undefined,
      timeframe: url.searchParams.get('timeframe') ?? undefined,
      refresh: url.searchParams.get('refresh') === '1',
      live: url.searchParams.get('live') === '1',
    });
    return jsonResponse(result.body, result.status);
  }

  if (req.method === 'GET' && routePath === '/market-quotes') {
    try {
      const result = await getMarketQuotes({
        symbols: url.searchParams.get('symbols') ?? undefined,
        refresh: url.searchParams.get('refresh') === '1',
      });
      return jsonResponse(result.body, result.status);
    } catch (error) {
      console.error('Netlify market-quotes error:', error);
      return jsonResponse({ error: 'Unable to fetch live market quotes right now.' }, 502);
    }
  }

  if (req.method === 'POST' && routePath === '/analyze') {
    try {
      const formData = await req.formData();
      const chart = formData.get('chart');
      if (!chart || typeof chart === 'string') {
        return jsonResponse({ error: 'Please upload a chart image.' }, 400);
      }

      if (!ALLOWED_MIME_TYPES.has(chart.type)) {
        return jsonResponse({ error: 'Only PNG, JPG or WEBP images are allowed.' }, 400);
      }

      if (chart.size > MAX_FILE_BYTES) {
        return jsonResponse({ error: 'Image is too big. Maximum size is 5 MB.' }, 400);
      }

      const buffer = Buffer.from(await chart.arrayBuffer());
      const result = await analyzeChartBuffer(buffer, chart.type, process.env.GEMINI_API_KEY);
      return jsonResponse(result.body, result.status);
    } catch (error) {
      console.error('Netlify analyze error:', error);
      return jsonResponse(
        { error: 'Something went wrong while analyzing the chart. Please try again.' },
        500
      );
    }
  }

  return jsonResponse({ error: 'API endpoint not found.' }, 404);
}
