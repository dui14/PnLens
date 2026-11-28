import { cacheGet, cacheSet } from './cache'
import { CANDLE_CACHE_TTL_MS, DEFAULT_CANDLE_LIMIT, MAX_CANDLE_LIMIT, QUOTE_CACHE_TTL_MS } from './constants'
import { resolveSymbol } from './symbols'
import { VENUES } from './types'
import type { CandleInterval, CandleSeries, Quote } from './types'
import { VENUE_CLIENTS } from './venues'

export { canonicalAsset, isKnownAsset, resolveSymbol } from './symbols'
export { cacheClear } from './cache'
export { DEFAULT_CANDLE_LIMIT, MAX_CANDLE_LIMIT } from './constants'
export { VENUE_CLIENTS } from './venues'
export * from './types'

export async function getQuote(symbol: string): Promise<Quote | null> {
  const resolved = resolveSymbol(symbol)
  if (!resolved) return null

  const key = `quote:${resolved.asset}`
  const cached = cacheGet<Quote>(key)
  if (cached) return cached

  for (const venue of VENUES) {
    for (const target of resolved.targets) {
      const instrument = target.instruments[venue]
      if (!instrument) continue
      try {
        const raw = await VENUE_CLIENTS[venue].quote(instrument, target.market)
        const quote: Quote = { symbol: resolved.asset, venue, instrument, market: target.market, ...raw }
        cacheSet(key, quote, QUOTE_CACHE_TTL_MS)
        return quote
      } catch {
        continue
      }
    }
  }
  return null
}

export async function getCandles(
  symbol: string,
  interval: CandleInterval,
  limit: number = DEFAULT_CANDLE_LIMIT
): Promise<CandleSeries | null> {
  const resolved = resolveSymbol(symbol)
  if (!resolved) return null

  const bounded = Math.min(Math.max(1, Math.trunc(limit)), MAX_CANDLE_LIMIT)
  const key = `candles:${resolved.asset}:${interval}:${bounded}`
  const cached = cacheGet<CandleSeries>(key)
  if (cached) return cached

  for (const venue of VENUES) {
    for (const target of resolved.targets) {
      const instrument = target.instruments[venue]
      if (!instrument) continue
      try {
        const candles = await VENUE_CLIENTS[venue].candles(instrument, target.market, interval, bounded)
        if (candles.length === 0) continue
        const series: CandleSeries = { symbol: resolved.asset, venue, instrument, market: target.market, interval, candles }
        cacheSet(key, series, CANDLE_CACHE_TTL_MS)
        return series
      } catch {
        continue
      }
    }
  }
  return null
}
