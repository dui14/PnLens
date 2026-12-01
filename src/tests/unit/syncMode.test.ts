import { describe, expect, it } from 'vitest'
import { DEFAULT_SYNC_MODE, parseSyncMode } from '@/lib/config/syncMode'

describe('parseSyncMode', () => {
  it('accepts queue and inline', () => {
    expect(parseSyncMode('queue')).toBe('queue')
    expect(parseSyncMode('inline')).toBe('inline')
  })

  it('normalizes case and whitespace', () => {
    expect(parseSyncMode('  QUEUE ')).toBe('queue')
  })

  it('falls back to the default for missing or invalid values', () => {
    expect(parseSyncMode(undefined)).toBe(DEFAULT_SYNC_MODE)
    expect(parseSyncMode('')).toBe(DEFAULT_SYNC_MODE)
    expect(parseSyncMode('redis')).toBe(DEFAULT_SYNC_MODE)
    expect(DEFAULT_SYNC_MODE).toBe('inline')
  })
})
