import { describe, expect, it } from 'vitest'
import { TechnicalIndicatorsArgsSchema } from '@/lib/validators/aiTools'
import { TOOL_DEFINITIONS, TOOL_NAMES } from '@/lib/tools/definitions'
import { TOOL_CANDLES_DEFAULT, TOOL_CANDLES_MAX, TOOL_INDICATORS_MAX } from '@/lib/ai/guardrails'

describe('TechnicalIndicatorsArgsSchema', () => {
  it('accepts custom parameters exactly as given', () => {
    const parsed = TechnicalIndicatorsArgsSchema.parse({
      symbol: 'btc',
      interval: '4h',
      indicators: [{ type: 'EMA', period: 10 }, { type: 'RSI', period: 7 }, { type: 'BB', period: 20, stdDev: 2.5 }],
    })
    expect(parsed.symbol).toBe('BTC')
    expect(parsed.indicators).toEqual([
      { type: 'EMA', period: 10 },
      { type: 'RSI', period: 7 },
      { type: 'BB', period: 20, stdDev: 2.5 },
    ])
  })

  it('fills indicator and candle defaults', () => {
    const parsed = TechnicalIndicatorsArgsSchema.parse({
      symbol: 'ETH',
      interval: '1h',
      indicators: [{ type: 'MACD' }, { type: 'VOLUME' }],
    })
    expect(parsed.indicators[0]).toEqual({ type: 'MACD', fast: 12, slow: 26, signal: 9 })
    expect(parsed.candles).toBe(TOOL_CANDLES_DEFAULT)
  })

  it('caps the candle count', () => {
    const parsed = TechnicalIndicatorsArgsSchema.parse({
      symbol: 'ETH',
      interval: '1h',
      indicators: [{ type: 'EMA' }],
      candles: 99999,
    })
    expect(parsed.candles).toBe(TOOL_CANDLES_MAX)
  })

  it('rejects more than the maximum number of indicators', () => {
    const indicators = Array.from({ length: TOOL_INDICATORS_MAX + 1 }, () => ({ type: 'EMA' }))
    expect(TechnicalIndicatorsArgsSchema.safeParse({ symbol: 'BTC', interval: '1h', indicators }).success).toBe(false)
  })

  it('rejects empty indicators, bad interval and out of range period', () => {
    expect(TechnicalIndicatorsArgsSchema.safeParse({ symbol: 'BTC', interval: '1h', indicators: [] }).success).toBe(false)
    expect(
      TechnicalIndicatorsArgsSchema.safeParse({ symbol: 'BTC', interval: '2h', indicators: [{ type: 'EMA' }] }).success
    ).toBe(false)
    expect(
      TechnicalIndicatorsArgsSchema.safeParse({ symbol: 'BTC', interval: '1h', indicators: [{ type: 'EMA', period: 500 }] })
        .success
    ).toBe(false)
  })

  it('is registered as a tool with a definition', () => {
    expect(TOOL_NAMES).toContain('get_technical_indicators')
    const definition = TOOL_DEFINITIONS.find((d) => d.function.name === 'get_technical_indicators')
    expect(definition?.function.parameters.required).toEqual(['symbol', 'interval', 'indicators'])
  })
})
