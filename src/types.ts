export type PageId = 'home' | 'analyze' | 'alerts' | 'learn' | 'about';

export type OverallView = 'Bullish' | 'Bearish' | 'Neutral';
export type ConfidenceLevel = 'Low' | 'Medium' | 'High';

export interface CandlePatternItem {
  name: string;
  where: string;
  explanation: string;
}

export interface CandleAnalysisResult {
  readable: boolean;
  message: string;
  overall: OverallView;
  confidence: ConfidenceLevel;
  patterns: CandlePatternItem[];
  trend: string;
  support_resistance: string;
  summary: string;
}

export type GlossaryCategory = 'Basics' | 'Bullish' | 'Bearish' | 'Neutral';

export type CandleDiagramId =
  | 'green-candle'
  | 'red-candle'
  | 'body'
  | 'wick'
  | 'doji'
  | 'hammer'
  | 'shooting-star'
  | 'engulfing'
  | 'morning-star'
  | 'evening-star';

export interface GlossaryEntry {
  id: CandleDiagramId;
  title: string;
  category: GlossaryCategory;
  signal: string;
  meaning: string;
  clue: string;
}

export type MarketRegion = 'US' | 'India' | 'Crypto';
export type MarketCurrency = 'USD' | 'INR';

export type MarketSymbol = string;
export type MarketTimeframe =
  | '1m'
  | '5m'
  | '15m'
  | '1h'
  | '1w_range'
  | '1mo_range'
  | '3mo_range'
  | '1y_range'
  | '5y_range';

export interface MarketSymbolMeta {
  symbol: MarketSymbol;
  shortLabel: string;
  name: string;
  assetType: 'Crypto' | 'Stock';
  marketRegion: MarketRegion;
  currency: MarketCurrency;
  exchangeLabel: string;
  isCustom?: boolean;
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

export interface MarketCandlesResponse {
  symbol: MarketSymbol;
  name: string;
  assetType: 'Crypto' | 'Stock';
  marketRegion: MarketRegion;
  timeframe: MarketTimeframe;
  currency: MarketCurrency;
  exchangeLabel?: string;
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

export interface MarketSelection {
  symbol: MarketSymbol;
  timeframe: MarketTimeframe;
}

export interface MarketQuote {
  symbol: MarketSymbol;
  name: string;
  assetType: 'Crypto' | 'Stock';
  marketRegion: MarketRegion;
  currency: MarketCurrency;
  price: number;
  source: string;
  updatedAt: string;
}

export interface PriceAlert {
  id: string;
  symbol: MarketSymbol;
  highPrice: number | null;
  lowPrice: number | null;
  note: string;
  enabled: boolean;
  createdAt: string;
  lastTriggeredAt: string | null;
  lastTriggeredSide: 'high' | 'low' | null;
  lastTriggeredPrice: number | null;
}

export interface AlertNotification {
  id: string;
  alertId: string;
  symbol: MarketSymbol;
  side: 'high' | 'low';
  targetPrice: number;
  triggeredPrice: number;
  triggeredAt: string;
  note: string;
  read: boolean;
}

export interface CreateAlertInput {
  symbol: MarketSymbol;
  highPrice: number | null;
  lowPrice: number | null;
  note?: string;
}
