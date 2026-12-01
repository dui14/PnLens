import { Queue } from 'bullmq'
import type { Exchange } from '@/lib/types'
import { SYNC_DEFAULT_JOB_OPTIONS, SYNC_JOB_NAME, syncQueueNameFor } from './queueConfig'
import { createRedisConnection } from './redisConnection'

const queues = new Map<string, Queue>()

function getSyncQueue(name: string): Queue {
  let queue = queues.get(name)
  if (!queue) {
    queue = new Queue(name, {
      connection: createRedisConnection('producer'),
      defaultJobOptions: SYNC_DEFAULT_JOB_OPTIONS,
    })
    queues.set(name, queue)
  }
  return queue
}

export async function enqueueSync(accountId: string, exchange: Exchange): Promise<void> {
  await getSyncQueue(syncQueueNameFor(exchange)).add(SYNC_JOB_NAME, { accountId }, { jobId: accountId })
}
