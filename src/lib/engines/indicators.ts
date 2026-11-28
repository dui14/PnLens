import { z } from 'zod'

export type Candle = {
  openTime: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export type Series = (number | null)[]

export const INDICATOR_LIMITS = {
  period: { min: 2, max: 200 },
  stdDev: { min: 0.5, max: 4 },
} as const

export const INDICATOR_DEFAULTS = {
  maPeriod: 20,
  rsiPeriod: 14,
  macdFast: 12,
  macdSlow: 26,
  macdSignal: 9,
  bbPeriod: 20,
  bbStdDev: 2,
  volumePeriod: 20,
} as const

export const RSI_OVERBOUGHT = 70
export const RSI_OVERSOLD = 30
export const RSI_FLAT = 50
export const RSI_MAX = 100
export const TAIL_LENGTH = 5
export const CANDLE_SUMMARY_LENGTH = 30
export const OUTPUT_SIGNIFICANT_DIGITS = 8
export const EMA_WARMUP_FACTOR = 3
export const RSI_WARMUP_FACTOR = 4
export const SLOPE_FLAT_EPSILON = 0
export const MACD_CROSS_EPSILON = 1e-9
export const MACD_SCALE_FLOOR = 1e-12

const periodSchema = (fallback: number) =>
  z.number().int().min(INDICATOR_LIMITS.period.min).max(INDICATOR_LIMITS.period.max).default(fallback)

const stdDevSchema = z
  .number()
  .min(INDICATOR_LIMITS.stdDev.min)
  .max(INDICATOR_LIMITS.stdDev.max)
  .default(INDICATOR_DEFAULTS.bbStdDev)

export const indicatorSpecSchema = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('EMA'), period: periodSchema(INDICATOR_DEFAULTS.maPeriod) }),
    z.object({ type: z.literal('SMA'), period: periodSchema(INDICATOR_DEFAULTS.maPeriod) }),
    z.object({ type: z.literal('RSI'), period: periodSchema(INDICATOR_DEFAULTS.rsiPeriod) }),
    z.object({
      type: z.literal('MACD'),
      fast: periodSchema(INDICATOR_DEFAULTS.macdFast),
      slow: periodSchema(INDICATOR_DEFAULTS.macdSlow),
      signal: periodSchema(INDICATOR_DEFAULTS.macdSignal),
    }),
    z.object({ type: z.literal('BB'), period: periodSchema(INDICATOR_DEFAULTS.bbPeriod), stdDev: stdDevSchema }),
    z.object({ type: z.literal('VOLUME'), period: periodSchema(INDICATOR_DEFAULTS.volumePeriod) }),
  ])
  .superRefine((spec, ctx) => {
    if (spec.type === 'MACD' && spec.fast >= spec.slow) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fast'], message: 'fast must be less than slow' })
    }
  })

export type IndicatorSpec = z.infer<typeof indicatorSpecSchema>
export type IndicatorSpecInput = z.input<typeof indicatorSpecSchema>

export type MacdSeries = { macd: Series; signal: Series; histogram: Series }
export type BollingerSeries = { middle: Series; upper: Series; lower: Series; bandwidth: Series; percentB: Series }

function nullSeries(length: number): Series {
  return new Array<number | null>(length).fill(null)
}

export function sma(values: Series, period: number): Series {
  const out = nullSeries(values.length)
  if (period < 1) return out
  for (let i = period - 1; i < values.length; i++) {
    let sum = 0
    let valid = true
    for (let j = i - period + 1; j <= i; j++) {
      const v = values[j]
      if (v === null) {
        valid = false
        break
      }
      sum += v
    }
    if (valid) out[i] = sum / period
  }
  return out
}

export function ema(values: Series, period: number): Series {
  const out = nullSeries(values.length)
  if (period < 1) return out
  const start = values.findIndex((v) => v !== null)
  if (start === -1 || values.length - start < period) return out
  const seedEnd = start + period - 1
  let seed = 0
  for (let i = start; i <= seedEnd; i++) seed += values[i] as number
  let prev = seed / period
  out[seedEnd] = prev
  const k = 2 / (period + 1)
  for (let i = seedEnd + 1; i < values.length; i++) {
    prev = (values[i] as number) * k + prev * (1 - k)
    out[i] = prev
  }
  return out
}

function rsiValue(avgGain: number, avgLoss: number): number {
  if (avgLoss === 0) return avgGain === 0 ? RSI_FLAT : RSI_MAX
  return RSI_MAX - RSI_MAX / (1 + avgGain / avgLoss)
}

export function rsi(closes: number[], period: number): Series {
  const out = nullSeries(closes.length)
  if (period < 1 || closes.length <= period) return out
  let gain = 0
  let loss = 0
  for (let i = 1; i <= period; i++) {
    const change = closes[i] - closes[i - 1]
    if (change >= 0) gain += change
    else loss -= change
  }
  let avgGain = gain / period
  let avgLoss = loss / period
  out[period] = rsiValue(avgGain, avgLoss)
  for (let i = period + 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1]
    avgGain = (avgGain * (period - 1) + Math.max(change, 0)) / period
    avgLoss = (avgLoss * (period - 1) + Math.max(-change, 0)) / period
    out[i] = rsiValue(avgGain, avgLoss)
  }
  return out
}

export function macd(closes: number[], fast: number, slow: number, signal: number): MacdSeries {
  const fastEma = ema(closes, fast)
  const slowEma = ema(closes, slow)
  const line: Series = closes.map((_, i) => {
    const f = fastEma[i]
    const s = slowEma[i]
    return f === null || s === null ? null : f - s
  })
  const signalLine = ema(line, signal)
  const histogram: Series = line.map((m, i) => {
    const s = signalLine[i]
    return m === null || s === null ? null : m - s
  })
  return { macd: line, signal: signalLine, histogram }
}

export function bollinger(closes: number[], period: number, stdDev: number): BollingerSeries {
  const middle = sma(closes, period)
  const upper = nullSeries(closes.length)
  const lower = nullSeries(closes.length)
  const bandwidth = nullSeries(closes.length)
  const percentB = nullSeries(closes.length)
  for (let i = 0; i < closes.length; i++) {
    const mid = middle[i]
    if (mid === null) continue
    let variance = 0
    for (let j = i - period + 1; j <= i; j++) variance += (closes[j] - mid) ** 2
    const offset = Math.sqrt(variance / period) * stdDev
    upper[i] = mid + offset
    lower[i] = mid - offset
    bandwidth[i] = mid === 0 ? null : (2 * offset) / mid
    percentB[i] = offset === 0 ? null : (closes[i] - (mid - offset)) / (2 * offset)
  }
  return { middle, upper, lower, bandwidth, percentB }
}

export function volumeSma(volumes: number[], period: number): Series {
  return sma(volumes, period)
}

export type Direction = 'up' | 'down' | 'flat'
export type CrossDirection = 'bullish' | 'bearish'

export type MaResult = {
  id: string
  type: 'EMA' | 'SMA'
  latest: number | null
  previous: number | null
  tail: Series
  priceVsMa: 'above' | 'below' | 'at' | null
  slope: Direction | null
}

export type RsiResult = {
  id: string
  type: 'RSI'
  latest: number | null
  previous: number | null
  tail: Series
  zone: 'overbought' | 'oversold' | 'neutral' | null
}

export type MacdPoint = { macd: number | null; signal: number | null; histogram: number | null }

export type MacdResult = {
  id: string
  type: 'MACD'
  latest: MacdPoint
  previous: MacdPoint
  tail: MacdPoint[]
  lastCross: { direction: CrossDirection; barsAgo: number } | null
}

export type BbPoint = {
  middle: number | null
  upper: number | null
  lower: number | null
  bandwidth: number | null
  percentB: number | null
}

export type BbResult = {
  id: string
  type: 'BB'
  latest: BbPoint
  previous: BbPoint
  tail: BbPoint[]
  position: 'above_upper' | 'inside' | 'below_lower' | null
}

export type VolumeResult = {
  id: string
  type: 'VOLUME'
  latest: number | null
  previous: number | null
  tail: Series
  lastVolume: number | null
  ratioToAverage: number | null
}

export type IndicatorResult = MaResult | RsiResult | MacdResult | BbResult | VolumeResult

export type CandleSummary = {
  lastClose: number | null
  periodHigh: number | null
  periodLow: number | null
  candleCount: number
  lastCandles: Candle[]
}

export type IndicatorOutput = {
  summary: CandleSummary
  indicators: IndicatorResult[]
}

export type ComputeOptions = {
  tailLength?: number
  summaryLength?: number
}

function roundValue(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null
  return Number(value.toPrecision(OUTPUT_SIGNIFICANT_DIGITS))
}

function roundSeries(series: Series): Series {
  return series.map(roundValue)
}

function lastOf<T>(items: T[], offset = 0): T | undefined {
  return items[items.length - 1 - offset]
}

function tailOf<T>(items: T[], length: number): T[] {
  return length > 0 ? items.slice(-length) : []
}

function direction(delta: number): Direction {
  if (delta > SLOPE_FLAT_EPSILON) return 'up'
  if (delta < -SLOPE_FLAT_EPSILON) return 'down'
  return 'flat'
}

export function indicatorId(spec: IndicatorSpec): string {
  switch (spec.type) {
    case 'MACD':
      return `MACD(${spec.fast},${spec.slow},${spec.signal})`
    case 'BB':
      return `BB(${spec.period},${spec.stdDev})`
    default:
      return `${spec.type}(${spec.period})`
  }
}

export function requiredWarmup(specs: IndicatorSpec[], tailLength: number = TAIL_LENGTH): number {
  const needs = specs.map((spec) => {
    switch (spec.type) {
      case 'EMA':
        return spec.period * EMA_WARMUP_FACTOR
      case 'RSI':
        return spec.period * RSI_WARMUP_FACTOR + 1
      case 'MACD':
        return spec.slow * EMA_WARMUP_FACTOR + spec.signal
      default:
        return spec.period
    }
  })
  return Math.max(0, ...needs) + tailLength
}

function maResult(spec: IndicatorSpec & { type: 'EMA' | 'SMA' }, closes: number[], tailLength: number): MaResult {
  const series = spec.type === 'EMA' ? ema(closes, spec.period) : sma(closes, spec.period)
  const latest = lastOf(series) ?? null
  const previous = lastOf(series, 1) ?? null
  const lastClose = lastOf(closes)
  let priceVsMa: MaResult['priceVsMa'] = null
  if (latest !== null && lastClose !== undefined) {
    priceVsMa = lastClose > latest ? 'above' : lastClose < latest ? 'below' : 'at'
  }
  return {
    id: indicatorId(spec),
    type: spec.type,
    latest: roundValue(latest),
    previous: roundValue(previous),
    tail: roundSeries(tailOf(series, tailLength)),
    priceVsMa,
    slope: latest !== null && previous !== null ? direction(latest - previous) : null,
  }
}

function rsiResult(spec: IndicatorSpec & { type: 'RSI' }, closes: number[], tailLength: number): RsiResult {
  const series = rsi(closes, spec.period)
  const latest = lastOf(series) ?? null
  let zone: RsiResult['zone'] = null
  if (latest !== null) zone = latest >= RSI_OVERBOUGHT ? 'overbought' : latest <= RSI_OVERSOLD ? 'oversold' : 'neutral'
  return {
    id: indicatorId(spec),
    type: 'RSI',
    latest: roundValue(latest),
    previous: roundValue(lastOf(series, 1) ?? null),
    tail: roundSeries(tailOf(series, tailLength)),
    zone,
  }
}

function macdPoint(data: MacdSeries, index: number): MacdPoint {
  return {
    macd: roundValue(data.macd[index] ?? null),
    signal: roundValue(data.signal[index] ?? null),
    histogram: roundValue(data.histogram[index] ?? null),
  }
}

function lastMacdCross(histogram: Series, scale: number): MacdResult['lastCross'] {
  const threshold = MACD_CROSS_EPSILON * Math.max(Math.abs(scale), MACD_SCALE_FLOOR)
  const settle = (value: number | null): number | null =>
    value === null ? null : Math.abs(value) <= threshold ? 0 : value
  for (let i = histogram.length - 1; i > 0; i--) {
    const cur = settle(histogram[i])
    const prev = settle(histogram[i - 1])
    if (cur === null || prev === null) continue
    if (prev <= 0 && cur > 0) return { direction: 'bullish', barsAgo: histogram.length - 1 - i }
    if (prev >= 0 && cur < 0) return { direction: 'bearish', barsAgo: histogram.length - 1 - i }
  }
  return null
}

function macdResult(spec: IndicatorSpec & { type: 'MACD' }, closes: number[], tailLength: number): MacdResult {
  const data = macd(closes, spec.fast, spec.slow, spec.signal)
  const last = closes.length - 1
  const from = Math.max(0, closes.length - tailLength)
  const tail: MacdPoint[] = []
  for (let i = from; i < closes.length; i++) tail.push(macdPoint(data, i))
  return {
    id: indicatorId(spec),
    type: 'MACD',
    latest: macdPoint(data, last),
    previous: macdPoint(data, last - 1),
    tail,
    lastCross: lastMacdCross(data.histogram, closes[last] ?? 0),
  }
}

function bbPoint(data: BollingerSeries, index: number): BbPoint {
  return {
    middle: roundValue(data.middle[index] ?? null),
    upper: roundValue(data.upper[index] ?? null),
    lower: roundValue(data.lower[index] ?? null),
    bandwidth: roundValue(data.bandwidth[index] ?? null),
    percentB: roundValue(data.percentB[index] ?? null),
  }
}

function bbResult(spec: IndicatorSpec & { type: 'BB' }, closes: number[], tailLength: number): BbResult {
  const data = bollinger(closes, spec.period, spec.stdDev)
  const last = closes.length - 1
  const from = Math.max(0, closes.length - tailLength)
  const tail: BbPoint[] = []
  for (let i = from; i < closes.length; i++) tail.push(bbPoint(data, i))
  const upper = data.upper[last] ?? null
  const lower = data.lower[last] ?? null
  let position: BbResult['position'] = null
  if (upper !== null && lower !== null) {
    position = closes[last] > upper ? 'above_upper' : closes[last] < lower ? 'below_lower' : 'inside'
  }
  return {
    id: indicatorId(spec),
    type: 'BB',
    latest: bbPoint(data, last),
    previous: bbPoint(data, last - 1),
    tail,
    position,
  }
}

function volumeResult(spec: IndicatorSpec & { type: 'VOLUME' }, volumes: number[], tailLength: number): VolumeResult {
  const series = volumeSma(volumes, spec.period)
  const latest = lastOf(series) ?? null
  const lastVolume = lastOf(volumes) ?? null
  return {
    id: indicatorId(spec),
    type: 'VOLUME',
    latest: roundValue(latest),
    previous: roundValue(lastOf(series, 1) ?? null),
    tail: roundSeries(tailOf(series, tailLength)),
    lastVolume: roundValue(lastVolume),
    ratioToAverage: latest !== null && latest !== 0 && lastVolume !== null ? roundValue(lastVolume / latest) : null,
  }
}

export function summarizeCandles(candles: Candle[], summaryLength: number = CANDLE_SUMMARY_LENGTH): CandleSummary {
  const recent = tailOf(candles, summaryLength)
  return {
    lastClose: candles.length > 0 ? roundValue(candles[candles.length - 1].close) : null,
    periodHigh: recent.length > 0 ? roundValue(Math.max(...recent.map((c) => c.high))) : null,
    periodLow: recent.length > 0 ? roundValue(Math.min(...recent.map((c) => c.low))) : null,
    candleCount: candles.length,
    lastCandles: recent.map((c) => ({
      openTime: c.openTime,
      open: roundValue(c.open) as number,
      high: roundValue(c.high) as number,
      low: roundValue(c.low) as number,
      close: roundValue(c.close) as number,
      volume: roundValue(c.volume) as number,
    })),
  }
}

export function computeIndicators(
  candles: Candle[],
  specs: IndicatorSpec[],
  options: ComputeOptions = {},
): IndicatorOutput {
  const tailLength = options.tailLength ?? TAIL_LENGTH
  const closes = candles.map((c) => c.close)
  const volumes = candles.map((c) => c.volume)
  const indicators = specs.map((spec): IndicatorResult => {
    switch (spec.type) {
      case 'EMA':
      case 'SMA':
        return maResult(spec, closes, tailLength)
      case 'RSI':
        return rsiResult(spec, closes, tailLength)
      case 'MACD':
        return macdResult(spec, closes, tailLength)
      case 'BB':
        return bbResult(spec, closes, tailLength)
      case 'VOLUME':
        return volumeResult(spec, volumes, tailLength)
    }
  })
  return { summary: summarizeCandles(candles, options.summaryLength), indicators }
}
