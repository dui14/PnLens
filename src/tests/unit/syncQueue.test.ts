import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const add = vi.hoisted(() => vi.fn(async () => undefined))
const queueCtor = vi.hoisted(() => vi.fn())
const connectionCtor = vi.hoisted(() => vi.fn())

vi.mock('bullmq', () => ({
  Queue: class {
    constructor(...args: unknown[]) {
      queueCtor(...args)
    }
    add = add
  },
}))

vi.mock('ioredis', () => ({
  default: class {
    constructor(...args: unknown[]) {
      connectionCtor(...args)
    }
  },
}))

import {
  BINANCE_SYNC_LIMITER,
  BINANCE_SYNC_QUEUE_NAME,
  BINANCE_WORKER_CONCURRENCY,
  SYNC_DEFAULT_JOB_OPTIONS,
  SYNC_JOB_NAME,
  SYNC_QUEUE_NAME,
  syncQueueNameFor,
} from '@/lib/queue/queueConfig'

describe('enqueueSync', () => {
  beforeEach(() => {
    vi.resetModules()
    add.mockClear()
    queueCtor.mockClear()
    connectionCtor.mockClear()
    vi.stubEnv('REDIS_URL', 'redis://localhost:6379')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('does not connect on import', async () => {
    await import('@/lib/queue/syncQueue')
    expect(connectionCtor).not.toHaveBeenCalled()
    expect(queueCtor).not.toHaveBeenCalled()
  })

  it('adds a job keyed by the account id with default job options', async () => {
    const { enqueueSync } = await import('@/lib/queue/syncQueue')
    await enqueueSync('acc-1', 'okx')
    await enqueueSync('acc-2', 'gateio')

    expect(queueCtor).toHaveBeenCalledTimes(1)
    expect(queueCtor.mock.calls[0][0]).toBe(SYNC_QUEUE_NAME)
    expect(queueCtor.mock.calls[0][1]).toMatchObject({ defaultJobOptions: SYNC_DEFAULT_JOB_OPTIONS })
    expect(add).toHaveBeenNthCalledWith(1, SYNC_JOB_NAME, { accountId: 'acc-1' }, { jobId: 'acc-1' })
    expect(add).toHaveBeenNthCalledWith(2, SYNC_JOB_NAME, { accountId: 'acc-2' }, { jobId: 'acc-2' })
  })

  it('routes binance to its own queue and others to the shared queue', async () => {
    const { enqueueSync } = await import('@/lib/queue/syncQueue')
    await enqueueSync('acc-b', 'binance')
    await enqueueSync('acc-o', 'okx')
    await enqueueSync('acc-b2', 'binance')

    expect(queueCtor.mock.calls.map((call) => call[0])).toEqual([BINANCE_SYNC_QUEUE_NAME, SYNC_QUEUE_NAME])
    expect(add).toHaveBeenNthCalledWith(1, SYNC_JOB_NAME, { accountId: 'acc-b' }, { jobId: 'acc-b' })
    expect(syncQueueNameFor('bybit')).toBe(SYNC_QUEUE_NAME)
    expect(syncQueueNameFor('bitget')).toBe(SYNC_QUEUE_NAME)
    expect(syncQueueNameFor('binance')).toBe(BINANCE_SYNC_QUEUE_NAME)
  })

  it('serializes and paces the binance queue', () => {
    expect(BINANCE_WORKER_CONCURRENCY).toBe(1)
    expect(BINANCE_SYNC_LIMITER.max).toBeGreaterThan(0)
    expect(BINANCE_SYNC_LIMITER.duration).toBeGreaterThan(0)
  })

  it('uses retry, backoff and cleanup defaults', () => {
    expect(SYNC_DEFAULT_JOB_OPTIONS.attempts).toBeGreaterThan(1)
    expect(SYNC_DEFAULT_JOB_OPTIONS.backoff).toMatchObject({ type: 'exponential' })
    expect(SYNC_DEFAULT_JOB_OPTIONS.removeOnComplete).toBe(true)
    expect(SYNC_DEFAULT_JOB_OPTIONS.removeOnFail).toBe(true)
  })

  it('rejects when REDIS_URL is missing', async () => {
    vi.stubEnv('REDIS_URL', '')
    const { enqueueSync } = await import('@/lib/queue/syncQueue')
    await expect(enqueueSync('acc-1', 'okx')).rejects.toThrow('REDIS_URL_MISSING')
  })
})
