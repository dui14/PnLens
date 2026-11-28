import { computeIndicators, requiredWarmup, type IndicatorSpec } from '@/lib/engines/indicators'
import { getCandles, VENUE_CLIENTS } from '@/lib/market'
import type { CandleInterval } from '@/lib/market'
import { VENUE_DISPLAY_NAMES } from '@/lib/market/constants'

export const INDICATORS_UNAVAILABLE_REASON = 'No candle data available for this symbol on the supported venues'

export type TechnicalIndicatorsArgs = {
  symbol: string
  interval: CandleInterval
  indicators: IndicatorSpec[]
  candles: number
}

export async function getTechnicalIndicatorsTool(
  args: TechnicalIndicatorsArgs
): Promise<Record<string, unknown>> {
  const limit = Math.max(args.candles, requiredWarmup(args.indicators))
  const series = await getCandles(args.symbol, args.interval, limit)

  if (!series) {
    return { unavailable: true, symbol: args.symbol, reason: INDICATORS_UNAVAILABLE_REASON }
  }

  const { summary, indicators } = computeIndicators(series.candles, args.indicators)

  return {
    symbol: series.symbol,
    venue: series.venue,
    source: VENUE_DISPLAY_NAMES[series.venue],
    instrument: series.instrument,
    market: series.market,
    interval: series.interval,
    url: VENUE_CLIENTS[series.venue].tradeUrl(series.instrument, series.market),
    summary,
    indicators,
  }
}
