export const VENUES = ['binance', 'okx', 'bybit'] as const
export type Venue = (typeof VENUES)[number]

export type MarketKind = 'spot' | 'perp'

export const CANDLE_INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'] as const
export type CandleInterval = (typeof CANDLE_INTERVALS)[number]

export type MarketTarget = {
  market: MarketKind
  instruments: Record<Venue, string | null>
}

export type ResolvedSymbol = {
  asset: string
  targets: MarketTarget[]
}

export type Quote = {
  symbol: string
  venue: Venue
  instrument: string
  market: MarketKind
  price: number
  change24hPct: number | null
  high24h: number | null
  low24h: number | null
  volume24h: number | null
  ts: number
}

export type Candle = {
  openTime: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export type CandleSeries = {
  symbol: string
  venue: Venue
  instrument: string
  market: MarketKind
  interval: CandleInterval
  candles: Candle[]
}

export type RawQuote = Omit<Quote, 'symbol' | 'venue' | 'instrument' | 'market'>
