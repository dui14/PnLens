import { describe, expect, it } from 'vitest'
import {
  bollinger,
  computeIndicators,
  ema,
  indicatorSpecSchema,
  macd,
  requiredWarmup,
  rsi,
  sma,
  type Candle,
  type IndicatorSpec,
} from '@/lib/engines/indicators'

const WILDER_CLOSES = [
  44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28, 46.0, 46.03,
  46.41, 46.22, 45.64, 46.21, 46.25, 45.71, 46.45, 45.78, 45.35, 44.03, 44.18, 44.22, 44.57, 43.42, 42.66, 43.13,
]
const WILDER_RSI_14 = [
  70.53, 66.32, 66.55, 69.41, 66.36, 57.97, 62.93, 63.26, 56.06, 62.38, 54.71, 50.42, 39.99, 41.46, 41.87, 45.46, 37.3,
  33.08, 37.77,
]

const EMA_CLOSES = [
  22.27, 22.19, 22.08, 22.17, 22.18, 22.13, 22.23, 22.43, 22.24, 22.29, 22.15, 22.39, 22.38, 22.61, 23.36, 24.05, 23.75,
  23.83, 23.95, 23.63, 23.82, 23.87, 23.65, 23.19, 23.1, 23.33, 22.68, 23.1, 22.4, 22.17,
]
const EMA_10_EXPECTED = [
  22.22, 22.21, 22.24, 22.27, 22.33, 22.52, 22.8, 22.97, 23.13, 23.28, 23.34, 23.43, 23.51, 23.54, 23.47, 23.4, 23.39,
  23.26, 23.23, 23.08, 22.92,
]

const ONE_TO_TWENTY = Array.from({ length: 20 }, (_, i) => i + 1)
const EMA_REFERENCE_TOLERANCE = 0.01
const RSI_REFERENCE_TOLERANCE = 0.1

function candlesFrom(closes: number[], volume = 100): Candle[] {
  return closes.map((close, i) => ({
    openTime: i * 60000,
    open: close,
    high: close + 1,
    low: close - 1,
    close,
    volume,
  }))
}

function spec(input: unknown): IndicatorSpec {
  return indicatorSpecSchema.parse(input)
}

describe('sma', () => {
  it('averages windows and leaves warm-up null', () => {
    const out = sma([1, 2, 3, 4, 5], 3)
    expect(out).toEqual([null, null, 2, 3, 4])
  })

  it('returns all null when period exceeds length', () => {
    expect(sma([1, 2], 5)).toEqual([null, null])
  })

  it('first value of the 10 period reference equals 22.221', () => {
    expect(sma(EMA_CLOSES, 10)[9]).toBeCloseTo(22.221, 3)
  })
})

describe('ema', () => {
  it('matches the 10 period reference series', () => {
    const out = ema(EMA_CLOSES, 10)
    expect(out.slice(0, 9).every((v) => v === null)).toBe(true)
    EMA_10_EXPECTED.forEach((expected, i) => {
      expect(Math.abs((out[9 + i] as number) - expected)).toBeLessThan(EMA_REFERENCE_TOLERANCE)
    })
  })

  it('seeds with the SMA of the first period values', () => {
    expect(ema([2, 4, 6, 8], 3)[2]).toBeCloseTo(4, 10)
    expect(ema([2, 4, 6, 8], 3)[3]).toBeCloseTo(8 * 0.5 + 4 * 0.5, 10)
  })

  it('returns all null when period exceeds length', () => {
    expect(ema([1, 2, 3], 5)).toEqual([null, null, null])
  })
})

describe('rsi', () => {
  it('matches the Wilder RSI(14) reference series', () => {
    const out = rsi(WILDER_CLOSES, 14)
    expect(out.slice(0, 14).every((v) => v === null)).toBe(true)
    WILDER_RSI_14.forEach((expected, i) => {
      expect(Math.abs((out[14 + i] as number) - expected)).toBeLessThan(RSI_REFERENCE_TOLERANCE)
    })
  })

  it('returns all null when series is not longer than period', () => {
    expect(rsi([1, 2, 3], 3)).toEqual([null, null, null])
  })

  it('is 50 for a constant series and 100 for only gains', () => {
    expect(rsi(new Array(20).fill(5), 14)[19]).toBe(50)
    expect(rsi(ONE_TO_TWENTY, 14)[19]).toBe(100)
  })
})

describe('macd', () => {
  const closes = Array.from({ length: 80 }, (_, i) => 100 + Math.sin(i / 5) * 10 + i * 0.1)

  it('aligns outputs and nulls warm-up', () => {
    const out = macd(closes, 12, 26, 9)
    expect(out.macd).toHaveLength(closes.length)
    expect(out.macd.slice(0, 25).every((v) => v === null)).toBe(true)
    expect(out.macd[25]).not.toBeNull()
    expect(out.signal.slice(0, 33).every((v) => v === null)).toBe(true)
    expect(out.signal[33]).not.toBeNull()
  })

  it('equals fast EMA minus slow EMA and histogram equals macd minus signal', () => {
    const out = macd(closes, 12, 26, 9)
    const fast = ema(closes, 12)
    const slow = ema(closes, 26)
    const last = closes.length - 1
    expect(out.macd[last]).toBeCloseTo((fast[last] as number) - (slow[last] as number), 10)
    expect(out.histogram[last]).toBeCloseTo((out.macd[last] as number) - (out.signal[last] as number), 10)
  })

  it('is zero for a constant series', () => {
    const out = macd(new Array(60).fill(7), 12, 26, 9)
    expect(out.macd[59]).toBeCloseTo(0, 10)
    expect(out.histogram[59]).toBeCloseTo(0, 10)
  })
})

describe('bollinger', () => {
  it('uses population standard deviation', () => {
    const out = bollinger(ONE_TO_TWENTY, 20, 2)
    const std = Math.sqrt((20 * 20 - 1) / 12)
    expect(out.middle[19]).toBeCloseTo(10.5, 10)
    expect(out.upper[19]).toBeCloseTo(10.5 + 2 * std, 10)
    expect(out.lower[19]).toBeCloseTo(10.5 - 2 * std, 10)
    expect(out.bandwidth[19]).toBeCloseTo((4 * std) / 10.5, 10)
    expect(out.percentB[19]).toBeCloseTo((20 - (10.5 - 2 * std)) / (4 * std), 10)
    expect(out.middle.slice(0, 19).every((v) => v === null)).toBe(true)
  })

  it('handles zero variance without NaN', () => {
    const out = bollinger(new Array(20).fill(5), 20, 2)
    expect(out.upper[19]).toBe(5)
    expect(out.lower[19]).toBe(5)
    expect(out.bandwidth[19]).toBe(0)
    expect(out.percentB[19]).toBeNull()
  })

  it('returns all null when period exceeds length', () => {
    expect(bollinger([1, 2, 3], 20, 2).middle).toEqual([null, null, null])
  })
})

describe('indicatorSpecSchema', () => {
  it('applies defaults', () => {
    expect(indicatorSpecSchema.parse({ type: 'EMA' })).toEqual({ type: 'EMA', period: 20 })
    expect(indicatorSpecSchema.parse({ type: 'SMA' })).toEqual({ type: 'SMA', period: 20 })
    expect(indicatorSpecSchema.parse({ type: 'RSI' })).toEqual({ type: 'RSI', period: 14 })
    expect(indicatorSpecSchema.parse({ type: 'MACD' })).toEqual({ type: 'MACD', fast: 12, slow: 26, signal: 9 })
    expect(indicatorSpecSchema.parse({ type: 'BB' })).toEqual({ type: 'BB', period: 20, stdDev: 2 })
    expect(indicatorSpecSchema.parse({ type: 'VOLUME' })).toEqual({ type: 'VOLUME', period: 20 })
  })

  it('rejects out-of-bounds values', () => {
    expect(indicatorSpecSchema.safeParse({ type: 'EMA', period: 0 }).success).toBe(false)
    expect(indicatorSpecSchema.safeParse({ type: 'EMA', period: 201 }).success).toBe(false)
    expect(indicatorSpecSchema.safeParse({ type: 'EMA', period: 2.5 }).success).toBe(false)
    expect(indicatorSpecSchema.safeParse({ type: 'BB', stdDev: 0.1 }).success).toBe(false)
    expect(indicatorSpecSchema.safeParse({ type: 'BB', stdDev: 5 }).success).toBe(false)
    expect(indicatorSpecSchema.safeParse({ type: 'FOO' }).success).toBe(false)
  })

  it('rejects MACD with fast not less than slow', () => {
    expect(indicatorSpecSchema.safeParse({ type: 'MACD', fast: 26, slow: 26 }).success).toBe(false)
    expect(indicatorSpecSchema.safeParse({ type: 'MACD', fast: 30, slow: 26 }).success).toBe(false)
    expect(indicatorSpecSchema.safeParse({ type: 'MACD', fast: 5, slow: 10, signal: 3 }).success).toBe(true)
  })
})

describe('requiredWarmup', () => {
  it('grows with the slowest indicator and includes the tail', () => {
    const small = requiredWarmup([spec({ type: 'SMA', period: 10 })])
    const large = requiredWarmup([spec({ type: 'SMA', period: 10 }), spec({ type: 'MACD' })])
    expect(large).toBeGreaterThan(small)
    expect(large).toBeGreaterThanOrEqual(26 + 9)
    expect(requiredWarmup([])).toBe(5)
  })
})

describe('computeIndicators', () => {
  it('computes ids, latest and derived facts for an uptrend', () => {
    const candles = candlesFrom(Array.from({ length: 60 }, (_, i) => 100 + i))
    const out = computeIndicators(
      candles,
      [spec({ type: 'EMA', period: 10 }), spec({ type: 'RSI' }), spec({ type: 'BB' }), spec({ type: 'VOLUME' })],
    )
    const [maRes, rsiRes, bbRes, volRes] = out.indicators
    expect(maRes).toMatchObject({ id: 'EMA(10)', priceVsMa: 'above', slope: 'up' })
    expect(maRes.type === 'EMA' && maRes.tail).toHaveLength(5)
    expect(rsiRes).toMatchObject({ id: 'RSI(14)', latest: 100, zone: 'overbought' })
    expect(bbRes).toMatchObject({ id: 'BB(20,2)', position: 'inside' })
    expect(volRes).toMatchObject({ id: 'VOLUME(20)', latest: 100, ratioToAverage: 1 })
    expect(out.summary.lastClose).toBe(159)
    expect(out.summary.candleCount).toBe(60)
    expect(out.summary.lastCandles).toHaveLength(30)
    expect(out.summary.periodHigh).toBe(160)
    expect(out.summary.periodLow).toBe(129)
  })

  it('reports downtrend and oversold', () => {
    const candles = candlesFrom(Array.from({ length: 60 }, (_, i) => 200 - i))
    const out = computeIndicators(candles, [spec({ type: 'SMA', period: 10 }), spec({ type: 'RSI' })])
    expect(out.indicators[0]).toMatchObject({ priceVsMa: 'below', slope: 'down' })
    expect(out.indicators[1]).toMatchObject({ latest: 0, zone: 'oversold' })
  })

  it('detects the latest MACD cross and bars since', () => {
    const closes = Array.from({ length: 90 }, (_, i) => 100 + Math.sin(i / 5) * 10)
    const out = computeIndicators(candlesFrom(closes), [spec({ type: 'MACD' })])
    const res = out.indicators[0]
    if (res.type !== 'MACD' || res.lastCross === null) throw new Error('expected a MACD cross')
    const hist = macd(closes, 12, 26, 9).histogram
    const crossIndex = closes.length - 1 - res.lastCross.barsAgo
    const before = hist[crossIndex - 1] as number
    const at = hist[crossIndex] as number
    if (res.lastCross.direction === 'bullish') {
      expect(before <= 0 && at > 0).toBe(true)
    } else {
      expect(before >= 0 && at < 0).toBe(true)
    }
    const afterSigns = hist.slice(crossIndex).every((v) => (v as number) * at >= 0)
    expect(afterSigns).toBe(true)
  })

  it('does not report a MACD cross for floating noise around zero', () => {
    const closes = Array.from({ length: 120 }, (_, i) => 100 + (i % 2 === 0 ? 1e-12 : -1e-12))
    const hist = macd(closes, 12, 26, 9).histogram.filter((v): v is number => v !== null)
    expect(hist.some((v) => v > 0)).toBe(true)
    expect(hist.some((v) => v < 0)).toBe(true)
    const out = computeIndicators(candlesFrom(closes), [spec({ type: 'MACD' })])
    const res = out.indicators[0]
    if (res.type !== 'MACD') throw new Error('expected MACD result')
    expect(res.lastCross).toBeNull()
  })

  it('returns nulls when there are too few candles', () => {
    const out = computeIndicators(candlesFrom([1, 2, 3]), [spec({ type: 'EMA' }), spec({ type: 'MACD' }), spec({ type: 'BB' })])
    expect(out.indicators[0]).toMatchObject({ latest: null, priceVsMa: null, slope: null })
    expect(out.indicators[1]).toMatchObject({ lastCross: null })
    expect(out.indicators[2]).toMatchObject({ position: null })
  })

  it('handles empty candles', () => {
    const out = computeIndicators([], [spec({ type: 'RSI' })])
    expect(out.summary).toMatchObject({ lastClose: null, periodHigh: null, candleCount: 0, lastCandles: [] })
    expect(out.indicators[0]).toMatchObject({ latest: null, zone: null })
  })

  it('flags price outside the bands', () => {
    const closes = [...new Array(25).fill(100), 130]
    const out = computeIndicators(candlesFrom(closes), [spec({ type: 'BB' })])
    expect(out.indicators[0]).toMatchObject({ position: 'above_upper' })
  })
})
