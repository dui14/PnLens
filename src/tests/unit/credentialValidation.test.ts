import { describe, expect, it } from 'vitest'
import {
  interpretBinanceRestrictions,
  interpretBitgetApiKeyInfo,
  interpretBybitQueryApi,
  interpretGateMainKeys,
  interpretOkxConfig,
} from '@/lib/adapters/credentialValidation'

const API_KEY = 'unit-api-key'

const binanceReadOnly = {
  enableReading: true,
  enableSpotAndMarginTrading: false,
  enableWithdrawals: false,
  enableInternalTransfer: false,
  permitsUniversalTransfer: false,
  ipRestrict: true,
}

describe('binance restrictions', () => {
  it('accepts a confirmed read-only key', () => {
    expect(interpretBinanceRestrictions(200, binanceReadOnly)).toMatchObject({ ok: true, permissions: ['enableReading'] })
  })

  it('rejects when a flag is missing', () => {
    const partial: Record<string, boolean> = { ...binanceReadOnly }
    delete partial.enableInternalTransfer
    expect(interpretBinanceRestrictions(200, partial)).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
  })

  it('rejects an empty body', () => {
    expect(interpretBinanceRestrictions(200, {})).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
  })

  it('keeps withdraw, trade and transfer detection', () => {
    expect(interpretBinanceRestrictions(200, { ...binanceReadOnly, enableWithdrawals: true }).code).toBe('WITHDRAW_PERMISSION_DETECTED')
    expect(interpretBinanceRestrictions(200, { ...binanceReadOnly, enableSpotAndMarginTrading: true }).code).toBe('TRADE_PERMISSION_DETECTED')
    expect(interpretBinanceRestrictions(200, { ...binanceReadOnly, enableInternalTransfer: true }).code).toBe('TRANSFER_PERMISSION_DETECTED')
  })

  it('keeps a disabled IP restriction as a warning only', () => {
    expect(interpretBinanceRestrictions(200, { ...binanceReadOnly, ipRestrict: false })).toMatchObject({
      ok: true,
      warnings: ['IP_RESTRICT_DISABLED'],
    })
  })
})

describe('okx config', () => {
  const body = (perm: unknown) => ({ code: '0', data: [{ perm }] })

  it('accepts exactly read_only', () => {
    expect(interpretOkxConfig(200, body('read_only'))).toMatchObject({ ok: true, permissions: ['read_only'] })
  })

  it('rejects unknown or missing permission data', () => {
    expect(interpretOkxConfig(200, body('mystery'))).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
    expect(interpretOkxConfig(200, body(''))).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
    expect(interpretOkxConfig(200, { code: '0', data: [{}] })).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
    expect(interpretOkxConfig(200, { code: '0', data: [] })).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
  })

  it('keeps withdraw and trade detection', () => {
    expect(interpretOkxConfig(200, body('read_only,withdraw')).code).toBe('WITHDRAW_PERMISSION_DETECTED')
    expect(interpretOkxConfig(200, body('read_only,trade')).code).toBe('TRADE_PERMISSION_DETECTED')
  })
})

describe('bybit query-api', () => {
  const body = (result: unknown) => ({ retCode: 0, result })

  it('accepts readOnly 1', () => {
    expect(interpretBybitQueryApi(200, body({ readOnly: 1, ips: ['203.0.113.10'] }))).toMatchObject({
      ok: true,
      permissions: ['readOnly'],
      warnings: [],
    })
  })

  it('rejects when readOnly is absent or unparseable', () => {
    expect(interpretBybitQueryApi(200, body({}))).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
    expect(interpretBybitQueryApi(200, body({ readOnly: 'maybe' }))).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
    expect(interpretBybitQueryApi(200, { retCode: 0 })).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
  })

  it('keeps trade and withdraw detection', () => {
    expect(interpretBybitQueryApi(200, body({ readOnly: 0 })).code).toBe('TRADE_PERMISSION_DETECTED')
    expect(interpretBybitQueryApi(200, body({ readOnly: 0, permissions: { Wallet: ['Withdraw'] } })).code).toBe('WITHDRAW_PERMISSION_DETECTED')
  })
})

describe('bitget api key info', () => {
  const body = (authorities: unknown, status: unknown = 'normal') => ({
    code: '00000',
    data: { authorities, status, ipList: ['203.0.113.10'] },
  })

  it('accepts exactly readonly', () => {
    expect(interpretBitgetApiKeyInfo(200, body(['readonly']))).toMatchObject({ ok: true, permissions: ['readonly'], warnings: [] })
  })

  it('rejects unknown authorities, missing status and missing data', () => {
    expect(interpretBitgetApiKeyInfo(200, body(['readonly', 'mystery']))).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
    expect(interpretBitgetApiKeyInfo(200, body([]))).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
    expect(interpretBitgetApiKeyInfo(200, body(['readonly'], null))).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
    expect(interpretBitgetApiKeyInfo(200, { code: '00000', data: {} })).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
  })

  it('keeps withdraw, trade and transfer detection', () => {
    expect(interpretBitgetApiKeyInfo(200, body(['readonly', 'withdraw'])).code).toBe('WITHDRAW_PERMISSION_DETECTED')
    expect(interpretBitgetApiKeyInfo(200, body(['readonly', 'trade'])).code).toBe('TRADE_PERMISSION_DETECTED')
    expect(interpretBitgetApiKeyInfo(200, body(['readonly', 'transfer'])).code).toBe('TRANSFER_PERMISSION_DETECTED')
  })
})

describe('gate main_keys', () => {
  const entry = (perms: unknown) => [{ key: API_KEY, state: 1, perms, ip_whitelist: ['203.0.113.10'] }]

  it('accepts a key whose every permission is read-only', () => {
    expect(
      interpretGateMainKeys(200, entry([{ name: 'spot', read_only: true }, { name: 'futures', read_only: true }]), API_KEY)
    ).toMatchObject({ ok: true, permissions: ['spot', 'futures'], warnings: [] })
  })

  it('rejects withdraw, trade and transfer writes', () => {
    expect(interpretGateMainKeys(200, entry([{ name: 'withdrawal', read_only: false }]), API_KEY).code).toBe('WITHDRAW_PERMISSION_DETECTED')
    expect(interpretGateMainKeys(200, entry([{ name: 'futures', read_only: false }]), API_KEY).code).toBe('TRADE_PERMISSION_DETECTED')
    expect(interpretGateMainKeys(200, entry([{ name: 'wallet', read_only: false }]), API_KEY).code).toBe('TRANSFER_PERMISSION_DETECTED')
  })

  it('rejects an unknown writable permission as trade capable', () => {
    expect(interpretGateMainKeys(200, entry([{ name: 'mystery', read_only: false }]), API_KEY).code).toBe('TRADE_PERMISSION_DETECTED')
  })

  it('rejects the account detail shape as unverified', () => {
    const body = { uta_type: '', ip_whitelist: [], key: { mode: 3 }, user_id: 1 }
    expect(interpretGateMainKeys(200, body, API_KEY)).toMatchObject({ ok: false, code: 'PERMISSIONS_UNVERIFIED' })
  })
})
