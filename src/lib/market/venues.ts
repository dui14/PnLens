import {
  BINANCE_FUTURES_BASE_URL,
  BINANCE_INTERVALS,
  BINANCE_SPOT_BASE_URL,
  BYBIT_BASE_URL,
  BYBIT_CATEGORY,
  BYBIT_INTERVALS,
  BYBIT_SUCCESS_CODE,
  MAX_CANDLE_LIMIT,
  OKX_BASE_URL,
  OKX_CANDLES_PAGE_SIZE,
  OKX_INTERVALS,
  OKX_MAX_PAGES,
  OKX_SUCCESS_CODE,
  PERCENT_MULTIPLIER,
  QUOTE_ASSET,
  REQUEST_TIMEOUT_MS,
} from './constants'
import type { Candle, CandleInterval, MarketKind, RawQuote, Venue } from './types'

export class VenueError extends Error {}

export type VenueClient = {
  quote: (instrument: string, market: MarketKind) => Promise<RawQuote>
  candles: (instrument: string, market: MarketKind, interval: CandleInterval, limit: number) => Promise<Candle[]>
  tradeUrl: (instrument: string, market: MarketKind) => string
}

function toFinite(value: unknown): number | null {
  const parsed =
    typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN
  return Number.isFinite(parsed) ? parsed : null
}

function num(value: unknown): number {
  const parsed = toFinite(value)
  if (parsed === null) throw new VenueError('INVALID_NUMBER')
  return parsed
}

async function getJson(url: string): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal })
    if (!response.ok) throw new VenueError(`HTTP_${response.status}`)
    return await response.json()
  } catch (error) {
    if (error instanceof VenueError) throw error
    throw new VenueError('NETWORK_ERROR')
  } finally {
    clearTimeout(timer)
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new VenueError('INVALID_PAYLOAD')
  return value as Record<string, unknown>
}

function asArray(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new VenueError('INVALID_PAYLOAD')
  return value
}

function parseRow(r: unknown): Candle {
  const k = asArray(r)
  return { openTime: num(k[0]), open: num(k[1]), high: num(k[2]), low: num(k[3]), close: num(k[4]), volume: num(k[5]) }
}

function ascending(candles: Candle[]): Candle[] {
  return [...candles].sort((a, b) => a.openTime - b.openTime)
}

function clampLimit(limit: number): number {
  return Math.min(Math.max(1, Math.trunc(limit)), MAX_CANDLE_LIMIT)
}

function baseOf(instrument: string): string {
  return instrument.endsWith(QUOTE_ASSET) ? instrument.slice(0, -QUOTE_ASSET.length) : instrument
}

function binanceBase(market: MarketKind): { base: string; prefix: string } {
  return market === 'spot'
    ? { base: BINANCE_SPOT_BASE_URL, prefix: '/api/v3' }
    : { base: BINANCE_FUTURES_BASE_URL, prefix: '/fapi/v1' }
}

const binance: VenueClient = {
  async quote(instrument, market) {
    const { base, prefix } = binanceBase(market)
    const data = asRecord(await getJson(`${base}${prefix}/ticker/24hr?symbol=${encodeURIComponent(instrument)}`))
    return {
      price: num(data.lastPrice),
      change24hPct: toFinite(data.priceChangePercent),
      high24h: toFinite(data.highPrice),
      low24h: toFinite(data.lowPrice),
      volume24h: toFinite(data.volume),
      ts: toFinite(data.closeTime) ?? Date.now(),
    }
  },
  async candles(instrument, market, interval, limit) {
    const { base, prefix } = binanceBase(market)
    const url = `${base}${prefix}/klines?symbol=${encodeURIComponent(instrument)}&interval=${BINANCE_INTERVALS[interval]}&limit=${clampLimit(limit)}`
    return ascending(asArray(await getJson(url)).map(parseRow))
  },
  tradeUrl(instrument, market) {
    return market === 'spot'
      ? `https://www.binance.com/en/trade/${baseOf(instrument)}_${QUOTE_ASSET}`
      : `https://www.binance.com/en/futures/${instrument}`
  },
}

const okx: VenueClient = {
  async quote(instrument, market) {
    const body = asRecord(await getJson(`${OKX_BASE_URL}/api/v5/market/ticker?instId=${encodeURIComponent(instrument)}`))
    if (body.code !== OKX_SUCCESS_CODE) throw new VenueError('OKX_ERROR')
    const list = asArray(body.data)
    if (list.length === 0) throw new VenueError('NOT_FOUND')
    const t = asRecord(list[0])
    const price = num(t.last)
    const open = toFinite(t.open24h)
    const volume = market === 'spot' ? toFinite(t.vol24h) : (toFinite(t.volCcy24h) ?? toFinite(t.vol24h))
    return {
      price,
      change24hPct: open !== null && open !== 0 ? ((price - open) / open) * PERCENT_MULTIPLIER : null,
      high24h: toFinite(t.high24h),
      low24h: toFinite(t.low24h),
      volume24h: volume,
      ts: toFinite(t.ts) ?? Date.now(),
    }
  },
  async candles(instrument, _market, interval, limit) {
    const target = clampLimit(limit)
    const collected: Candle[] = []
    let after = ''
    for (let page = 0; page < OKX_MAX_PAGES && collected.length < target; page += 1) {
      const pageSize = Math.min(OKX_CANDLES_PAGE_SIZE, target - collected.length)
      const cursor = after ? `&after=${after}` : ''
      const url = `${OKX_BASE_URL}/api/v5/market/candles?instId=${encodeURIComponent(instrument)}&bar=${OKX_INTERVALS[interval]}&limit=${pageSize}${cursor}`
      const body = asRecord(await getJson(url))
      if (body.code !== OKX_SUCCESS_CODE) throw new VenueError('OKX_ERROR')
      const rows = asArray(body.data)
      if (rows.length === 0) break
      for (const r of rows) collected.push(parseRow(r))
      after = String(collected[collected.length - 1].openTime)
    }
    if (collected.length === 0) throw new VenueError('NOT_FOUND')
    return ascending(collected)
  },
  tradeUrl(instrument, market) {
    const slug = instrument.toLowerCase()
    return market === 'spot' ? `https://www.okx.com/trade-spot/${slug}` : `https://www.okx.com/trade-swap/${slug}`
  },
}

async function bybitResult(url: string): Promise<Record<string, unknown>> {
  const body = asRecord(await getJson(url))
  if (body.retCode !== BYBIT_SUCCESS_CODE) throw new VenueError('BYBIT_ERROR')
  return asRecord(body.result)
}

const bybit: VenueClient = {
  async quote(instrument, market) {
    const url = `${BYBIT_BASE_URL}/v5/market/tickers?category=${BYBIT_CATEGORY[market]}&symbol=${encodeURIComponent(instrument)}`
    const list = asArray((await bybitResult(url)).list)
    if (list.length === 0) throw new VenueError('NOT_FOUND')
    const t = asRecord(list[0])
    const pct = toFinite(t.price24hPcnt)
    return {
      price: num(t.lastPrice),
      change24hPct: pct === null ? null : pct * PERCENT_MULTIPLIER,
      high24h: toFinite(t.highPrice24h),
      low24h: toFinite(t.lowPrice24h),
      volume24h: toFinite(t.volume24h),
      ts: Date.now(),
    }
  },
  async candles(instrument, market, interval, limit) {
    const url = `${BYBIT_BASE_URL}/v5/market/kline?category=${BYBIT_CATEGORY[market]}&symbol=${encodeURIComponent(instrument)}&interval=${BYBIT_INTERVALS[interval]}&limit=${clampLimit(limit)}`
    const rows = asArray((await bybitResult(url)).list)
    if (rows.length === 0) throw new VenueError('NOT_FOUND')
    return ascending(rows.map(parseRow))
  },
  tradeUrl(instrument, market) {
    return market === 'spot'
      ? `https://www.bybit.com/trade/spot/${baseOf(instrument)}/${QUOTE_ASSET}`
      : `https://www.bybit.com/trade/usdt/${instrument}`
  },
}

export const VENUE_CLIENTS: Record<Venue, VenueClient> = { binance, okx, bybit }
