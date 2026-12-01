import type { JobsOptions } from 'bullmq'
import type { Exchange } from '@/lib/types'

export const SYNC_QUEUE_NAME = 'exchange-sync'
export const SYNC_JOB_NAME = 'scan'
export const SYNC_JOB_ATTEMPTS = 3
export const SYNC_JOB_BACKOFF_DELAY_MS = 30_000
export const SYNC_WORKER_CONCURRENCY = 2
export const REDIS_CONNECT_TIMEOUT_MS = 5_000

export const SYNC_DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: SYNC_JOB_ATTEMPTS,
  backoff: { type: 'exponential', delay: SYNC_JOB_BACKOFF_DELAY_MS },
  removeOnComplete: true,
  removeOnFail: true,
}

export const TRANSIENT_ERROR_CODE = 'EXCHANGE_ERROR'
export const TRANSIENT_SCAN_ERRORS: readonly string[] = [TRANSIENT_ERROR_CODE]

export function getRedisUrl(): string | undefined {
  return process.env.REDIS_URL?.trim() || undefined
}

export const BINANCE_SYNC_QUEUE_NAME = 'exchange-sync-binance'
export const BINANCE_WORKER_CONCURRENCY = 1
export const BINANCE_SYNC_LIMITER = { max: 1, duration: 30_000 } as const

export function syncQueueNameFor(exchange: Exchange): string {
  return exchange === 'binance' ? BINANCE_SYNC_QUEUE_NAME : SYNC_QUEUE_NAME
}
