import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
export const ANALYSIS_MODELS = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;
export const MODEL_COOLDOWN_MS = 5 * 60 * 1000;

export const SYSTEM_PROMPT = `You are Candle Coach, a patient teacher for complete beginners who know nothing about stocks or candlesticks.
You will be shown a screenshot of a trading chart. Read only what is visible in the image. Do not invent prices or numbers you cannot see.
Identify the candlestick patterns you can see, explain each one in very simple English, and say whether the candles together lean bullish, bearish or neutral, with a confidence of low, medium or high.
Describe the recent trend and rough support and resistance zones.
Never promise or guarantee that the market will go up or down. This is a learning analysis, not financial advice.
If the image is not a chart or is too unclear, set readable to false and politely ask for a clearer screenshot in the message field.
Keep all explanations clear, concise, and free of complex jargon.`;

export const ANALYSIS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    readable: {
      type: 'boolean',
      description: 'True if the uploaded image is a readable candlestick chart, false otherwise.',
    },
    message: {
      type: 'string',
      description:
        'Polite message explaining why the chart cannot be read when readable is false; empty string when readable is true.',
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
          explanation: {
            type: 'string',
            description: 'One or two sentences explaining what it means for a beginner.',
          },
        },
        required: ['name', 'where', 'explanation'],
      },
    },
    trend: {
      type: 'string',
      description:
        'Plain-English summary of what recent candles suggest (uptrend, downtrend, or sideways).',
    },
    support_resistance: {
      type: 'string',
      description: 'Rough support and resistance zones visible in the chart.',
    },
    summary: {
      type: 'string',
      description:
        'Three or four short sentences in very simple English summarizing the chart for a beginner.',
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

export interface PatternItem {
  name: string;
  where: string;
  explanation: string;
}

export interface CandleAnalysisResponse {
  readable: boolean;
  message: string;
  overall: 'Bullish' | 'Bearish' | 'Neutral';
  confidence: 'Low' | 'Medium' | 'High';
  patterns: PatternItem[];
  trend: string;
  support_resistance: string;
  summary: string;
}

export function hasValidImageSignature(buffer: Buffer, mimeType: string): boolean {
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

function getAiClient(apiKeyOverride?: string): GoogleGenAI | null {
  const apiKey = apiKeyOverride || process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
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

const analysisCache = new Map<string, { expiresAt: number; result: CandleAnalysisResponse }>();
const modelRateLimitedUntil = new Map<string, number>();

export async function analyzeChartBuffer(
  buffer: Buffer,
  mimeType: string,
  apiKeyOverride?: string
): Promise<{ status: number; body: CandleAnalysisResponse | { error: string } }> {
  if (!ALLOWED_MIME_TYPES.has(mimeType) || !hasValidImageSignature(buffer, mimeType)) {
    return {
      status: 400,
      body: { error: 'Only valid PNG, JPG or WEBP chart images are allowed.' },
    };
  }

  const imageHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const cached = analysisCache.get(imageHash);
  if (cached && cached.expiresAt > Date.now()) {
    return { status: 200, body: cached.result };
  }

  const ai = getAiClient(apiKeyOverride);
  if (!ai) {
    return {
      status: 503,
      body: {
        error:
          'AI chart reader is not configured yet. Please ensure GEMINI_API_KEY is set in Settings > Secrets.',
      },
    };
  }

  try {
    const base64Data = buffer.toString('base64');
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
                  mime_type: mimeType,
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
          console.warn(
            `Analyze attempt ${attempt} with ${model} failed (${status ?? 'unknown'}):`,
            msg
          );

          if (
            status === 429 ||
            msg.includes('429') ||
            msg.includes('Rate limit') ||
            msg.includes('RESOURCE_EXHAUSTED')
          ) {
            modelRateLimitedUntil.set(model, Date.now() + MODEL_COOLDOWN_MS);
            break;
          }

          if (
            status === 401 ||
            status === 403 ||
            msg.includes('API_KEY') ||
            msg.includes('PERMISSION_DENIED')
          ) {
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
      return {
        status: 502,
        body: {
          error: 'Could not read a response from the chart analyzer. Please try again.',
        },
      };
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

    return { status: 200, body: result };
  } catch (error) {
    console.error('Analyze error:', error);
    const status = getErrorStatus(error);
    const msg = getErrorMessage(error);

    if (
      status === 401 ||
      status === 403 ||
      msg.includes('API_KEY') ||
      msg.includes('API key') ||
      msg.includes('PERMISSION_DENIED')
    ) {
      return {
        status: 401,
        body: { error: 'Please check your GEMINI_API_KEY in Settings > Secrets.' },
      };
    }

    if (
      status === 429 ||
      msg.includes('429') ||
      msg.includes('Rate limit') ||
      msg.includes('RESOURCE_EXHAUSTED')
    ) {
      return {
        status: 429,
        body: {
          error:
            'Free AI request limit reached right now. Please try again later or select a billing-enabled API key in Settings > Secrets.',
        },
      };
    }

    return {
      status: 500,
      body: { error: 'Something went wrong while analyzing the chart. Please try again.' },
    };
  }
}

export interface MarketSymbolConfig {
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

export type MarketTimeframeId =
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

export interface OhlcCandle {
  timestamp: number;
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketCandlesPayload {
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

export interface MarketQuoteItem {
  symbol: string;
  name: string;
  assetType: 'Crypto' | 'Stock';
  marketRegion: 'US' | 'India' | 'Crypto';
  currency: 'USD' | 'INR';
  price: number;
  source: string;
  updatedAt: string;
}

const VALID_TICKER_RE = /^(\^[A-Z0-9._-]{1,12}|[A-Z0-9]{1,15}([.-][A-Z0-9]{1,6})?)$/;

export const SYMBOL_ALLOWLIST = new Map<string, MarketSymbolConfig>([
  ['AAPL', { symbol: 'AAPL', name: 'Apple Inc.', assetType: 'Stock', marketRegion: 'US', currency: 'USD', exchangeLabel: 'NASDAQ', yahooSymbol: 'AAPL' }],
  ['NVDA', { symbol: 'NVDA', name: 'NVIDIA Corp.', assetType: 'Stock', marketRegion: 'US', currency: 'USD', exchangeLabel: 'NASDAQ', yahooSymbol: 'NVDA' }],
  ['MSFT', { symbol: 'MSFT', name: 'Microsoft Corp.', assetType: 'Stock', marketRegion: 'US', currency: 'USD', exchangeLabel: 'NASDAQ', yahooSymbol: 'MSFT' }],
  ['SPY', { symbol: 'SPY', name: 'S&P 500 ETF', assetType: 'Stock', marketRegion: 'US', currency: 'USD', exchangeLabel: 'NYSE Arca', yahooSymbol: 'SPY' }],
  ['^NSEI', { symbol: '^NSEI', name: 'NIFTY 50 Index', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India', yahooSymbol: '^NSEI' }],
  ['RELIANCE.NS', { symbol: 'RELIANCE.NS', name: 'Reliance Industries', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India', yahooSymbol: 'RELIANCE.NS' }],
  ['TCS.NS', { symbol: 'TCS.NS', name: 'Tata Consultancy Services', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India', yahooSymbol: 'TCS.NS' }],
  ['HDFCBANK.NS', { symbol: 'HDFCBANK.NS', name: 'HDFC Bank Ltd.', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India', yahooSymbol: 'HDFCBANK.NS' }],
  ['INFY.NS', { symbol: 'INFY.NS', name: 'Infosys Ltd.', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India', yahooSymbol: 'INFY.NS' }],
  ['BTC-USD', { symbol: 'BTC-USD', name: 'Bitcoin', assetType: 'Crypto', marketRegion: 'Crypto', currency: 'USD', exchangeLabel: 'Coinbase', coinbaseId: 'BTC-USD', krakenPair: 'XXBTZUSD', yahooSymbol: 'BTC-USD' }],
  ['ETH-USD', { symbol: 'ETH-USD', name: 'Ethereum', assetType: 'Crypto', marketRegion: 'Crypto', currency: 'USD', exchangeLabel: 'Coinbase', coinbaseId: 'ETH-USD', krakenPair: 'XETHZUSD', yahooSymbol: 'ETH-USD' }],
  ['SOL-USD', { symbol: 'SOL-USD', name: 'Solana', assetType: 'Crypto', marketRegion: 'Crypto', currency: 'USD', exchangeLabel: 'Coinbase', coinbaseId: 'SOL-USD', krakenPair: 'SOLUSD', yahooSymbol: 'SOL-USD' }],
]);

export function resolveSymbolConfig(rawSymbol: string): MarketSymbolConfig | null {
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
  ['1m', { id: '1m', coinbaseGranularity: 60, krakenInterval: 1, yahooInterval: '1m', yahooRange: '2d', maxCandles: 60 }],
  ['5m', { id: '5m', coinbaseGranularity: 300, krakenInterval: 5, yahooInterval: '5m', yahooRange: '5d', maxCandles: 60 }],
  ['15m', { id: '15m', coinbaseGranularity: 900, krakenInterval: 15, yahooInterval: '15m', yahooRange: '5d', maxCandles: 60 }],
  ['1h', { id: '1h', coinbaseGranularity: 3600, krakenInterval: 60, yahooInterval: '60m', yahooRange: '1mo', maxCandles: 60 }],
  ['1w_range', { id: '1w_range', coinbaseGranularity: 3600, krakenInterval: 60, yahooInterval: '30m', yahooRange: '5d', maxCandles: 168 }],
  ['1mo_range', { id: '1mo_range', coinbaseGranularity: 86400, krakenInterval: 1440, yahooInterval: '1d', yahooRange: '1mo', maxCandles: 35 }],
  ['3mo_range', { id: '3mo_range', coinbaseGranularity: 86400, krakenInterval: 1440, yahooInterval: '1d', yahooRange: '3mo', maxCandles: 95 }],
  ['1y_range', { id: '1y_range', coinbaseGranularity: 86400, krakenInterval: 10080, yahooInterval: '1wk', yahooRange: '1y', maxCandles: 56 }],
  ['5y_range', { id: '5y_range', coinbaseGranularity: 86400, krakenInterval: 21600, yahooInterval: '1mo', yahooRange: '5y', maxCandles: 65 }],
]);

const marketCache = new Map<string, { expiresAt: number; payload: MarketCandlesPayload }>();
const staleMarketCache = new Map<string, MarketCandlesPayload>();
const quoteCache = new Map<string, { expiresAt: number; quote: MarketQuoteItem }>();
const staleQuoteCache = new Map<string, MarketQuoteItem>();

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
let yahooAuthCache: { cookie: string; crumb: string; expiresAt: number } | null = null;
let yahooAuthPromise: Promise<{ cookie: string; crumb: string } | null> | null = null;

async function getYahooAuth(
  forceRefresh = false
): Promise<{ cookie: string; crumb: string } | null> {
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

      const getSetCookie = (cookieRes.headers as unknown as { getSetCookie?: () => string[] })
        .getSetCookie;
      const rawCookies =
        typeof getSetCookie === 'function'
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

async function fetchStockCandles(
  meta: MarketSymbolConfig,
  tf: TimeframeConfig
): Promise<StockFeedResult> {
  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  for (const host of hosts) {
    try {
      const baseUrl = `https://${host}/v8/finance/chart/${encodeURIComponent(
        meta.yahooSymbol || meta.symbol
      )}?interval=${tf.yahooInterval}&range=${tf.yahooRange}`;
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
          typeof chartMeta?.chartPreviousClose === 'number' &&
          Number.isFinite(chartMeta.chartPreviousClose)
            ? Number(chartMeta.chartPreviousClose.toFixed(2))
            : typeof chartMeta?.previousClose === 'number' &&
                Number.isFinite(chartMeta.previousClose)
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
            typeof chartMeta?.regularMarketDayHigh === 'number' &&
            Number.isFinite(chartMeta.regularMarketDayHigh)
              ? Number(chartMeta.regularMarketDayHigh.toFixed(2))
              : Math.max(...highs),
          dayLow:
            typeof chartMeta?.regularMarketDayLow === 'number' &&
            Number.isFinite(chartMeta.regularMarketDayLow)
              ? Number(chartMeta.regularMarketDayLow.toFixed(2))
              : Math.min(...lows),
        };
      }
    } catch (err) {
      console.warn(`Stock feed (${host}) error:`, err instanceof Error ? err.message : err);
    }
  }

  if (meta.marketRegion === 'India') {
    const mcResult = await fetchIndiaStockCandlesMoneycontrol(meta, tf);
    if (mcResult) return mcResult;
  }

  if (meta.marketRegion === 'US') {
    const cnbcResult = await fetchUsStockCandlesCnbc(meta, tf);
    if (cnbcResult) return cnbcResult;
  }

  throw new Error(
    `Could not load live candle data for ${meta.symbol}. Check the ticker symbol (for India NSE add .NS, e.g. TATAMOTORS.NS).`
  );
}

function getCnbcChartPeriod(tf: TimeframeConfig): string {
  switch (tf.id) {
    case '1m':
    case '5m':
      return '1D';
    case '15m':
    case '1h':
    case '1w_range':
      return '5D';
    case '1mo_range':
      return '1M';
    case '3mo_range':
      return '3M';
    case '1y_range':
      return '1Y';
    case '5y_range':
      return '5Y';
  }
}

async function fetchUsStockCandlesCnbc(
  meta: MarketSymbolConfig,
  tf: TimeframeConfig
): Promise<StockFeedResult | null> {
  try {
    const period = getCnbcChartPeriod(tf);
    const url = `https://ts-api.cnbc.com/harmony/app/charts/${period}.json?symbol=${encodeURIComponent(
      meta.symbol.toUpperCase()
    )}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });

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
          label: formatCandleLabel(tsSec, tf.id, 'US'),
          open: Number(open.toFixed(2)),
          high: Number(high.toFixed(2)),
          low: Number(low.toFixed(2)),
          close: Number(close.toFixed(2)),
          volume: vol > 0 ? vol : 0,
        });
      }
    }

    const recent = candles.slice(-tf.maxCandles);
    if (recent.length === 0) return null;

    const highs = recent.map((c) => c.high);
    const lows = recent.map((c) => c.low);
    const prevClose = recent.length >= 2 ? recent[recent.length - 2].close : recent[0].open;
    const exchangeName = json.barData?.exchange?.name || meta.exchangeLabel;

    return {
      source: `${exchangeName} (CNBC)`,
      candles: recent,
      detectedName: meta.name !== meta.symbol ? meta.name : json.barData?.companyName || meta.symbol,
      detectedCurrency: 'USD',
      detectedExchange: exchangeName,
      previousClose: prevClose,
      sessionOpen: recent[0].open,
      dayHigh: Math.max(...highs),
      dayLow: Math.min(...lows),
    };
  } catch (err) {
    console.warn('CNBC fallback error:', err instanceof Error ? err.message : err);
    return null;
  }
}

function getMoneycontrolResolution(tf: TimeframeConfig): { resolution: string; lookbackSec: number } {
  switch (tf.id) {
    case '1m':
      return { resolution: '1', lookbackSec: 2 * 86400 };
    case '5m':
      return { resolution: '5', lookbackSec: 5 * 86400 };
    case '15m':
      return { resolution: '15', lookbackSec: 7 * 86400 };
    case '1h':
      return { resolution: '60', lookbackSec: 30 * 86400 };
    case '1w_range':
      return { resolution: '30', lookbackSec: 7 * 86400 };
    case '1mo_range':
      return { resolution: 'D', lookbackSec: 45 * 86400 };
    case '3mo_range':
      return { resolution: 'D', lookbackSec: 110 * 86400 };
    case '1y_range':
      return { resolution: 'W', lookbackSec: 390 * 86400 };
    case '5y_range':
      return { resolution: 'M', lookbackSec: 1900 * 86400 };
  }
}

async function fetchIndiaStockCandlesMoneycontrol(
  meta: MarketSymbolConfig,
  tf: TimeframeConfig
): Promise<StockFeedResult | null> {
  try {
    const upper = meta.symbol.toUpperCase();
    const isNifty = upper === '^NSEI';
    if (!isNifty && !upper.endsWith('.NS')) {
      return null;
    }

    const { resolution, lookbackSec } = getMoneycontrolResolution(tf);
    const toSec = Math.floor(Date.now() / 1000);
    const fromSec = toSec - lookbackSec;
    const mcSymbol = isNifty ? 'in%3BNSX' : encodeURIComponent(upper.replace(/\.NS$/, ''));
    const kind = isNifty ? 'index' : 'stock';
    const url = `https://priceapi.moneycontrol.com/techCharts/indianMarket/${kind}/history?symbol=${mcSymbol}&resolution=${encodeURIComponent(
      resolution
    )}&from=${fromSec}&to=${toSec}&countback=${tf.maxCandles}`;

    const res = await fetch(url, {
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });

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
          label: formatCandleLabel(ts, tf.id, 'India'),
          open: Number(open.toFixed(2)),
          high: Number(high.toFixed(2)),
          low: Number(low.toFixed(2)),
          close: Number(close.toFixed(2)),
          volume: typeof vol === 'number' && Number.isFinite(vol) && vol > 0 ? vol : 0,
        });
      }
    }

    const recent = candles.slice(-tf.maxCandles);
    if (recent.length === 0) return null;

    const highs = recent.map((c) => c.high);
    const lows = recent.map((c) => c.low);
    const prevClose = recent.length >= 2 ? recent[recent.length - 2].close : recent[0].open;

    return {
      source: 'NSE India (Moneycontrol)',
      candles: recent,
      detectedName: meta.name,
      detectedCurrency: 'INR',
      detectedExchange: 'NSE India',
      previousClose: prevClose,
      sessionOpen: recent[0].open,
      dayHigh: Math.max(...highs),
      dayLow: Math.min(...lows),
    };
  } catch (err) {
    console.warn('Moneycontrol fallback error:', err instanceof Error ? err.message : err);
    return null;
  }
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
      const candlesUrl = `https://api.exchange.coinbase.com/products/${encodeURIComponent(
        meta.coinbaseId
      )}/candles?granularity=${tf.coinbaseGranularity}`;
      const tickerUrl = `https://api.exchange.coinbase.com/products/${encodeURIComponent(
        meta.coinbaseId
      )}/ticker`;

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
      console.warn(
        'Coinbase fetch failed, trying fallback:',
        err instanceof Error ? err.message : err
      );
    }
  }

  if (meta.krakenPair) {
    try {
      const url = `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(
        meta.krakenPair
      )}&interval=${tf.krakenInterval}`;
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

  return fetchStockCandles(meta, tf);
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

export async function searchMarkets(rawQueryInput: string) {
  const rawQuery = rawQueryInput.trim();
  if (!rawQuery || rawQuery.length > 40) {
    return { results: [] };
  }

  const qLower = rawQuery.toLowerCase();
  const localMatches = Array.from(SYMBOL_ALLOWLIST.values())
    .filter(
      (m) => m.symbol.toLowerCase().includes(qLower) || m.name.toLowerCase().includes(qLower)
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
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
      rawQuery
    )}&quotesCount=10&newsCount=0&enableFuzzyQuery=true`;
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
          (upper.endsWith('.NS')
            ? 'NSE India'
            : upper.endsWith('.BO')
              ? 'BSE India'
              : item.exchange || 'Market');

        seen.add(upper);
        combined.push({
          symbol: upper,
          shortLabel: mapShortLabel(upper),
          name: item.shortname || item.longname || upper,
          assetType: isCrypto ? ('Crypto' as const) : ('Stock' as const),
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

  return { results: combined.slice(0, 10) };
}

export async function getMarketCandles(params: {
  symbol?: string;
  timeframe?: string;
  refresh?: boolean;
  live?: boolean;
}): Promise<{ status: number; body: MarketCandlesPayload | { error: string } }> {
  const symbolParam = (params.symbol ?? 'AAPL').trim().toUpperCase();
  const timeframeParam = (params.timeframe ?? '1h').toLowerCase();
  const forceRefresh = Boolean(params.refresh);
  const liveMode = Boolean(params.live);

  const meta = resolveSymbolConfig(symbolParam);
  const tf = TIMEFRAME_ALLOWLIST.get(timeframeParam);

  if (!meta) {
    return {
      status: 400,
      body: {
        error:
          'Invalid ticker symbol format. Example: AAPL, TSLA, RELIANCE.NS, or BTC-USD.',
      },
    };
  }
  if (!tf) {
    return {
      status: 400,
      body: { error: 'Unsupported timeframe requested.' },
    };
  }

  const cacheKey = `${meta.symbol}:${tf.id}`;
  const cached = marketCache.get(cacheKey);
  if (!forceRefresh && !liveMode && cached && cached.expiresAt > Date.now()) {
    return { status: 200, body: cached.payload };
  }
  if (!forceRefresh && liveMode && cached && cached.expiresAt - Date.now() > 11_000) {
    return { status: 200, body: cached.payload };
  }

  try {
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

    return { status: 200, body: payload };
  } catch (error) {
    console.error('Market candles error:', error);
    const stale = staleMarketCache.get(cacheKey);
    if (stale) {
      return { status: 200, body: stale };
    }
    return {
      status: 502,
      body: {
        error:
          error instanceof Error ? error.message : 'Unable to fetch live market candlesticks.',
      },
    };
  }
}

async function fetchSingleQuote(meta: MarketSymbolConfig): Promise<MarketQuoteItem> {
  const cached = quoteCache.get(meta.symbol);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.quote;
  }

  if (meta.assetType === 'Crypto' && meta.coinbaseId) {
    try {
      const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(
        meta.coinbaseId
      )}/ticker`;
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
          quoteCache.set(meta.symbol, { expiresAt: Date.now() + 15_000, quote });
          staleQuoteCache.set(meta.symbol, quote);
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

export async function getMarketQuotes(params: {
  symbols?: string;
  refresh?: boolean;
}): Promise<{
  status: number;
  body:
    | { quotes: Record<string, MarketQuoteItem>; failedSymbols: string[]; checkedAt: string }
    | { error: string };
}> {
  const rawSymbols = params.symbols ?? '';
  const forceRefresh = Boolean(params.refresh);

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
    return { status: 400, body: { error: 'No valid market symbols requested.' } };
  }

  if (forceRefresh) {
    requestedConfigs.forEach((cfg) => quoteCache.delete(cfg.symbol));
  }

  const quotes: Record<string, MarketQuoteItem> = {};
  const failedSymbols: string[] = [];

  const BATCH_SIZE = 3;
  for (let i = 0; i < requestedConfigs.length; i += BATCH_SIZE) {
    const batch = requestedConfigs.slice(i, i + BATCH_SIZE);
    const settled = await Promise.allSettled(batch.map((cfg) => fetchSingleQuote(cfg)));
    settled.forEach((outcome, idx) => {
      const sym = batch[idx].symbol;
      if (outcome.status === 'fulfilled') {
        quotes[sym] = outcome.value;
      } else {
        failedSymbols.push(sym);
      }
    });
  }

  return {
    status: 200,
    body: {
      quotes,
      failedSymbols,
      checkedAt: new Date().toISOString(),
    },
  };
}
