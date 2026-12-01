export const SYNC_MODES = ['inline', 'queue'] as const

export type SyncMode = (typeof SYNC_MODES)[number]

export const DEFAULT_SYNC_MODE: SyncMode = 'inline'

export function parseSyncMode(value: string | undefined): SyncMode {
  const normalized = value?.trim().toLowerCase()
  return SYNC_MODES.find((mode) => mode === normalized) ?? DEFAULT_SYNC_MODE
}

export function getSyncMode(): SyncMode {
  return parseSyncMode(process.env.SYNC_MODE)
}
