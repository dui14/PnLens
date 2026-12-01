import { describe, it, expect } from 'vitest'
import { listEnvFiles } from '@/lib/config/envFiles'

describe('listEnvFiles', () => {
  it('orders production files by Next precedence', () => {
    expect(listEnvFiles('production')).toEqual(['.env.production.local', '.env.local', '.env.production', '.env'])
  })

  it('defaults to development', () => {
    expect(listEnvFiles(undefined)).toEqual(['.env.development.local', '.env.local', '.env.development', '.env'])
  })

  it('skips .env.local for test', () => {
    expect(listEnvFiles('test')).toEqual(['.env.test.local', '.env.test', '.env'])
  })
})
