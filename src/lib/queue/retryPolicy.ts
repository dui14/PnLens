import { SYNC_JOB_ATTEMPTS, TRANSIENT_SCAN_ERRORS } from './queueConfig'

export type ScanOutcome = { sync_status: 'synced' | 'error'; sync_error: string | null }

export type ResultDecision = 'complete' | 'retry' | 'final_transient'
export type ThrowDecision = 'rethrow' | 'mark_error_then_rethrow'

export function hasAttemptsRemaining(attemptsMade: number, attempts: number | undefined): boolean {
  return attemptsMade + 1 < (attempts ?? SYNC_JOB_ATTEMPTS)
}

export function isTransientOutcome(outcome: ScanOutcome): boolean {
  return (
    outcome.sync_status === 'error' &&
    outcome.sync_error !== null &&
    TRANSIENT_SCAN_ERRORS.includes(outcome.sync_error)
  )
}

export function decideAfterResult(
  outcome: ScanOutcome,
  attemptsMade: number,
  attempts: number | undefined
): ResultDecision {
  if (!isTransientOutcome(outcome)) return 'complete'
  return hasAttemptsRemaining(attemptsMade, attempts) ? 'retry' : 'final_transient'
}

export function decideAfterThrow(attemptsMade: number, attempts: number | undefined): ThrowDecision {
  return hasAttemptsRemaining(attemptsMade, attempts) ? 'rethrow' : 'mark_error_then_rethrow'
}
