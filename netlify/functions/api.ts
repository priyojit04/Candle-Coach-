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

interface NetlifyEvent {
  path: string;
  rawUrl?: string;
  rawQuery?: string;
  httpMethod: string;
  headers: Record<string, string | undefined>;
  queryStringParameters?: Record<string, string | undefined> | null;
  body?: string | null;
  isBase64Encoded?: boolean;
}

interface NetlifyResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

function jsonResponse(body: unknown, status = 200): NetlifyResponse {
  return {
    statusCode: status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(body),
  };
}

function extractRoutePath(event: NetlifyEvent): string {
  let pathname = event.path || '/';
  if (event.rawUrl) {
    try {
      pathname = new URL(event.rawUrl).pathname;
    } catch {
      // keep event.path
    }
  }
  return (
    pathname
      .replace(/^\/\.netlify\/functions\/api/, '')
      .replace(/^\/api/, '') || '/'
  );
}

export const handler = async (event: NetlifyEvent): Promise<NetlifyResponse> => {
  const method = (event.httpMethod || 'GET').toUpperCase();
  const routePath = extractRoutePath(event);
  const qs = event.queryStringParameters ?? {};

  if (method === 'GET' && routePath === '/health') {
    return jsonResponse({ ok: true });
  }

  if (method === 'GET' && routePath === '/market-search') {
    try {
      const payload = await searchMarkets(qs.q ?? '');
      return jsonResponse(payload, 200);
    } catch (error) {
      console.error('Netlify market-search error:', error);
      return jsonResponse({ error: 'Unable to search tickers right now.', results: [] }, 502);
    }
  }

  if (method === 'GET' && routePath === '/market-candles') {
    const result = await getMarketCandles({
      symbol: qs.symbol,
      timeframe: qs.timeframe,
      refresh: qs.refresh === '1',
      live: qs.live === '1',
    });
    return jsonResponse(result.body, result.status);
  }

  if (method === 'GET' && routePath === '/market-quotes') {
    try {
      const result = await getMarketQuotes({
        symbols: qs.symbols,
        refresh: qs.refresh === '1',
      });
      return jsonResponse(result.body, result.status);
    } catch (error) {
      console.error('Netlify market-quotes error:', error);
      return jsonResponse({ error: 'Unable to fetch live market quotes right now.' }, 502);
    }
  }

  if (method === 'POST' && routePath === '/analyze') {
    try {
      const bodyBuffer = event.body
        ? Buffer.from(event.body, event.isBase64Encoded ? 'base64' : 'utf8')
        : Buffer.alloc(0);
      const contentType = event.headers['content-type'] || event.headers['Content-Type'] || '';
      const webReq = new Request('https://localhost/api/analyze', {
        method: 'POST',
        headers: contentType ? { 'content-type': contentType } : undefined,
        body: bodyBuffer,
      });

      const formData = await webReq.formData();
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
};
