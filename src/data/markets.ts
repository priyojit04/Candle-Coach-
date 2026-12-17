import type { MarketCurrency, MarketRegion, MarketSymbol, MarketSymbolMeta } from '../types';

const CUSTOM_MARKETS_STORAGE_KEY = 'candle_coach_custom_markets_v1';

export const TRACKED_MARKETS: MarketSymbolMeta[] = [
  // US Market
  { symbol: 'AAPL', shortLabel: 'AAPL', name: 'Apple Inc.', assetType: 'Stock', marketRegion: 'US', currency: 'USD', exchangeLabel: 'NASDAQ' },
  { symbol: 'NVDA', shortLabel: 'NVDA', name: 'NVIDIA Corp.', assetType: 'Stock', marketRegion: 'US', currency: 'USD', exchangeLabel: 'NASDAQ' },
  { symbol: 'MSFT', shortLabel: 'MSFT', name: 'Microsoft Corp.', assetType: 'Stock', marketRegion: 'US', currency: 'USD', exchangeLabel: 'NASDAQ' },
  { symbol: 'SPY', shortLabel: 'SPY', name: 'S&P 500 ETF', assetType: 'Stock', marketRegion: 'US', currency: 'USD', exchangeLabel: 'NYSE Arca' },
  // India Market (NSE)
  { symbol: '^NSEI', shortLabel: 'NIFTY 50', name: 'NIFTY 50 Index', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India' },
  { symbol: 'RELIANCE.NS', shortLabel: 'RELIANCE', name: 'Reliance Industries', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India' },
  { symbol: 'TCS.NS', shortLabel: 'TCS', name: 'Tata Consultancy Services', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India' },
  { symbol: 'HDFCBANK.NS', shortLabel: 'HDFCBANK', name: 'HDFC Bank Ltd.', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India' },
  { symbol: 'INFY.NS', shortLabel: 'INFY', name: 'Infosys Ltd.', assetType: 'Stock', marketRegion: 'India', currency: 'INR', exchangeLabel: 'NSE India' },
  // Crypto
  { symbol: 'BTC-USD', shortLabel: 'BTC', name: 'Bitcoin', assetType: 'Crypto', marketRegion: 'Crypto', currency: 'USD', exchangeLabel: 'Coinbase' },
  { symbol: 'ETH-USD', shortLabel: 'ETH', name: 'Ethereum', assetType: 'Crypto', marketRegion: 'Crypto', currency: 'USD', exchangeLabel: 'Coinbase' },
  { symbol: 'SOL-USD', shortLabel: 'SOL', name: 'Solana', assetType: 'Crypto', marketRegion: 'Crypto', currency: 'USD', exchangeLabel: 'Coinbase' },
];

export function loadCustomMarkets(): MarketSymbolMeta[] {
  try {
    const raw = localStorage.getItem(CUSTOM_MARKETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as MarketSymbolMeta[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomMarkets(markets: MarketSymbolMeta[]): void {
  try {
    localStorage.setItem(CUSTOM_MARKETS_STORAGE_KEY, JSON.stringify(markets.slice(0, 24)));
  } catch {
    // Ignore storage quota issues
  }
}

export function inferCurrencyFromSymbol(symbol: string): MarketCurrency {
  const upper = symbol.toUpperCase();
  if (upper.endsWith('.NS') || upper.endsWith('.BO') || upper === '^NSEI' || upper === '^BSESN') {
    return 'INR';
  }
  return 'USD';
}

export function inferRegionFromSymbol(symbol: string): MarketRegion {
  const upper = symbol.toUpperCase();
  if (upper.endsWith('.NS') || upper.endsWith('.BO') || upper === '^NSEI' || upper === '^BSESN') {
    return 'India';
  }
  if (upper.endsWith('-USD')) {
    return 'Crypto';
  }
  return 'US';
}

export function formatShortLabel(symbol: string): string {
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

export function getMarketMeta(
  symbol: MarketSymbol,
  customMarkets: MarketSymbolMeta[] = []
): MarketSymbolMeta {
  const upper = symbol.toUpperCase();
  const preset = TRACKED_MARKETS.find((m) => m.symbol.toUpperCase() === upper);
  if (preset) return preset;

  const custom = customMarkets.find((m) => m.symbol.toUpperCase() === upper);
  if (custom) return custom;

  const region = inferRegionFromSymbol(upper);
  const currency = inferCurrencyFromSymbol(upper);
  return {
    symbol: upper,
    shortLabel: formatShortLabel(upper),
    name: upper,
    assetType: region === 'Crypto' ? 'Crypto' : 'Stock',
    marketRegion: region,
    currency,
    exchangeLabel: region === 'India' ? 'NSE / BSE' : region === 'Crypto' ? 'Crypto' : 'US Market',
    isCustom: true,
  };
}
