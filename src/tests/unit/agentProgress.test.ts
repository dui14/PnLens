import { describe, expect, it } from 'vitest'
import {
  buildAnalyzingMessage,
  buildResponseLanguageDirective,
  buildToolDoneSummary,
  buildToolStartLabel,
} from '@/lib/ai/agentProgress'
import { buildAgentSystemPrompt } from '@/lib/agent-loop'

describe('agent progress messages', () => {
  it('formats start labels per locale', () => {
    expect(buildToolStartLabel({ locale: 'en', tool: 'get_trade_history' })).toBe(
      'Fetching trade history...'
    )
    expect(buildToolStartLabel({ locale: 'vi', tool: 'get_trade_history' })).toBe(
      'Đang lấy lịch sử giao dịch...'
    )
    expect(buildToolStartLabel({ locale: 'en', tool: 'get_crypto_news', query: 'btc' })).toBe(
      'Searching news for BTC...'
    )
  })

  it('interpolates numbers in done summaries', () => {
    const input = { tool: 'get_pnl_stats' as const, winRate: '20.94', totalPnl: '-91.85' }
    expect(buildToolDoneSummary({ ...input, locale: 'en' })).toBe(
      'Win rate 20.94%, total PNL -91.85 USDT'
    )
    expect(buildToolDoneSummary({ ...input, locale: 'vi' })).toBe(
      'Win rate 20.94%, tổng PNL -91.85 USDT'
    )
    expect(
      buildToolDoneSummary({ locale: 'en', tool: 'get_trade_history', count: 20, exchange: 'all' })
    ).toBe('Fetched 20 trades from all')
  })

  it('handles empty market quotes and suffix', () => {
    expect(buildToolDoneSummary({ locale: 'en', tool: 'get_market_quotes', count: 0 })).toBe(
      'No price data found for the requested symbols'
    )
    expect(
      buildToolDoneSummary({ locale: 'en', tool: 'get_market_quotes', count: 2, symbols: ['A', 'B'] })
    ).toBe('Fetched 2 market quotes: A, B')
  })

  it('labels technical indicator progress in en and vi', () => {
    const base = { tool: 'get_technical_indicators' as const, query: 'btc', interval: '4h' }
    expect(buildToolStartLabel({ ...base, locale: 'en' })).toBe('Calculating indicators for BTC 4h...')
    expect(buildToolStartLabel({ ...base, locale: 'vi' })).toBe('Đang tính chỉ báo cho BTC 4h...')
    expect(buildToolDoneSummary({ ...base, locale: 'en', count: 3 })).toBe('Computed 3 indicators for BTC 4h')
    expect(buildToolDoneSummary({ ...base, locale: 'en', unavailable: true })).toBe(
      'No candle data found for the requested symbol'
    )
  })

  it('uses a failure label when the tool returned no result', () => {
    for (const tool of ['get_trade_history', 'get_pnl_stats', 'get_market_quotes', 'get_crypto_news', 'get_technical_indicators'] as const) {
      expect(buildToolDoneSummary({ locale: 'en', tool, count: 0, failed: true })).toBe('Could not get data from this tool')
      expect(buildToolDoneSummary({ locale: 'vi', tool, count: 0, failed: true })).toBe('Không lấy được dữ liệu từ công cụ này')
    }
  })

  it('localizes the analyzing message', () => {
    expect(buildAnalyzingMessage('en')).toBe('Analyzing your question...')
    expect(buildAnalyzingMessage('vi')).toBe('Đang phân tích câu hỏi...')
  })
})

describe('agent system prompt', () => {
  it('includes the locale language directive', () => {
    expect(buildAgentSystemPrompt('en')).toContain(buildResponseLanguageDirective('en'))
    expect(buildAgentSystemPrompt('en')).toContain('Respond in English')
    expect(buildAgentSystemPrompt('vi')).toContain('Respond in Vietnamese')
    expect(buildAgentSystemPrompt('en')).not.toContain('Respond in Vietnamese')
  })
})
