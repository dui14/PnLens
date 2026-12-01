import './loadEnv'
import { Worker, type Job, type WorkerOptions } from 'bullmq'
import { updateSyncStatus } from '@/lib/db/exchangeDb'
import { requireServiceRoleClient, runScan, type ScanRunResult } from '@/lib/scan/runScan'
import {
  BINANCE_SYNC_LIMITER,
  BINANCE_SYNC_QUEUE_NAME,
  BINANCE_WORKER_CONCURRENCY,
  SYNC_QUEUE_NAME,
  SYNC_WORKER_CONCURRENCY,
  TRANSIENT_ERROR_CODE,
} from '@/lib/queue/queueConfig'
import { createRedisConnection } from '@/lib/queue/redisConnection'
import { decideAfterResult, decideAfterThrow } from '@/lib/queue/retryPolicy'

type SyncJobData = { accountId: string }

const startedAt = new Map<string, number>()

function elapsedMs(jobId: string | undefined): number {
  const start = jobId ? startedAt.get(jobId) : undefined
  return start === undefined ? 0 : Date.now() - start
}

async function scanOrMarkFailed(job: Job<SyncJobData>): Promise<ScanRunResult> {
  try {
    return await runScan(job.data.accountId)
  } catch (error) {
    if (decideAfterThrow(job.attemptsMade, job.opts.attempts) === 'mark_error_then_rethrow') {
      await updateSyncStatus(requireServiceRoleClient(), job.data.accountId, 'error', TRANSIENT_ERROR_CODE)
    }
    throw error
  }
}

async function processSync(job: Job<SyncJobData>): Promise<void> {
  const result = await scanOrMarkFailed(job)
  const decision = decideAfterResult(result, job.attemptsMade, job.opts.attempts)
  if (decision === 'retry') {
    await updateSyncStatus(requireServiceRoleClient(), job.data.accountId, 'syncing', null)
    throw new Error(result.sync_error ?? TRANSIENT_ERROR_CODE)
  }
  if (decision === 'final_transient') {
    console.error(`[worker] transient failure on final attempt jobId=${job.id} error=${result.sync_error}`)
  }
}

function createSyncWorker(name: string, options: Pick<WorkerOptions, 'concurrency' | 'limiter'>): Worker<SyncJobData> {
  const worker = new Worker<SyncJobData>(
    name,
    async (job) => {
      if (job.id) startedAt.set(job.id, Date.now())
      console.log(`[worker] start queue=${name} jobId=${job.id} attempt=${job.attemptsMade + 1}`)
      await processSync(job)
    },
    { connection: createRedisConnection('worker'), ...options }
  )

  worker.on('completed', (job) => {
    console.log(`[worker] complete queue=${name} jobId=${job.id} durationMs=${elapsedMs(job.id)}`)
    if (job.id) startedAt.delete(job.id)
  })

  worker.on('failed', (job, error) => {
    console.error(`[worker] failed queue=${name} jobId=${job?.id} durationMs=${elapsedMs(job?.id)} error=${error.message}`)
    if (job?.id) startedAt.delete(job.id)
  })

  worker.on('error', (error) => {
    console.error(`[worker] error queue=${name} ${error.message}`)
  })

  return worker
}

const workers = [
  createSyncWorker(SYNC_QUEUE_NAME, { concurrency: SYNC_WORKER_CONCURRENCY }),
  createSyncWorker(BINANCE_SYNC_QUEUE_NAME, {
    concurrency: BINANCE_WORKER_CONCURRENCY,
    limiter: BINANCE_SYNC_LIMITER,
  }),
]

async function shutdown(signal: string): Promise<void> {
  console.log(`[worker] ${signal} received, closing`)
  await Promise.all(workers.map((worker) => worker.close()))
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))

console.log(`[worker] listening queues=${SYNC_QUEUE_NAME},${BINANCE_SYNC_QUEUE_NAME}`)
