import IORedis from 'ioredis'
import { REDIS_CONNECT_TIMEOUT_MS, getRedisUrl } from './queueConfig'

export type RedisRole = 'producer' | 'worker'

export function createRedisConnection(role: RedisRole): IORedis {
  const url = getRedisUrl()
  if (!url) throw new Error('REDIS_URL_MISSING')
  return new IORedis(url, {
    connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
    maxRetriesPerRequest: role === 'worker' ? null : 1,
    enableOfflineQueue: role === 'worker',
  })
}
