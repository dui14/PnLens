import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BitgetAdapter } from '@/lib/adapters/bitgetAdapter'
import { credentials as hmacCredentials, installFastSleep, jsonResponse, recentSince, requestUrl, testPrivateKeyPem } from './support/http'

const credentials = { ...hmacCredentials, apiSecret: testPrivateKeyPem }

installFastSleep()

function spotFill(overrides: Record<string, string> = {}) {
  return {
    tradeId: 'spot-1',
    symbol: 'BTC_USDT',
    side: 'sell',
    size: '0.01000000',
    priceAvg: '65000.12000000',
    feeDetail: { feeCoin: 'USDT', totalFee: '0.0400' },
    cTime: '1710000000000',
    ...overrides,
  }
}

function defaultRoute(url: string): Response {
  if (url.includes('/api/v2/spot/trade/fills')) return jsonResponse({ code: '00000', data: [] })
  if (url.includes('/api/v2/mix/order/fill-history')) {
    return jsonResponse({ code: '00000', data: { fillList: [], endId: '' } })
  }
  if (url.includes('/api/v2/mix/position/history-position')) {
    return jsonResponse({ code: '00000', data: { list: [] } })
  }
  if (url.includes('/api/v2/mix/position/all-position')) return jsonResponse({ code: '00000', data: [] })
  if (url.includes('/api/v2/spot/market/tickers')) {
    return jsonResponse({ code: '00000', data: [{ lastPr: '1' }] })
  }
  return jsonResponse({ code: '40000', msg: 'unmocked' }, 404)
}

describe('BitgetAdapter', () => {
  let handler: (url: string) => Response

  beforeEach(() => {
    handler = defaultRoute
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => handler(requestUrl(input)))
    )
  })

  it('normalizes a spot fill and removes the underscore from the symbol', async () => {
    handler = (url) => {
      if (url.includes('/api/v2/spot/trade/fills')) {
        return jsonResponse({ code: '00000', data: [spotFill()] })
      }
      return defaultRoute(url)
    }

    const trades = await new BitgetAdapter().fetchTrades(credentials, recentSince())
    expect(trades).toEqual([
      expect.objectContaining({
        external_trade_id: 'spot-1',
        symbol: 'BTCUSDT',
        side: 'sell',
        quantity: '0.01000000',
        price: '65000.12000000',
        fee: '0.0400',
        fee_currency: 'USDT',
        realized_pnl: null,
        trade_type: 'spot',
        traded_at: new Date(1710000000000).toISOString(),
      }),
    ])
    expect(JSON.stringify(trades).includes(credentials.apiSecret)).toBe(false)
  })

  it('keeps an rToken spot fill with its mixed-case base coin symbol', async () => {
    handler = (url) => {
      if (url.includes('/api/v2/spot/trade/fills')) {
        return jsonResponse({
          code: '00000',
          data: [spotFill({ tradeId: 'r-1', symbol: 'RNVDAUSDT', side: 'buy', size: '1.2500', priceAvg: '188.40' })],
        })
      }
      return defaultRoute(url)
    }

    const trades = await new BitgetAdapter().fetchTrades(credentials, recentSince())
    expect(trades).toEqual([
      expect.objectContaining({
        external_trade_id: 'r-1',
        symbol: 'RNVDAUSDT',
        side: 'buy',
        quantity: '1.2500',
        price: '188.40',
        trade_type: 'spot',
      }),
    ])
  })

  it('reads a 10-digit cTime as seconds and drops a non-numeric cTime', async () => {
    handler = (url) => {
      if (url.includes('/api/v2/spot/trade/fills')) {
        return jsonResponse({
          code: '00000',
          data: [
            spotFill({ cTime: '1710000000', tradeId: 'seconds' }),
            spotFill({ cTime: '1710000000000', tradeId: 'millis' }),
            spotFill({ cTime: 'not-a-time', tradeId: 'bad' }),
          ],
        })
      }
      return defaultRoute(url)
    }

    const trades = await new BitgetAdapter().fetchTrades(credentials, recentSince())
    expect(trades.map((trade) => trade.external_trade_id)).toEqual(['seconds', 'millis'])
    expect(trades[0]?.traded_at).toBe(new Date(1710000000 * 1000).toISOString())
    expect(trades[1]?.traded_at).toBe(new Date(1710000000000).toISOString())
    expect(JSON.stringify(trades)).not.toContain(new Date().toISOString().slice(0, 10))
  })

  it('drops a futures fill with a malformed price and keeps the venue quantity text', async () => {
    handler = (url) => {
      if (url.includes('/api/v2/mix/order/fill-history') && url.includes('productType=USDT-FUTURES') && url.includes('startTime=')) {
        return jsonResponse({
          code: '00000',
          data: {
            fillList: [
              {
                tradeId: 'fut-1',
                symbol: 'ETH_USDT',
                side: 'sell',
                size: '-1.5000',
                price: 'not-a-price',
                fee: '-0.2',
                pnl: '4.5',
                cTime: '1710000000000',
              },
            ],
            endId: '',
          },
        })
      }
      return defaultRoute(url)
    }

    const malformed = await new BitgetAdapter().fetchTrades(credentials, recentSince())
    expect(malformed.find((trade) => trade.external_trade_id === 'fut-1')).toBeUndefined()

    handler = (url) => {
      if (url.includes('/api/v2/mix/order/fill-history') && url.includes('productType=USDT-FUTURES') && url.includes('startTime=')) {
        return jsonResponse({
          code: '00000',
          data: {
            fillList: [
              {
                tradeId: 'fut-2',
                symbol: 'ETH_USDT',
                side: 'sell',
                size: '-1.5000',
                price: '2400.10',
                fee: '-0.2',
                pnl: '4.5',
                cTime: '1710000000000',
              },
            ],
            endId: '',
          },
        })
      }
      return defaultRoute(url)
    }

    const trades = await new BitgetAdapter().fetchTrades(credentials, recentSince())
    expect(trades.find((trade) => trade.external_trade_id === 'fut-2')).toMatchObject({
      symbol: 'ETHUSDT',
      side: 'sell',
      quantity: '-1.5000',
      price: '2400.10',
      fee: '-0.2',
      realized_pnl: '4.5',
      trade_type: 'futures',
    })
  })

  it('maps a short open position and drops a zero size', async () => {
    handler = (url) => {
      if (url.includes('/api/v2/mix/position/all-position') && url.includes('productType=USDT-FUTURES')) {
        return jsonResponse({
          code: '00000',
          data: [
            {
              symbol: 'BTCUSDT',
              holdSide: 'short',
              total: '0.3',
              openPriceAvg: '64000',
              markPrice: '63000',
              unrealizedPL: '12.5',
              leverage: '8',
            },
            {
              symbol: 'ETHUSDT',
              holdSide: 'long',
              total: '0',
              openPriceAvg: '1',
              markPrice: '1',
              unrealizedPL: '0',
              leverage: '1',
            },
          ],
        })
      }
      return defaultRoute(url)
    }

    const positions = await new BitgetAdapter().fetchOpenPositions(credentials)
    expect(positions).toHaveLength(1)
    expect(positions[0]).toMatchObject({
      symbol: 'BTCUSDT',
      side: 'short',
      size: 0.3,
      entryPrice: 64000,
      unrealizedPnl: 12.5,
    })
  })

  it('merges positions across product types and skips a failing one', async () => {
    handler = (url) => {
      if (url.includes('/api/v2/mix/position/all-position') && url.includes('productType=USDT-FUTURES')) {
        return jsonResponse({
          code: '00000',
          data: [
            { symbol: 'BTCUSDT', holdSide: 'long', total: '1', openPriceAvg: '60000', markPrice: '61000', unrealizedPL: '1000', leverage: '5' },
          ],
        })
      }
      if (url.includes('/api/v2/mix/position/all-position') && url.includes('productType=COIN-FUTURES')) {
        return jsonResponse({ code: '40000', msg: 'failed' })
      }
      if (url.includes('/api/v2/mix/position/all-position') && url.includes('productType=USDC-FUTURES')) {
        return jsonResponse({
          code: '00000',
          data: [
            { symbol: 'ETHPERP', holdSide: 'short', total: '2', openPriceAvg: '3000', markPrice: '2900', unrealizedPL: '200', leverage: '3' },
          ],
        })
      }
      return defaultRoute(url)
    }

    const positions = await new BitgetAdapter().fetchOpenPositions(credentials)
    expect(positions.map((position) => position.symbol)).toEqual(['BTCUSDT', 'ETHPERP'])
    expect(positions[1]).toMatchObject({ side: 'short', entryPrice: 3000 })
  })

  const readOnlyAuthorities = ['coor', 'taxr', 'stor', 'ttor', 'chor', 'pllr', 'p2pr', 'wtor', 'smor', 'cpor']

  function accountInfoHandler(authorities: string[], ips = '203.0.113.10') {
    return (url: string) => {
      if (url.includes('/api/v2/spot/account/info')) {
        return jsonResponse({ code: '00000', data: { authorities, ips } })
      }
      return defaultRoute(url)
    }
  }

  it('accepts a read-only key from spot account info', async () => {
    handler = accountInfoHandler(readOnlyAuthorities)
    const result = await new BitgetAdapter().validateCredentials(credentials)
    expect(result).toMatchObject({ ok: true, code: 'OK', permissions: ['readonly'], warnings: [] })
  })

  it('rejects a withdraw-capable key', async () => {
    handler = accountInfoHandler([...readOnlyAuthorities, 'wtow'])
    const result = await new BitgetAdapter().validateCredentials(credentials)
    expect(result).toMatchObject({ ok: false, code: 'WITHDRAW_PERMISSION_DETECTED' })
  })

  it('rejects a transfer-capable key', async () => {
    handler = accountInfoHandler([...readOnlyAuthorities, 'ttow'])
    const result = await new BitgetAdapter().validateCredentials(credentials)
    expect(result).toMatchObject({ ok: false, code: 'TRANSFER_PERMISSION_DETECTED' })
  })

  it('rejects a trade-capable key', async () => {
    handler = accountInfoHandler([...readOnlyAuthorities, 'stow'])
    const result = await new BitgetAdapter().validateCredentials(credentials)
    expect(result).toMatchObject({ ok: false, code: 'TRADE_PERMISSION_DETECTED' })
  })

  it('rejects a key carrying an unknown authority code', async () => {
    handler = accountInfoHandler([...readOnlyAuthorities, 'mystery'])
    const result = await new BitgetAdapter().validateCredentials(credentials)
    expect(result).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
  })

  it('rejects a key carrying an unknown four letter authority code', async () => {
    handler = accountInfoHandler([...readOnlyAuthorities, 'zzzx'])
    const result = await new BitgetAdapter().validateCredentials(credentials)
    expect(result).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
  })

  it('rejects a key with an empty authority list', async () => {
    handler = accountInfoHandler([])
    const result = await new BitgetAdapter().validateCredentials(credentials)
    expect(result).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
  })

  it('accepts a read-only key with only an IP warning when no ip list is set', async () => {
    handler = accountInfoHandler(readOnlyAuthorities, '')
    const result = await new BitgetAdapter().validateCredentials(credentials)
    expect(result).toMatchObject({ ok: true, permissions: ['readonly'], warnings: ['IP_RESTRICT_DISABLED'] })
  })

  it('fails validation when the account info endpoint errors', async () => {
    handler = (url) => {
      if (url.includes('/api/v2/spot/account/info')) return jsonResponse({ code: '40404', msg: 'Request URL NOT FOUND' }, 404)
      return defaultRoute(url)
    }
    const result = await new BitgetAdapter().validateCredentials(credentials)
    expect(result.ok).toBe(false)
  })

  it('never sends a request whose startTime is not before endTime', async () => {
    const seen: string[] = []
    handler = (url) => {
      seen.push(url)
      return defaultRoute(url)
    }
    const now = Date.now()
    await new BitgetAdapter().fetchTrades(credentials, new Date(now - 14 * 86400000), new Date(now))
    const windowed = seen.filter((url) => url.includes('startTime=') && url.includes('endTime='))
    expect(windowed.length).toBeGreaterThan(0)
    for (const url of windowed) {
      const query = new URL(url).searchParams
      expect(Number(query.get('startTime'))).toBeLessThan(Number(query.get('endTime')))
    }
  })

  it('sends no windowed request when the scan range is empty', async () => {
    const seen: string[] = []
    handler = (url) => {
      seen.push(url)
      return defaultRoute(url)
    }
    const now = Date.now()
    await new BitgetAdapter().fetchTrades(credentials, new Date(now), new Date(now))
    const windowed = seen.filter(
      (url) => (url.includes('/fill-history') || url.includes('/spot/trade/fills')) && url.includes('startTime=')
    )
    expect(windowed).toEqual([])
  })

  it('returns no trades when fill lists are empty', async () => {
    await expect(new BitgetAdapter().fetchTrades(credentials, recentSince())).resolves.toEqual([])
  })

  it('fails the scan window when spot and futures requests return HTTP 500', async () => {
    handler = () => jsonResponse({ code: '40001', msg: 'error' }, 500)
    await expect(new BitgetAdapter().fetchTrades(credentials, recentSince())).rejects.toMatchObject({
      code: 'EXCHANGE_ERROR',
    })
  })

  it('retries a spot rate limit', async () => {
    let attempts = 0
    handler = (url) => {
      if (url.includes('/api/v2/spot/trade/fills')) {
        attempts += 1
        if (attempts === 1) return jsonResponse({ code: '429', msg: 'too many' }, 429)
        return jsonResponse({ code: '00000', data: [spotFill()] })
      }
      return defaultRoute(url)
    }

    const trades = await new BitgetAdapter().fetchTrades(credentials, recentSince())
    expect(attempts).toBeGreaterThanOrEqual(2)
    expect(trades[0]?.external_trade_id).toBe('spot-1')
  })

  it('follows idLessThan and keeps one copy of a duplicate trade id', async () => {
    let pages = 0
    const seen: string[] = []
    handler = (url) => {
      if (url.includes('/api/v2/spot/trade/fills')) {
        pages += 1
        seen.push(url)
        if (pages === 1) {
          return jsonResponse({
            code: '00000',
            data: Array.from({ length: 100 }, (_, index) =>
              spotFill({ tradeId: index === 1 ? 'spot-0' : `spot-${index}` })
            ),
          })
        }
        return jsonResponse({
          code: '00000',
          data: [spotFill({ tradeId: 'spot-0' })],
        })
      }
      return defaultRoute(url)
    }

    const trades = await new BitgetAdapter().fetchTrades(credentials, recentSince())
    expect(pages).toBeGreaterThanOrEqual(2)
    expect(seen[1]?.includes('idLessThan=spot-99') || seen[1]?.includes('idLessThan=spot-0')).toBe(true)
    expect(trades.filter((trade) => trade.external_trade_id === 'spot-0')).toHaveLength(1)
  })

  it('reads realized pnl from the profit field and sums feeDetail on a futures fill', async () => {
    handler = (url) => {
      if (url.includes('/api/v2/mix/order/fill-history') && url.includes('productType=USDT-FUTURES') && url.includes('startTime=')) {
        return jsonResponse({
          code: '00000',
          data: {
            fillList: [
              {
                tradeId: 'close-1',
                symbol: 'XAUUSDT',
                side: 'sell',
                tradeSide: 'close',
                baseVolume: '0.27',
                price: '3918.23',
                profit: '-0.7371',
                feeDetail: [{ feeCoin: 'USDT', totalFee: '-0.63475326' }],
                tradeScope: 'taker',
                cTime: '1710000000000',
              },
              {
                tradeId: 'open-1',
                symbol: 'ETHUSDT',
                side: 'buy',
                tradeSide: 'open',
                baseVolume: '0.02',
                price: '1959.71',
                profit: '0',
                feeDetail: [{ feeCoin: 'USDT', totalFee: '-0.02351652' }],
                tradeScope: 'maker',
                cTime: '1710000001000',
              },
            ],
            endId: '',
          },
        })
      }
      return defaultRoute(url)
    }

    const trades = await new BitgetAdapter().fetchTrades(credentials, recentSince())
    expect(trades.find((trade) => trade.external_trade_id === 'close-1')).toMatchObject({
      realized_pnl: '-0.7371',
      fee: '-0.63475326',
      fee_currency: 'USDT',
      trade_type: 'futures',
    })
    expect(trades.find((trade) => trade.external_trade_id === 'open-1')).toMatchObject({
      realized_pnl: '0',
      fee: '-0.02351652',
    })
  })

  it('chunks futures fills into 7-day windows clamped to 90 days', async () => {
    const windows: Array<{ start: number; end: number }> = []
    handler = (url) => {
      if (url.includes('/api/v2/mix/order/fill-history') && url.includes('productType=USDT-FUTURES') && url.includes('startTime=')) {
        const params = new URL(url).searchParams
        windows.push({ start: Number(params.get('startTime')), end: Number(params.get('endTime')) })
      }
      return defaultRoute(url)
    }

    const until = new Date()
    const since = new Date(until.getTime() - 365 * 24 * 60 * 60 * 1000)
    await new BitgetAdapter().fetchTrades(credentials, since, until)

    const day = 24 * 60 * 60 * 1000
    expect(windows.length).toBeGreaterThanOrEqual(13)
    expect(windows.length).toBeLessThanOrEqual(14)
    expect(windows[0]?.start).toBeGreaterThanOrEqual(until.getTime() - 90 * day)
    for (const window of windows) expect(window.end - window.start).toBeLessThan(7 * day)
    expect(windows[windows.length - 1]?.end).toBe(until.getTime())
  })
})
