import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { cacheClear, getCandles, getQuote, resolveSymbol } from '@/lib/market'
import { getMarketQuotesTool } from '@/lib/tools/market-tool'

type Responder = (url: string) => { status?: number; body?: unknown } | 'throw'

function stubFetch(responder: Responder) {
  const mock = vi.fn(async (input: unknown) => {
    const url = String(input)
    const result = responder(url)
    if (result === 'throw') throw new Error('network')
    const status = result.status ?? 200
    return { ok: status >= 200 && status < 300, status, json: async () => result.body } as Response
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

const binanceTicker = {
  lastPrice: '65000.5',
  priceChangePercent: '1.25',
  highPrice: '66000',
  lowPrice: '64000',
  volume: '1234.5',
  closeTime: 1700000000000,
}
const okxTicker = {
  code: '0',
  data: [{ last: '65010', open24h: '64000', high24h: '66000', low24h: '63900', vol24h: '10', volCcy24h: '650000', ts: '1700000000001' }],
}
const bybitTicker = {
  retCode: 0,
  result: { list: [{ lastPrice: '65020', price24hPcnt: '0.0123', highPrice24h: '66100', lowPrice24h: '63800', volume24h: '99' }] },
}

const isBinance = (url: string) => url.includes('binance.vision') || url.includes('fapi.binance.com')
const isOkx = (url: string) => url.includes('okx.com')
const isBybit = (url: string) => url.includes('bybit.com')

beforeEach(() => {
  cacheClear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('resolveSymbol', () => {
  it.each([
    ['BTC', 'BTC', 'spot'],
    ['btcusdt', 'BTC', 'spot'],
    ['BTC/USDT', 'BTC', 'spot'],
    ['ETH', 'ETH', 'spot'],
    ['NVDA', 'NVDA', 'perp'],
    ['tsla', 'TSLA', 'perp'],
    ['AAPL', 'AAPL', 'perp'],
    ['SPY', 'SPY', 'perp'],
    ['QQQ', 'QQQ', 'perp'],
    ['gold', 'XAU', 'perp'],
    ['XAUUSD', 'XAU', 'perp'],
    ['XAU', 'XAU', 'perp'],
    ['silver', 'XAG', 'perp'],
    ['XAG', 'XAG', 'perp'],
  ])('%s resolves to %s first target %s', (input, asset, market) => {
    const resolved = resolveSymbol(input)
    expect(resolved?.asset).toBe(asset)
    expect(resolved?.targets[0].market).toBe(market)
  })

  it('maps gold per venue', () => {
    const target = resolveSymbol('gold')?.targets[0]
    expect(target?.instruments).toEqual({ binance: 'XAUUSDT', okx: 'XAU-USDT-SWAP', bybit: 'XAUTUSDT' })
  })

  it('tries spot then perp for unknown symbols', () => {
    const resolved = resolveSymbol('ZZZ')
    expect(resolved?.targets.map((t) => t.market)).toEqual(['spot', 'perp'])
    expect(resolved?.targets[0].instruments.binance).toBe('ZZZUSDT')
    expect(resolved?.targets[1].instruments.okx).toBe('ZZZ-USDT-SWAP')
  })

  it('returns null for empty input', () => {
    expect(resolveSymbol('  ')).toBeNull()
  })
})

describe('getQuote fallback', () => {
  it('serves from Binance', async () => {
    stubFetch((url) => (isBinance(url) ? { body: binanceTicker } : 'throw'))
    const quote = await getQuote('BTC')
    expect(quote).toMatchObject({ venue: 'binance', instrument: 'BTCUSDT', market: 'spot', price: 65000.5, change24hPct: 1.25 })
  })

  it('falls back to OKX on Binance 451', async () => {
    stubFetch((url) => (isBinance(url) ? { status: 451 } : isOkx(url) ? { body: okxTicker } : 'throw'))
    const quote = await getQuote('BTC')
    expect(quote?.venue).toBe('okx')
    expect(quote?.instrument).toBe('BTC-USDT')
    expect(quote?.price).toBe(65010)
    expect(quote?.change24hPct).toBeCloseTo(1.578, 2)
  })

  it('falls back to Bybit when Binance and OKX fail', async () => {
    stubFetch((url) => (isBybit(url) ? { body: bybitTicker } : { status: 403 }))
    const quote = await getQuote('BTC')
    expect(quote?.venue).toBe('bybit')
    expect(quote?.price).toBe(65020)
    expect(quote?.change24hPct).toBeCloseTo(1.23, 5)
  })

  it('falls back on OKX venue error code', async () => {
    stubFetch((url) =>
      isBinance(url) ? { status: 400 } : isOkx(url) ? { body: { code: '51001', data: [] } } : { body: bybitTicker }
    )
    expect((await getQuote('BTC'))?.venue).toBe('bybit')
  })

  it('returns null when all venues fail', async () => {
    stubFetch(() => 'throw')
    expect(await getQuote('BTC')).toBeNull()
  })

  it('uses Bybit linear for gold with XAUTUSDT', async () => {
    const mock = stubFetch((url) => (isBybit(url) ? { body: bybitTicker } : { status: 500 }))
    const quote = await getQuote('gold')
    expect(quote).toMatchObject({ venue: 'bybit', instrument: 'XAUTUSDT', market: 'perp' })
    expect(mock.mock.calls.some(([u]) => String(u).includes('category=linear&symbol=XAUTUSDT'))).toBe(true)
  })

  it('caches quotes', async () => {
    const mock = stubFetch(() => ({ body: binanceTicker }))
    await getQuote('BTC')
    await getQuote('btcusdt')
    expect(mock).toHaveBeenCalledTimes(1)
  })
})

describe('getCandles', () => {
  it('parses Binance klines ascending', async () => {
    stubFetch((url) =>
      isBinance(url)
        ? { body: [[1000, '1', '2', '0.5', '1.5', '10', 0], [2000, '1.5', '3', '1', '2', '20', 0]] }
        : 'throw'
    )
    const series = await getCandles('BTC', '4h', 2)
    expect(series?.venue).toBe('binance')
    expect(series?.candles).toEqual([
      { openTime: 1000, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 },
      { openTime: 2000, open: 1.5, high: 3, low: 1, close: 2, volume: 20 },
    ])
  })

  it('parses OKX candles (newest first) into ascending order and maps the bar code', async () => {
    const mock = stubFetch((url) =>
      isBinance(url)
        ? { status: 451 }
        : isOkx(url)
          ? { body: { code: '0', data: [['2000', '1.5', '3', '1', '2', '20', '0', '0', '1'], ['1000', '1', '2', '0.5', '1.5', '10', '0', '0', '1']] } }
          : 'throw'
    )
    const series = await getCandles('BTC', '4h', 2)
    expect(series?.venue).toBe('okx')
    expect(series?.candles.map((c) => c.openTime)).toEqual([1000, 2000])
    expect(typeof series?.candles[0].close).toBe('number')
    expect(mock.mock.calls.some(([u]) => String(u).includes('bar=4H'))).toBe(true)
  })

  it('parses Bybit candles (newest first) into ascending order and maps the interval', async () => {
    const mock = stubFetch((url) =>
      isBybit(url)
        ? { body: { retCode: 0, result: { list: [['2000', '1.5', '3', '1', '2', '20', '0'], ['1000', '1', '2', '0.5', '1.5', '10', '0']] } } }
        : { status: 500 }
    )
    const series = await getCandles('BTC', '4h', 2)
    expect(series?.venue).toBe('bybit')
    expect(series?.candles.map((c) => c.openTime)).toEqual([1000, 2000])
    expect(mock.mock.calls.some(([u]) => String(u).includes('interval=240'))).toBe(true)
  })

  it('maps Binance perp klines to the futures host', async () => {
    const mock = stubFetch(() => ({ body: [[1000, '1', '2', '0.5', '1.5', '10', 0]] }))
    const series = await getCandles('NVDA', '1d', 1)
    expect(series?.market).toBe('perp')
    expect(String(mock.mock.calls[0][0])).toContain('fapi.binance.com/fapi/v1/klines?symbol=NVDAUSDT&interval=1d')
  })

  it('caches candles', async () => {
    const mock = stubFetch(() => ({ body: [[1000, '1', '2', '0.5', '1.5', '10', 0]] }))
    await getCandles('BTC', '1h', 5)
    await getCandles('BTC', '1h', 5)
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('returns null when all venues fail', async () => {
    stubFetch(() => 'throw')
    expect(await getCandles('BTC', '1h', 5)).toBeNull()
  })
})

describe('getMarketQuotesTool', () => {
  it('returns agent-loop compatible items', async () => {
    stubFetch(() => ({ body: binanceTicker }))
    const result = await getMarketQuotesTool({ symbols: 'BTC, ETH' })
    expect(result.success).toBe(true)
    expect(result.count).toBe(2)
    const items = result.items as Record<string, unknown>[]
    expect(items[0]).toMatchObject({ symbol: 'BTC', source: 'Binance', price: 65000.5 })
    expect(String(items[0].url)).toMatch(/^https:\/\//)
  })

  it('marks failed symbols unavailable without invented numbers', async () => {
    stubFetch((url) => (url.includes('ETHUSDT') ? 'throw' : { body: binanceTicker }))
    const result = await getMarketQuotesTool({ symbols: 'BTC,ETH' })
    expect(result.count).toBe(1)
    const items = result.items as Record<string, unknown>[]
    expect(items[1]).toEqual({ symbol: 'ETH', unavailable: true })
    expect(result.missingSymbols).toEqual(['ETH'])
  })

  it('fails when nothing is available', async () => {
    stubFetch(() => 'throw')
    const result = await getMarketQuotesTool({ symbols: 'BTC' })
    expect(result).toMatchObject({ success: false, count: 0 })
  })

  it('extracts symbols from a query', async () => {
    stubFetch(() => ({ body: binanceTicker }))
    const result = await getMarketQuotesTool({ query: 'what is the price of bitcoin and gold' })
    expect(result.requestedSymbols).toEqual(['BTC', 'XAU'])
  })

  it('reports no symbols for empty args', async () => {
    expect(await getMarketQuotesTool({})).toMatchObject({ success: false, error: 'NO_SYMBOLS_FOUND' })
  })
})
