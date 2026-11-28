import type { CandleInterval, MarketKind, Venue } from './types'

export const QUOTE_CACHE_TTL_MS = 15_000
export const CANDLE_CACHE_TTL_MS = 30_000
export const CACHE_MAX_ENTRIES = 500
export const REQUEST_TIMEOUT_MS = 6_000
export const MAX_CANDLE_LIMIT = 1000
export const DEFAULT_CANDLE_LIMIT = 100
export const OKX_CANDLES_PAGE_SIZE = 300
export const OKX_MAX_PAGES = 4
export const QUOTE_ASSET = 'USDT'

export const BINANCE_SPOT_BASE_URL = 'https://data-api.binance.vision'
export const BINANCE_FUTURES_BASE_URL = 'https://fapi.binance.com'
export const OKX_BASE_URL = 'https://www.okx.com'
export const BYBIT_BASE_URL = 'https://api.bybit.com'

export const OKX_SUCCESS_CODE = '0'
export const BYBIT_SUCCESS_CODE = 0

export const VENUE_DISPLAY_NAMES: Record<Venue, string> = {
  binance: 'Binance',
  okx: 'OKX',
  bybit: 'Bybit',
}

export const BINANCE_INTERVALS: Record<CandleInterval, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1h': '1h',
  '4h': '4h',
  '1d': '1d',
  '1w': '1w',
}

export const OKX_INTERVALS: Record<CandleInterval, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1h': '1H',
  '4h': '4H',
  '1d': '1D',
  '1w': '1W',
}

export const BYBIT_INTERVALS: Record<CandleInterval, string> = {
  '1m': '1',
  '5m': '5',
  '15m': '15',
  '1h': '60',
  '4h': '240',
  '1d': 'D',
  '1w': 'W',
}

export const BYBIT_CATEGORY: Record<MarketKind, string> = {
  spot: 'spot',
  perp: 'linear',
}

export const PERCENT_MULTIPLIER = 100

type PerpAsset = {
  binance: string
  okx: string
  bybit: string
}

export const PERP_ASSETS: Record<string, PerpAsset> = {
  NVDA: { binance: 'NVDAUSDT', okx: 'NVDA-USDT-SWAP', bybit: 'NVDAUSDT' },
  TSLA: { binance: 'TSLAUSDT', okx: 'TSLA-USDT-SWAP', bybit: 'TSLAUSDT' },
  AAPL: { binance: 'AAPLUSDT', okx: 'AAPL-USDT-SWAP', bybit: 'AAPLUSDT' },
  SPY: { binance: 'SPYUSDT', okx: 'SPY-USDT-SWAP', bybit: 'SPYUSDT' },
  QQQ: { binance: 'QQQUSDT', okx: 'QQQ-USDT-SWAP', bybit: 'QQQUSDT' },
  XAU: { binance: 'XAUUSDT', okx: 'XAU-USDT-SWAP', bybit: 'XAUTUSDT' },
  XAG: { binance: 'XAGUSDT', okx: 'XAG-USDT-SWAP', bybit: 'XAGUSDT' },
}

export const SYMBOL_ALIASES: Record<string, string> = {
  GOLD: 'XAU',
  XAUUSD: 'XAU',
  XAUT: 'XAU',
  SILVER: 'XAG',
  XAGUSD: 'XAG',
  BITCOIN: 'BTC',
  ETHEREUM: 'ETH',
  SOLANA: 'SOL',
  NASDAQ: 'QQQ',
  SP500: 'SPY',
  SPX: 'SPY',
}

export const KNOWN_CRYPTO_ASSETS: readonly string[] = [
  'BTC',
  'ETH',
  'SOL',
  'BNB',
  'XRP',
  'DOGE',
  'ADA',
  'AVAX',
  'LINK',
  'DOT',
  'LTC',
  'TRX',
  'TON',
  'SUI',
  'ARB',
  'OP',
  'PEPE',
  'SHIB',
]

export const QUOTE_SUFFIXES: readonly string[] = ['USDT', 'USDC', 'USD']
export const MIN_BASE_SYMBOL_LENGTH = 2

export const SYMBOL_QUERY_STOPWORDS: ReadonlySet<string> = new Set([
  'PRICE',
  'NEWS',
  'TODAY',
  'MARKET',
  'ACTION',
  'ANALYSIS',
  'ONCHAIN',
  'STRATEGY',
  'TRADING',
  'USDT',
  'USD',
  'THE',
  'AND',
  'FOR',
  'WHAT',
  'HOW',
  'IS',
  'OF',
])

export const MAX_TOOL_SYMBOLS = 10
export const QUERY_SYMBOL_PATTERN = /[A-Za-z]{2,10}/g
