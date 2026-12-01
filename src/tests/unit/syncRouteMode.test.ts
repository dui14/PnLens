import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const claimExchangeScan = vi.hoisted(() => vi.fn())
const runScan = vi.hoisted(() => vi.fn(async () => undefined))
const getExchangeAccountById = vi.hoisted(() => vi.fn())
const enqueueSync = vi.hoisted(() => vi.fn())
const after = vi.hoisted(() => vi.fn((task: () => unknown) => void task()))

vi.mock('next/server', async () => {
  const actual = await vi.importActual<typeof import('next/server')>('next/server')
  return { ...actual, after }
})

vi.mock('@/lib/db/supabase-server', () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
  })),
}))

vi.mock('@/lib/db/exchangeDb', () => ({ claimExchangeScan, getExchangeAccountById }))
vi.mock('@/lib/scan/runScan', () => ({ runScan }))
vi.mock('@/lib/queue/syncQueue', () => ({ enqueueSync }))

import { POST } from '@/app/api/exchange/sync/route'

const accountId = '11111111-1111-4111-8111-111111111111'

function request(): NextRequest {
  return new NextRequest('http://localhost/api/exchange/sync', {
    method: 'POST',
    body: JSON.stringify({ exchangeAccountId: accountId }),
    headers: { 'content-type': 'application/json' },
  })
}

const expectedBody = {
  success: true,
  data: { exchangeAccountId: accountId, sync_status: 'syncing' },
  error: null,
}

describe('POST /api/exchange/sync sync mode', () => {
  beforeEach(() => {
    claimExchangeScan.mockReset().mockResolvedValue('claimed')
    runScan.mockClear()
    enqueueSync.mockReset()
    getExchangeAccountById.mockReset().mockResolvedValue({ id: accountId, exchange: 'binance' })
    after.mockClear()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('runs inline by default', async () => {
    const res = await POST(request())

    expect(res.status).toBe(202)
    expect(await res.json()).toEqual(expectedBody)
    expect(enqueueSync).not.toHaveBeenCalled()
    expect(after).toHaveBeenCalledTimes(1)
    expect(runScan).toHaveBeenCalledWith(accountId)
  })

  it('enqueues instead of scanning in queue mode', async () => {
    vi.stubEnv('SYNC_MODE', 'queue')
    enqueueSync.mockResolvedValue(undefined)

    const res = await POST(request())

    expect(res.status).toBe(202)
    expect(await res.json()).toEqual(expectedBody)
    expect(enqueueSync).toHaveBeenCalledWith(accountId, 'binance')
    expect(after).not.toHaveBeenCalled()
    expect(runScan).not.toHaveBeenCalled()
  })

  it('falls back to inline when the account lookup fails', async () => {
    vi.stubEnv('SYNC_MODE', 'queue')
    getExchangeAccountById.mockResolvedValue(null)
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const res = await POST(request())

    expect(res.status).toBe(202)
    expect(enqueueSync).not.toHaveBeenCalled()
    expect(runScan).toHaveBeenCalledWith(accountId)
    errorLog.mockRestore()
  })

  it('falls back to inline when enqueue fails', async () => {
    vi.stubEnv('SYNC_MODE', 'queue')
    enqueueSync.mockRejectedValue(new Error('redis down'))
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const res = await POST(request())

    expect(res.status).toBe(202)
    expect(await res.json()).toEqual(expectedBody)
    expect(after).toHaveBeenCalledTimes(1)
    expect(runScan).toHaveBeenCalledWith(accountId)
    expect(errorLog).toHaveBeenCalledTimes(1)
    errorLog.mockRestore()
  })
})
