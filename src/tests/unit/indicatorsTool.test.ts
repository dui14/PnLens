import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/market', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/market')>()
  return { ...actual, getCandles: vi.fn() }
})

import { getCandles } from '@/lib/market'
import { getTechnicalIndicatorsTool, INDICATORS_UNAVAILABLE_REASON } from '@/lib/tools/indicators-tool'

const candles = Array.from({ length: 300 }, (_, i) => ({
  openTime: i * 60000,
  open: 100 + i,
  high: 101 + i,
  low: 99 + i,
  close: 100 + i,
  volume: 10,
}))

afterEach(() => {
  vi.mocked(getCandles).mockReset()
})

describe('getTechnicalIndicatorsTool', () => {
  it('computes indicators and reports the venue', async () => {
    vi.mocked(getCandles).mockResolvedValue({
      symbol: 'BTC',
      venue: 'binance',
      instrument: 'BTCUSDT',
      market: 'spot',
      interval: '4h',
      candles,
    })

    const result = await getTechnicalIndicatorsTool({
      symbol: 'BTC',
      interval: '4h',
      indicators: [{ type: 'EMA', period: 20 }],
      candles: 200,
    })

    expect(getCandles).toHaveBeenCalledWith('BTC', '4h', 200)
    expect(result).toMatchObject({ symbol: 'BTC', venue: 'binance', instrument: 'BTCUSDT', market: 'spot', interval: '4h' })
    expect((result.indicators as unknown[]).length).toBe(1)
    expect(result.summary).toBeDefined()
    expect(String(result.url)).toMatch(/^https:/)
  })

  it('requests enough candles to warm up long indicators', async () => {
    vi.mocked(getCandles).mockResolvedValue(null)

    await getTechnicalIndicatorsTool({
      symbol: 'BTC',
      interval: '1h',
      indicators: [{ type: 'EMA', period: 200 }],
      candles: 30,
    })

    const requested = vi.mocked(getCandles).mock.calls[0][2] as number
    expect(requested).toBeGreaterThan(200)
  })

  it('returns unavailable when no venue has data', async () => {
    vi.mocked(getCandles).mockResolvedValue(null)

    const result = await getTechnicalIndicatorsTool({
      symbol: 'ABCXYZQ',
      interval: '1h',
      indicators: [{ type: 'EMA', period: 20 }],
      candles: 200,
    })

    expect(result).toEqual({ unavailable: true, symbol: 'ABCXYZQ', reason: INDICATORS_UNAVAILABLE_REASON })
  })
})
