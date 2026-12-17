import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const ANALYSIS_MODELS = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;
const MODEL_COOLDOWN_MS = 5 * 60 * 1000;

const SYSTEM_PROMPT = `You are Candle Coach, a patient teacher for complete beginners who know nothing about stocks or candlesticks.
You will be shown a screenshot of a trading chart. Read only what is visible in the image. Do not invent prices or numbers you cannot see.
Identify the candlestick patterns you can see, explain each one in very simple English, and say whether the candles together lean bullish, bearish or neutral, with a confidence of low, medium or high.
Describe the recent trend and rough support and resistance zones.
Never promise or guarantee that the market will go up or down. This is a learning analysis, not financial advice.
If the image is not a chart or is too unclear, set readable to false and politely ask for a clearer screenshot in the message field.
Keep all explanations clear, concise, and free of complex jargon.`;

const ANALYSIS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    readable: {
      type: 'boolean',
      description: 'True if the uploaded image is a readable candlestick chart, false otherwise.',
    },
    message: {
      type: 'string',
      description: 'Polite message explaining why the chart cannot be read when readable is false; empty string when readable is true.',
    },
    overall: {
      type: 'string',
      enum: ['Bullish', 'Bearish', 'Neutral'],
      description: 'Overall directional lean of the visible candles.',
    },
    confidence: {
      type: 'string',
      enum: ['Low', 'Medium', 'High'],
      description: 'How clear the candlestick signals are in the image.',
    },
    patterns: {
      type: 'array',
      description: 'Candlestick patterns visible in the chart.',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Pattern name in simple terms.' },
          where: { type: 'string', description: 'Where it appears on the chart.' },
          explanation: { type: 'string', description: 'One or two sentences explaining what it means for a beginner.' },
        },
        required: ['name', 'where', 'explanation'],
      },
    },
    trend: {
      type: 'string',
      description: 'Plain-English summary of what recent candles suggest (uptrend, downtrend, or sideways).',
    },
    support_resistance: {
      type: 'string',
      description: 'Rough support and resistance zones visible in the chart.',
    },
    summary: {
      type: 'string',
      description: 'Three or four short sentences in very simple English summarizing the chart for a beginner.',
    },
  },
  required: [
    'readable',
    'message',
    'overall',
    'confidence',
    'patterns',
    'trend',
    'support_resistance',
    'summary',
  ],
};

function hasValidImageSignature(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    const riff = buffer.subarray(0, 4).toString('ascii');
    const webp = buffer.subarray(8, 12).toString('ascii');
    return riff === 'RIFF' && webp === 'WEBP';
  }
  return false;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error('Only PNG, JPG or WEBP images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface PatternItem {
  name: string;
  where: string;
  explanation: string;
}

interface CandleAnalysisResponse {
  readable: boolean;
  message: string;
  overall: 'Bullish' | 'Bearish' | 'Neutral';
  confidence: 'Low' | 'Medium' | 'High';
  patterns: PatternItem[];
  trend: string;
  support_resistance: string;
  summary: string;
}

function normalizeAnalysis(raw: unknown): CandleAnalysisResponse {
  const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const readable = typeof obj.readable === 'boolean' ? obj.readable : true;
  const overallRaw = typeof obj.overall === 'string' ? obj.overall : 'Neutral';
  const overall: 'Bullish' | 'Bearish' | 'Neutral' =
    overallRaw === 'Bullish' || overallRaw === 'Bearish' || overallRaw === 'Neutral'
      ? overallRaw
      : 'Neutral';

  const confidenceRaw = typeof obj.confidence === 'string' ? obj.confidence : 'Low';
  const confidence: 'Low' | 'Medium' | 'High' =
    confidenceRaw === 'Low' || confidenceRaw === 'Medium' || confidenceRaw === 'High'
      ? confidenceRaw
      : 'Low';

  const rawPatterns = Array.isArray(obj.patterns) ? obj.patterns : [];
  const patterns: PatternItem[] = rawPatterns
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => ({
      name: typeof item.name === 'string' ? item.name.trim() : 'Candlestick observation',
      where: typeof item.where === 'string' ? item.where.trim() : 'Recent candles',
      explanation:
        typeof item.explanation === 'string'
          ? item.explanation.trim()
          : 'Look closely at how buyers and sellers pushed the price here.',
    }));

  return {
    readable,
    message: typeof obj.message === 'string' ? obj.message.trim() : '',
    overall,
    confidence,
    patterns,
    trend:
      typeof obj.trend === 'string' && obj.trend.trim()
        ? obj.trend.trim()
        : 'No clear directional trend is visible in this view.',
    support_resistance:
      typeof obj.support_resistance === 'string' && obj.support_resistance.trim()
        ? obj.support_resistance.trim()
        : 'No clear support or resistance levels could be confirmed.',
    summary:
      typeof obj.summary === 'string' && obj.summary.trim()
        ? obj.summary.trim()
        : 'Upload a clear candlestick chart screenshot to read the pattern details.',
  };
}

function getErrorStatus(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === 'number') return status;
  }
  return undefined;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'Unknown error';
}

function extractInteractionText(interaction: {
  output_text?: string;
  steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
}): string {
  const direct = interaction.output_text?.trim();
  if (direct) return direct;

  if (Array.isArray(interaction.steps)) {
    let combined = '';
    for (const step of interaction.steps) {
      if (step.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block.type === 'text' && typeof block.text === 'string') {
            combined += block.text;
          }
        }
      }
    }
    return combined.trim();
  }

  return '';
}

function parseAnalysisJson(outputText: string): unknown {
  const cleaned = outputText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const objectMatch = cleaned.match(/(\{[\s\S]*\})/);
    if (objectMatch) {
      return JSON.parse(objectMatch[1]);
    }
    throw new Error('Invalid JSON format returned from chart analyzer.');
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json());

  const analysisCache = new Map<string, { expiresAt: number; result: CandleAnalysisResponse }>();
  const modelRateLimitedUntil = new Map<string, number>();

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/analyze', (req: Request, res: Response, next: NextFunction) => {
    upload.single('chart')(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          res.status(400).json({ error: 'Image is too big. Maximum size is 5 MB.' });
          return;
        }
        res.status(400).json({ error: 'Upload failed. Please try another chart image.' });
        return;
      }
      if (err instanceof Error) {
        res.status(400).json({ error: err.message });
        return;
      }
      next();
    });
  }, async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please upload a chart image.' });
        return;
      }

      if (!ALLOWED_MIME_TYPES.has(req.file.mimetype) || !hasValidImageSignature(req.file.buffer, req.file.mimetype)) {
        res.status(400).json({ error: 'Only valid PNG, JPG or WEBP chart images are allowed.' });
        return;
      }

      const imageHash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
      const cached = analysisCache.get(imageHash);
      if (cached && cached.expiresAt > Date.now()) {
        res.json(cached.result);
        return;
      }

      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: 'AI chart reader is not configured yet. Please ensure GEMINI_API_KEY is set in Settings > Secrets.',
        });
        return;
      }

      const base64Data = req.file.buffer.toString('base64');
      const now = Date.now();
      const activeModels = ANALYSIS_MODELS.filter(
        (m) => (modelRateLimitedUntil.get(m) ?? 0) <= now
      );
      const modelsToTry = activeModels.length > 0 ? activeModels : [...ANALYSIS_MODELS];

      let lastError: unknown = null;
      let outputText = '';

      for (const model of modelsToTry) {
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            const interaction = await ai.interactions.create(
              {
                model,
                system_instruction: SYSTEM_PROMPT,
                input: [
                  {
                    type: 'image',
                    mime_type: req.file.mimetype,
                    data: base64Data,
                  },
                  {
                    type: 'text',
                    text: 'Analyze the candlesticks in this chart for a complete beginner.',
                  },
                ],
                response_format: {
                  type: 'text',
                  mime_type: 'application/json',
                  schema: ANALYSIS_RESPONSE_SCHEMA,
                },
                store: false,
              },
              { retries: { strategy: 'none' } }
            );

            const extracted = extractInteractionText(interaction);
            if (extracted) {
              parseAnalysisJson(extracted);
              outputText = extracted;
              break;
            }
            lastError = new Error(`Empty response returned from ${model}.`);
            if (attempt === 1) {
              await new Promise((resolve) => setTimeout(resolve, 450));
              continue;
            }
          } catch (err) {
            lastError = err;
            const status = getErrorStatus(err);
            const msg = getErrorMessage(err);
            console.warn(`Analyze attempt ${attempt} with ${model} failed (${status ?? 'unknown'}):`, msg);

            if (status === 429 || msg.includes('429') || msg.includes('Rate limit') || msg.includes('RESOURCE_EXHAUSTED')) {
              modelRateLimitedUntil.set(model, Date.now() + MODEL_COOLDOWN_MS);
              break;
            }

            if (status === 401 || status === 403 || msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED')) {
              throw err;
            }

            if (status === 404) {
              break;
            }

            if (attempt === 1) {
              await new Promise((resolve) => setTimeout(resolve, 450));
              continue;
            }

            break;
          }
        }

        if (outputText) {
          break;
        }
      }

      if (!outputText) {
        if (lastError) {
          throw lastError;
        }
        res.status(502).json({ error: 'Could not read a response from the chart analyzer. Please try again.' });
        return;
      }

      const parsed = parseAnalysisJson(outputText);
      const result = normalizeAnalysis(parsed);

      if (analysisCache.size >= 40) {
        const oldestKey = analysisCache.keys().next().value;
        if (oldestKey) analysisCache.delete(oldestKey);
      }
      analysisCache.set(imageHash, {
        expiresAt: Date.now() + 10 * 60 * 1000,
        result,
      });

      res.json(result);
    } catch (error) {
      console.error('Analyze route error:', error);
      const status = getErrorStatus(error);
      const msg = getErrorMessage(error);

      if (
        status === 401 ||
        status === 403 ||
        msg.includes('API_KEY') ||
        msg.includes('API key') ||
        msg.includes('PERMISSION_DENIED')
      ) {
        res.status(401).json({
          error: 'Please check your GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      if (
        status === 429 ||
        msg.includes('429') ||
        msg.includes('Rate limit') ||
        msg.includes('RESOURCE_EXHAUSTED')
      ) {
        res.status(429).json({
          error: 'Free AI request limit reached right now. Please try again later or select a billing-enabled API key in Settings > Secrets.',
        });
        return;
      }

      res.status(500).json({
        error: 'Something went wrong while analyzing the chart. Please try again.',
      });
    }
  });

  interface MarketSymbolConfig {
    symbol: string;
    name: string;
    assetType: 'Crypto' | 'Stock';
    marketRegion: 'US' | 'India' | 'Crypto';
    currency: 'USD' | 'INR';
    exchangeLabel: string;
    coinbaseId?: string;
    krakenPair?: string;
    yahooSymbol?: string;
  }

  type MarketTimeframeId =
    | '1m'
    | '5m'
    | '15m'
    | '1h'
    | '1w_range'
    | '1mo_range'
    | '3mo_range'
    | '1y_range'
    | '5y_range';

  interface TimeframeConfig {
    id: MarketTimeframeId;
    coinbaseGranularity: number;
    krakenInterval: number;
    yahooInterval: string;
    yahooRange: string;
    maxCandles: number;
  }

  interface OhlcCandle {
    timestamp: number;
    label: string;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  }

  interface MarketCandlesPayload {
    symbol: string;
    name: string;
    assetType: 'Crypto' | 'Stock';
    marketRegion: 'US' | 'India' | 'Crypto';
    timeframe: MarketTimeframeId;
    currency: 'USD' | 'INR';
    exchangeLabel: string;
    lastPrice: number;
    previousClose?: number;
    sessionOpen?: number;
    dayHigh?: number;
    dayLow?: number;
    changePercent: number;
    updatedAt: string;
    source: string;
    candles: OhlcCandle[];
  }

  const VALID_TICKER_RE = /^(\^[A-Z0-9._-]{1,12}|[A-Z0-9]{1,15}([.-][A-Z0-9]{1,6})?)$/;

  const SYMBOL_ALLOWLIST = new Map<string, MarketSymbolConfig>([
    // US Stocks & ETF
    ['AAPL', { symbol: 'AAPL', name: 'Apple Inc.', assetType: 'Stock', marketRegion: 'US', currency: 'USD', exchangeLabel: 'NASDAQ', yahooSymbol: 'AAPL' }],
    ['NVDA', { symbol: 'NVDA', name: 'NVIDIA Corp.', assetType: 'Stock', marketRegion: 'US', currency: 'USD', exchangeLabel: 'NASDAQ', yahooSymbol: 'NVDA' }],
    ['MSFT', { symbol: 'MSFT', name: 'Microsoft Corp.', assetType: 'Stock', marketRegion: 'US', currency: 'USD', exchangeLabel: 'NASDAQ', yahooSymbol: 'MSFT' }],
    ['SPY', { symbol: 'SPY', name: 'S&P 500 ETF', assetType: 'Stock', marketRegion: 'US', currency: 'USD', exchangeLabel: 'NYSE Arca', yahooSymbol: 'SPY' }],
    // India Market (NSE)
    ['^NSEI', { symbol: '^NSEI', name: 'NIFTY 50 Index', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India', yahooSymbol: '^NSEI' }],
    ['RELIANCE.NS', { symbol: 'RELIANCE.NS', name: 'Reliance Industries', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India', yahooSymbol: 'RELIANCE.NS' }],
    ['TCS.NS', { symbol: 'TCS.NS', name: 'Tata Consultancy Services', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India', yahooSymbol: 'TCS.NS' }],
    ['HDFCBANK.NS', { symbol: 'HDFCBANK.NS', name: 'HDFC Bank Ltd.', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India', yahooSymbol: 'HDFCBANK.NS' }],
    ['INFY.NS', { symbol: 'INFY.NS', name: 'Infosys Ltd.', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India', yahooSymbol: 'INFY.NS' }],
    // Crypto
    ['BTC-USD', { symbol: 'BTC-USD', name: 'Bitcoin', assetType: 'Crypto', marketRegion: 'Crypto', currency: 'USD', exchangeLabel: 'Coinbase', coinbaseId: 'BTC-USD', krakenPair: 'XXBTZUSD', yahooSymbol: 'BTC-USD' }],
    ['ETH-USD', { symbol: 'ETH-USD', name: 'Ethereum', assetType: 'Crypto', marketRegion: 'Crypto', currency: 'USD', exchangeLabel: 'Coinbase', coinbaseId: 'ETH-USD', krakenPair: 'XETHZUSD', yahooSymbol: 'ETH-USD' }],
    ['SOL-USD', { symbol: 'SOL-USD', name: 'Solana', assetType: 'Crypto', marketRegion: 'Crypto', currency: 'USD', exchangeLabel: 'Coinbase', coinbaseId: 'SOL-USD', krakenPair: 'SOLUSD', yahooSymbol: 'SOL-USD' }],
  ]);

  function resolveSymbolConfig(rawSymbol: string): MarketSymbolConfig | null {
    const upper = rawSymbol.trim().toUpperCase();
    if (!upper || upper.length > 22) return null;

    const preset = SYMBOL_ALLOWLIST.get(upper);
    if (preset) return preset;

    if (!VALID_TICKER_RE.test(upper)) return null;

    const isIndia =
      upper.endsWith('.NS') ||
      upper.endsWith('.BO') ||
      upper === '^NSEI' ||
      upper === '^BSESN';
    const isCrypto = upper.endsWith('-USD');

    return {
      symbol: upper,
      name: upper,
      assetType: isCrypto ? 'Crypto' : 'Stock',
      marketRegion: isIndia ? 'India' : isCrypto ? 'Crypto' : 'US',
      currency: isIndia ? 'INR' : 'USD',
      exchangeLabel: upper.endsWith('.NS')
        ? 'NSE India'
        : upper.endsWith('.BO')
          ? 'BSE India'
          : isIndia
            ? 'India Index'
            : isCrypto
              ? 'Crypto'
              : 'US Market',
      coinbaseId: isCrypto ? upper : undefined,
      yahooSymbol: upper,
    };
  }

  const TIMEFRAME_ALLOWLIST = new Map<string, TimeframeConfig>([
    // Live intraday intervals (1m, 5m, 15m, 1h)
    ['1m', { id: '1m', coinbaseGranularity: 60, krakenInterval: 1, yahooInterval: '1m', yahooRange: '2d', maxCandles: 60 }],
    ['5m', { id: '5m', coinbaseGranularity: 300, krakenInterval: 5, yahooInterval: '5m', yahooRange: '5d', maxCandles: 60 }],
    ['15m', { id: '15m', coinbaseGranularity: 900, krakenInterval: 15, yahooInterval: '15m', yahooRange: '5d', maxCandles: 60 }],
    ['1h', { id: '1h', coinbaseGranularity: 3600, krakenInterval: 60, yahooInterval: '60m', yahooRange: '1mo', maxCandles: 60 }],
    // History date ranges (1W, 1M, 3M, 1Y, 5Y)
    ['1w_range', { id: '1w_range', coinbaseGranularity: 3600, krakenInterval: 60, yahooInterval: '30m', yahooRange: '5d', maxCandles: 168 }],
    ['1mo_range', { id: '1mo_range', coinbaseGranularity: 86400, krakenInterval: 1440, yahooInterval: '1d', yahooRange: '1mo', maxCandles: 35 }],
    ['3mo_range', { id: '3mo_range', coinbaseGranularity: 86400, krakenInterval: 1440, yahooInterval: '1d', yahooRange: '3mo', maxCandles: 95 }],
    ['1y_range', { id: '1y_range', coinbaseGranularity: 86400, krakenInterval: 10080, yahooInterval: '1wk', yahooRange: '1y', maxCandles: 56 }],
    ['5y_range', { id: '5y_range', coinbaseGranularity: 86400, krakenInterval: 21600, yahooInterval: '1mo', yahooRange: '5y', maxCandles: 65 }],
  ]);

  const marketCache = new Map<string, { expiresAt: number; payload: MarketCandlesPayload }>();
  const staleMarketCache = new Map<string, MarketCandlesPayload>();

  const BROWSER_USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  let yahooAuthCache: { cookie: string; crumb: string; expiresAt: number } | null = null;
  let yahooAuthPromise: Promise<{ cookie: string; crumb: string } | null> | null = null;

  async function getYahooAuth(forceRefresh = false): Promise<{ cookie: string; crumb: string } | null> {
    if (!forceRefresh && yahooAuthCache && yahooAuthCache.expiresAt > Date.now()) {
      return { cookie: yahooAuthCache.cookie, crumb: yahooAuthCache.crumb };
    }
    if (yahooAuthPromise) {
      return yahooAuthPromise;
    }

    yahooAuthPromise = (async () => {
      try {
        const cookieRes = await fetch('https://fc.yahoo.com', {
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
          },
          redirect: 'manual',
          signal: AbortSignal.timeout(5000),
        });

        const getSetCookie = (cookieRes.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
        const rawCookies = typeof getSetCookie === 'function'
          ? getSetCookie.call(cookieRes.headers)
          : [cookieRes.headers.get('set-cookie') ?? ''].filter(Boolean);
        const cookie = rawCookies
          .map((c) => c.split(';')[0]?.trim())
          .filter(Boolean)
          .join('; ');

        if (!cookie) return null;

        const crumbRes = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            Cookie: cookie,
            Accept: 'text/plain',
          },
          signal: AbortSignal.timeout(5000),
        });

        if (!crumbRes.ok) return null;
        const crumb = (await crumbRes.text()).trim();
        if (!crumb || crumb.startsWith('<')) return null;

        yahooAuthCache = {
          cookie,
          crumb,
          expiresAt: Date.now() + 25 * 60 * 1000,
        };
        return { cookie, crumb };
      } catch {
        return null;
      } finally {
        yahooAuthPromise = null;
      }
    })();

    return yahooAuthPromise;
  }

  function getMarketTimeZone(marketRegion: 'US' | 'India' | 'Crypto'): string {
    if (marketRegion === 'India') return 'Asia/Kolkata';
    if (marketRegion === 'US') return 'America/New_York';
    return 'UTC';
  }

  function formatCandleLabel(
    unixSec: number,
    tf: TimeframeConfig['id'],
    marketRegion: 'US' | 'India' | 'Crypto'
  ): string {
    const date = new Date(unixSec * 1000);
    const timeZone = getMarketTimeZone(marketRegion);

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

  interface StockFeedResult {
    source: string;
    candles: OhlcCandle[];
    detectedName?: string;
    detectedCurrency?: 'USD' | 'INR';
    detectedExchange?: string;
    previousClose?: number;
    sessionOpen?: number;
    dayHigh?: number;
    dayLow?: number;
  }

  async function fetchCryptoCandles(
    meta: MarketSymbolConfig,
    tf: TimeframeConfig,
    mergeLiveSpot = false
  ): Promise<StockFeedResult> {
    if (tf.id === '1y_range' || tf.id === '5y_range') {
      return fetchStockCandles(meta, tf);
    }

    if (meta.coinbaseId) {
      try {
        const candlesUrl = `https://api.exchange.coinbase.com/products/${encodeURIComponent(meta.coinbaseId)}/candles?granularity=${tf.coinbaseGranularity}`;
        const tickerUrl = `https://api.exchange.coinbase.com/products/${encodeURIComponent(meta.coinbaseId)}/ticker`;

        const [res, tickerRes] = await Promise.all([
          fetch(candlesUrl, {
            headers: { 'User-Agent': 'CandleCoach/1.0', Accept: 'application/json' },
            signal: AbortSignal.timeout(7500),
          }),
          mergeLiveSpot
            ? fetch(tickerUrl, {
                headers: { 'User-Agent': 'CandleCoach/1.0', Accept: 'application/json' },
                signal: AbortSignal.timeout(4500),
              }).catch(() => null)
            : Promise.resolve(null),
        ]);

        if (res.ok) {
          const rows = (await res.json()) as unknown;
          if (Array.isArray(rows) && rows.length > 0) {
            const candles: OhlcCandle[] = rows
              .slice(0, tf.maxCandles)
              .reverse()
              .filter((r): r is number[] => Array.isArray(r) && r.length >= 6)
              .map((r) => ({
                timestamp: Number(r[0]),
                label: formatCandleLabel(Number(r[0]), tf.id, meta.marketRegion),
                low: Number(r[1]),
                high: Number(r[2]),
                open: Number(r[3]),
                close: Number(r[4]),
                volume: Number(r[5]),
              }))
              .filter((c) => Number.isFinite(c.open) && Number.isFinite(c.close) && c.high >= c.low);

            if (candles.length >= 5) {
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
                  // Keep candle close if ticker parse fails
                }
              }

              const highs = candles.map((c) => c.high);
              const lows = candles.map((c) => c.low);
              return {
                source: 'Coinbase Exchange',
                candles,
                previousClose: candles[0]?.open,
                sessionOpen: candles[0]?.open,
                dayHigh: Math.max(...highs),
                dayLow: Math.min(...lows),
              };
            }
          }
        }
      } catch (err) {
        console.warn('Coinbase fetch failed, trying fallback:', err instanceof Error ? err.message : err);
      }
    }

    if (meta.krakenPair) {
      try {
        const url = `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(meta.krakenPair)}&interval=${tf.krakenInterval}`;
        const res = await fetch(url, {
          headers: { 'User-Agent': 'CandleCoach/1.0', Accept: 'application/json' },
          signal: AbortSignal.timeout(7500),
        });
        if (res.ok) {
          const json = (await res.json()) as { error?: string[]; result?: Record<string, unknown> };
          if (json.result) {
            const pairKey = Object.keys(json.result).find((k) => k !== 'last');
            const rows = pairKey ? json.result[pairKey] : null;
            if (Array.isArray(rows) && rows.length > 0) {
              const candles: OhlcCandle[] = rows
                .slice(-tf.maxCandles)
                .filter((r): r is (string | number)[] => Array.isArray(r) && r.length >= 7)
                .map((r) => ({
                  timestamp: Number(r[0]),
                  label: formatCandleLabel(Number(r[0]), tf.id, meta.marketRegion),
                  open: Number(r[1]),
                  high: Number(r[2]),
                  low: Number(r[3]),
                  close: Number(r[4]),
                  volume: Number(r[6]),
                }))
                .filter((c) => Number.isFinite(c.open) && Number.isFinite(c.close) && c.high >= c.low);
              if (candles.length >= 5) {
                return { source: 'Kraken Spot', candles };
              }
            }
          }
        }
      } catch (err) {
        console.warn('Kraken fetch failed:', err instanceof Error ? err.message : err);
      }
    }

    // Fallback to Yahoo Finance for any custom crypto ticker
    return fetchStockCandles(meta, tf);
  }

  async function fetchStockCandles(meta: MarketSymbolConfig, tf: TimeframeConfig): Promise<StockFeedResult> {
    const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
    for (const host of hosts) {
      try {
        const baseUrl = `https://${host}/v8/finance/chart/${encodeURIComponent(meta.yahooSymbol || meta.symbol)}?interval=${tf.yahooInterval}&range=${tf.yahooRange}`;
        let res = await fetch(baseUrl, {
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: 'application/json,text/plain,*/*',
            'Accept-Language': 'en-US,en;q=0.9',
          },
          signal: AbortSignal.timeout(7500),
        });

        if (res.status === 401 || res.status === 403) {
          const auth = await getYahooAuth(true);
          if (auth) {
            const crumbUrl = `${baseUrl}&crumb=${encodeURIComponent(auth.crumb)}`;
            res = await fetch(crumbUrl, {
              headers: {
                'User-Agent': BROWSER_USER_AGENT,
                Cookie: auth.cookie,
                Accept: 'application/json,text/plain,*/*',
                'Accept-Language': 'en-US,en;q=0.9',
              },
              signal: AbortSignal.timeout(7500),
            });
          }
        }

        if (!res.ok) continue;
        const json = (await res.json()) as {
          chart?: {
            result?: Array<{
              meta?: {
                currency?: string;
                shortName?: string;
                longName?: string;
                exchangeName?: string;
                fullExchangeName?: string;
                instrumentType?: string;
                regularMarketPrice?: number;
                chartPreviousClose?: number;
                previousClose?: number;
                regularMarketDayHigh?: number;
                regularMarketDayLow?: number;
              };
              timestamp?: number[];
              indicators?: {
                quote?: Array<{
                  open?: Array<number | null>;
                  high?: Array<number | null>;
                  low?: Array<number | null>;
                  close?: Array<number | null>;
                  volume?: Array<number | null>;
                }>;
              };
            }>;
          };
        };

        const chartResult = json.chart?.result?.[0];
        const chartMeta = chartResult?.meta;
        const timestamps = chartResult?.timestamp ?? [];
        const quote = chartResult?.indicators?.quote?.[0];
        if (!quote || timestamps.length === 0) continue;

        const detectedCurrency: 'USD' | 'INR' =
          chartMeta?.currency === 'INR' || meta.currency === 'INR' ? 'INR' : 'USD';
        const effectiveRegion: 'US' | 'India' | 'Crypto' =
          detectedCurrency === 'INR' ? 'India' : meta.marketRegion;

        const candles: OhlcCandle[] = [];
        for (let i = 0; i < timestamps.length; i++) {
          const ts = timestamps[i];
          const open = quote.open?.[i];
          const high = quote.high?.[i];
          const low = quote.low?.[i];
          const close = quote.close?.[i];
          const volume = quote.volume?.[i] ?? 0;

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
              label: formatCandleLabel(ts, tf.id, effectiveRegion),
              open: Number(open.toFixed(2)),
              high: Number(high.toFixed(2)),
              low: Number(low.toFixed(2)),
              close: Number(close.toFixed(2)),
              volume: typeof volume === 'number' && Number.isFinite(volume) ? volume : 0,
            });
          }
        }

        const recent = candles.slice(-tf.maxCandles);
        if (recent.length >= 1) {
          const livePrice = chartMeta?.regularMarketPrice;
          if (typeof livePrice === 'number' && Number.isFinite(livePrice) && livePrice > 0) {
            const last = recent[recent.length - 1];
            const rounded = Number(livePrice.toFixed(2));
            last.close = rounded;
            if (rounded > last.high) last.high = rounded;
            if (rounded < last.low) last.low = rounded;
          }

          const detectedName =
            meta.name !== meta.symbol
              ? meta.name
              : chartMeta?.shortName || chartMeta?.longName || meta.symbol;
          const detectedExchange =
            chartMeta?.fullExchangeName || chartMeta?.exchangeName || meta.exchangeLabel;

          const highs = recent.map((c) => c.high);
          const lows = recent.map((c) => c.low);
          const prevClose =
            typeof chartMeta?.chartPreviousClose === 'number' && Number.isFinite(chartMeta.chartPreviousClose)
              ? Number(chartMeta.chartPreviousClose.toFixed(2))
              : typeof chartMeta?.previousClose === 'number' && Number.isFinite(chartMeta.previousClose)
                ? Number(chartMeta.previousClose.toFixed(2))
                : recent[0]?.open;

          return {
            source: `${detectedExchange} (Yahoo)`,
            candles: recent,
            detectedName,
            detectedCurrency,
            detectedExchange,
            previousClose: prevClose,
            sessionOpen: recent[0]?.open,
            dayHigh:
              typeof chartMeta?.regularMarketDayHigh === 'number' && Number.isFinite(chartMeta.regularMarketDayHigh)
                ? Number(chartMeta.regularMarketDayHigh.toFixed(2))
                : Math.max(...highs),
            dayLow:
              typeof chartMeta?.regularMarketDayLow === 'number' && Number.isFinite(chartMeta.regularMarketDayLow)
                ? Number(chartMeta.regularMarketDayLow.toFixed(2))
                : Math.min(...lows),
          };
        }
      } catch (err) {
        console.warn(`Stock feed (${host}) error:`, err instanceof Error ? err.message : err);
      }
    }

    throw new Error(`Could not load live candle data for ${meta.symbol}. Check the ticker symbol (for India NSE add .NS, e.g. TATAMOTORS.NS).`);
  }

  function mapShortLabel(symbol: string): string {
    const upper = symbol.toUpperCase();
    if (upper === '^NSEI') return 'NIFTY 50';
    if (upper === '^BSESN') return 'SENSEX';
    if (upper.endsWith('.NS') || upper.endsWith('.BO')) {
      return upper.replace(/\.(NS|BO)$/, '');
    }
    if (upper.endsWith('-USD')) {
      return upper.replace(/-USD$/, '');
    }
    return upper;
  }

  app.get('/api/market-search', async (req: Request, res: Response) => {
    try {
      const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!rawQuery || rawQuery.length > 40) {
        res.json({ results: [] });
        return;
      }

      const qLower = rawQuery.toLowerCase();
      const localMatches = Array.from(SYMBOL_ALLOWLIST.values())
        .filter(
          (m) =>
            m.symbol.toLowerCase().includes(qLower) ||
            m.name.toLowerCase().includes(qLower)
        )
        .map((m) => ({
          symbol: m.symbol,
          shortLabel: mapShortLabel(m.symbol),
          name: m.name,
          assetType: m.assetType,
          marketRegion: m.marketRegion,
          currency: m.currency,
          exchangeLabel: m.exchangeLabel,
          isCustom: false,
        }));

      const seen = new Set(localMatches.map((m) => m.symbol));
      const combined = [...localMatches];

      try {
        const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(rawQuery)}&quotesCount=10&newsCount=0&enableFuzzyQuery=true`;
        const upstream = await fetch(url, {
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: 'application/json,text/plain,*/*',
            'Accept-Language': 'en-US,en;q=0.9',
          },
          signal: AbortSignal.timeout(6000),
        });

        if (upstream.ok) {
          const json = (await upstream.json()) as {
            quotes?: Array<{
              symbol?: string;
              shortname?: string;
              longname?: string;
              quoteType?: string;
              exchange?: string;
              exchDisp?: string;
            }>;
          };

          const allowedTypes = new Set(['EQUITY', 'ETF', 'INDEX', 'CRYPTOCURRENCY']);
          for (const item of json.quotes ?? []) {
            if (!item.symbol || !item.quoteType || !allowedTypes.has(item.quoteType)) {
              continue;
            }
            const upper = item.symbol.toUpperCase();
            if (seen.has(upper) || !VALID_TICKER_RE.test(upper)) {
              continue;
            }

            const isIndia =
              upper.endsWith('.NS') ||
              upper.endsWith('.BO') ||
              item.exchange === 'NSI' ||
              item.exchange === 'BSE' ||
              upper === '^NSEI' ||
              upper === '^BSESN';
            const isCrypto = item.quoteType === 'CRYPTOCURRENCY' || upper.endsWith('-USD');

            if (isCrypto && !upper.endsWith('-USD')) {
              continue;
            }

            const marketRegion: 'US' | 'India' | 'Crypto' = isIndia
              ? 'India'
              : isCrypto
                ? 'Crypto'
                : 'US';
            const currency: 'USD' | 'INR' = isIndia ? 'INR' : 'USD';
            const exchangeLabel =
              item.exchDisp ||
              (upper.endsWith('.NS') ? 'NSE India' : upper.endsWith('.BO') ? 'BSE India' : item.exchange || 'Market');

            seen.add(upper);
            combined.push({
              symbol: upper,
              shortLabel: mapShortLabel(upper),
              name: item.shortname || item.longname || upper,
              assetType: isCrypto ? 'Crypto' : 'Stock',
              marketRegion,
              currency,
              exchangeLabel,
              isCustom: true,
            });
          }
        }
      } catch (err) {
        console.warn('Market search upstream error:', err instanceof Error ? err.message : err);
      }

      res.json({ results: combined.slice(0, 10) });
    } catch (error) {
      console.error('Market search route error:', error);
      res.status(502).json({ error: 'Unable to search tickers right now.', results: [] });
    }
  });

  app.get('/api/market-candles', async (req: Request, res: Response) => {
    try {
      const symbolParam = typeof req.query.symbol === 'string' ? req.query.symbol.trim().toUpperCase() : 'AAPL';
      const timeframeParam = typeof req.query.timeframe === 'string' ? req.query.timeframe.toLowerCase() : '1h';
      const forceRefresh = req.query.refresh === '1';
      const liveMode = req.query.live === '1';

      const meta = resolveSymbolConfig(symbolParam);
      const tf = TIMEFRAME_ALLOWLIST.get(timeframeParam);

      if (!meta) {
        res.status(400).json({ error: 'Invalid ticker symbol format. Example: AAPL, TSLA, RELIANCE.NS, or BTC-USD.' });
        return;
      }
      if (!tf) {
        res.status(400).json({ error: 'Unsupported timeframe requested.' });
        return;
      }

      const cacheKey = `${meta.symbol}:${tf.id}`;
      const cached = marketCache.get(cacheKey);
      if (!forceRefresh && !liveMode && cached && cached.expiresAt > Date.now()) {
        res.json(cached.payload);
        return;
      }
      if (!forceRefresh && liveMode && cached && cached.expiresAt - Date.now() > 11_000) {
        // Inside 4s fresh live window
        res.json(cached.payload);
        return;
      }

      const feed =
        meta.assetType === 'Crypto'
          ? await fetchCryptoCandles(meta, tf, liveMode)
          : await fetchStockCandles(meta, tf);

      const firstOpen = feed.candles[0]?.open ?? 0;
      const lastClose = feed.candles[feed.candles.length - 1]?.close ?? 0;
      const baseline =
        (tf.id === '1m' || tf.id === '5m') && feed.previousClose && feed.previousClose > 0
          ? feed.previousClose
          : firstOpen;
      const changePercent = baseline > 0 ? ((lastClose - baseline) / baseline) * 100 : 0;

      const resolvedCurrency = feed.detectedCurrency ?? meta.currency;
      const resolvedRegion = resolvedCurrency === 'INR' ? 'India' : meta.marketRegion;

      const payload: MarketCandlesPayload = {
        symbol: meta.symbol,
        name: feed.detectedName ?? meta.name,
        assetType: meta.assetType,
        marketRegion: resolvedRegion,
        timeframe: tf.id,
        currency: resolvedCurrency,
        exchangeLabel: feed.detectedExchange ?? meta.exchangeLabel,
        lastPrice: lastClose,
        previousClose: feed.previousClose,
        sessionOpen: feed.sessionOpen,
        dayHigh: feed.dayHigh,
        dayLow: feed.dayLow,
        changePercent: Number(changePercent.toFixed(2)),
        updatedAt: new Date().toISOString(),
        source: feed.source,
        candles: feed.candles,
      };

      marketCache.set(cacheKey, {
        expiresAt: Date.now() + 15_000,
        payload,
      });
      staleMarketCache.set(cacheKey, payload);

      res.json(payload);
    } catch (error) {
      console.error('Market candles route error:', error);
      const symbolParam = typeof req.query.symbol === 'string' ? req.query.symbol.trim().toUpperCase() : 'AAPL';
      const timeframeParam = typeof req.query.timeframe === 'string' ? req.query.timeframe.toLowerCase() : '1h';
      const stale = staleMarketCache.get(`${symbolParam}:${timeframeParam}`);
      if (stale) {
        res.json(stale);
        return;
      }
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Unable to fetch live market candlesticks.',
      });
    }
  });

  interface MarketQuoteItem {
    symbol: string;
    name: string;
    assetType: 'Crypto' | 'Stock';
    marketRegion: 'US' | 'India' | 'Crypto';
    currency: 'USD' | 'INR';
    price: number;
    source: string;
    updatedAt: string;
  }

  const quoteCache = new Map<string, { expiresAt: number; quote: MarketQuoteItem }>();
  const staleQuoteCache = new Map<string, MarketQuoteItem>();

  async function fetchSingleQuote(meta: MarketSymbolConfig): Promise<MarketQuoteItem> {
    const cached = quoteCache.get(meta.symbol);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.quote;
    }

    if (meta.assetType === 'Crypto' && meta.coinbaseId) {
      try {
        const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(meta.coinbaseId)}/ticker`;
        const res = await fetch(url, {
          headers: { 'User-Agent': 'CandleCoach/1.0', Accept: 'application/json' },
          signal: AbortSignal.timeout(6000),
        });
        if (res.ok) {
          const json = (await res.json()) as { price?: string };
          const price = Number(json.price);
          if (Number.isFinite(price) && price > 0) {
            const quote: MarketQuoteItem = {
              symbol: meta.symbol,
              name: meta.name,
              assetType: meta.assetType,
              marketRegion: meta.marketRegion,
              currency: meta.currency,
              price,
              source: 'Coinbase Exchange',
              updatedAt: new Date().toISOString(),
            };
            quoteCache.set(meta.symbol, { expiresAt: Date.now() + 10_000, quote });
            return quote;
          }
        }
      } catch {
        // Fall through to 15m candle fallback
      }
    }

    const tf15m = TIMEFRAME_ALLOWLIST.get('15m')!;
    try {
      const feed =
        meta.assetType === 'Crypto'
          ? await fetchCryptoCandles(meta, tf15m)
          : await fetchStockCandles(meta, tf15m);
      const lastPrice = feed.candles[feed.candles.length - 1]?.close ?? 0;
      if (!Number.isFinite(lastPrice) || lastPrice <= 0) {
        throw new Error(`No live price available for ${meta.symbol}`);
      }

      const resolvedCurrency = feed.detectedCurrency ?? meta.currency;
      const quote: MarketQuoteItem = {
        symbol: meta.symbol,
        name: feed.detectedName ?? meta.name,
        assetType: meta.assetType,
        marketRegion: resolvedCurrency === 'INR' ? 'India' : meta.marketRegion,
        currency: resolvedCurrency,
        price: lastPrice,
        source: feed.source,
        updatedAt: new Date().toISOString(),
      };
      quoteCache.set(meta.symbol, { expiresAt: Date.now() + 15_000, quote });
      staleQuoteCache.set(meta.symbol, quote);
      return quote;
    } catch (err) {
      const stale = staleQuoteCache.get(meta.symbol);
      if (stale) {
        return stale;
      }
      throw err;
    }
  }

  app.get('/api/market-quotes', async (req: Request, res: Response) => {
    try {
      const rawSymbols = typeof req.query.symbols === 'string' ? req.query.symbols : '';
      const forceRefresh = req.query.refresh === '1';

      const requestedConfigs: MarketSymbolConfig[] = [];
      const seen = new Set<string>();

      if (rawSymbols) {
        for (const raw of rawSymbols.split(',')) {
          const cfg = resolveSymbolConfig(raw);
          if (cfg && !seen.has(cfg.symbol)) {
            seen.add(cfg.symbol);
            requestedConfigs.push(cfg);
          }
          if (requestedConfigs.length >= 30) break;
        }
      } else {
        for (const cfg of SYMBOL_ALLOWLIST.values()) {
          requestedConfigs.push(cfg);
        }
      }

      if (requestedConfigs.length === 0) {
        res.status(400).json({ error: 'No valid market symbols requested.' });
        return;
      }

      if (forceRefresh) {
        requestedConfigs.forEach((cfg) => quoteCache.delete(cfg.symbol));
      }

      const quotes: Record<string, MarketQuoteItem> = {};
      const failedSymbols: string[] = [];

      // Process in small batches of 3 to avoid upstream rate limits on cloud IPs
      const BATCH_SIZE = 3;
      for (let i = 0; i < requestedConfigs.length; i += BATCH_SIZE) {
        const batch = requestedConfigs.slice(i, i + BATCH_SIZE);
        const settled = await Promise.allSettled(
          batch.map((cfg) => fetchSingleQuote(cfg))
        );
        settled.forEach((outcome, idx) => {
          const sym = batch[idx].symbol;
          if (outcome.status === 'fulfilled') {
            quotes[sym] = outcome.value;
          } else {
            failedSymbols.push(sym);
          }
        });
      }

      res.json({
        quotes,
        failedSymbols,
        checkedAt: new Date().toISOString(),
      });
    } catch (error) {
      console.error('Market quotes route error:', error);
      res.status(502).json({
        error: 'Unable to fetch live market quotes right now.',
      });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    console.error('Unhandled server error:', err);
    if (req.path.startsWith('/api')) {
      res.status(500).json({ error: 'Something went wrong while processing your request. Please try again.' });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Candle Coach server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
