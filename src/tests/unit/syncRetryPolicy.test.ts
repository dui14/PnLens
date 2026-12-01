import { describe, expect, it } from 'vitest'
import { SYNC_JOB_ATTEMPTS } from '@/lib/queue/queueConfig'
import { decideAfterResult, decideAfterThrow, hasAttemptsRemaining } from '@/lib/queue/retryPolicy'

const transient = { sync_status: 'error', sync_error: 'EXCHANGE_ERROR' } as const
const permanent = { sync_status: 'error', sync_error: 'DECRYPTION_FAILED' } as const
const ok = { sync_status: 'synced', sync_error: null } as const

describe('retry policy', () => {
  it('counts remaining attempts from attemptsMade', () => {
    expect(hasAttemptsRemaining(0, 3)).toBe(true)
    expect(hasAttemptsRemaining(1, 3)).toBe(true)
    expect(hasAttemptsRemaining(2, 3)).toBe(false)
  })

  it('defaults to the configured attempts when job has none', () => {
    expect(hasAttemptsRemaining(SYNC_JOB_ATTEMPTS - 2, undefined)).toBe(true)
    expect(hasAttemptsRemaining(SYNC_JOB_ATTEMPTS - 1, undefined)).toBe(false)
  })

  it('retries a transient result while attempts remain', () => {
    expect(decideAfterResult(transient, 0, 3)).toBe('retry')
    expect(decideAfterResult(transient, 1, 3)).toBe('retry')
  })

  it('completes a transient result on the final attempt', () => {
    expect(decideAfterResult(transient, 2, 3)).toBe('final_transient')
  })

  it('completes permanent errors and successes without retry', () => {
    expect(decideAfterResult(permanent, 0, 3)).toBe('complete')
    expect(decideAfterResult(ok, 0, 3)).toBe('complete')
  })

  it('rethrows scan exceptions until the final attempt, then marks error', () => {
    expect(decideAfterThrow(0, 3)).toBe('rethrow')
    expect(decideAfterThrow(1, 3)).toBe('rethrow')
    expect(decideAfterThrow(2, 3)).toBe('mark_error_then_rethrow')
  })
})
