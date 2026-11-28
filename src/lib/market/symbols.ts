import {
  KNOWN_CRYPTO_ASSETS,
  MIN_BASE_SYMBOL_LENGTH,
  PERP_ASSETS,
  QUOTE_ASSET,
  QUOTE_SUFFIXES,
  SYMBOL_ALIASES,
} from './constants'
import type { MarketTarget, ResolvedSymbol } from './types'

function cleanInput(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

function stripQuoteSuffix(compact: string): string {
  for (const suffix of QUOTE_SUFFIXES) {
    if (compact.endsWith(suffix) && compact.length - suffix.length >= MIN_BASE_SYMBOL_LENGTH) {
      return compact.slice(0, -suffix.length)
    }
  }
  return compact
}

export function canonicalAsset(raw: string): string {
  const compact = cleanInput(raw)
  if (!compact) return ''
  const aliased = SYMBOL_ALIASES[compact]
  if (aliased) return aliased
  const base = stripQuoteSuffix(compact)
  return SYMBOL_ALIASES[base] ?? base
}

function spotTarget(asset: string): MarketTarget {
  return {
    market: 'spot',
    instruments: {
      binance: `${asset}${QUOTE_ASSET}`,
      okx: `${asset}-${QUOTE_ASSET}`,
      bybit: `${asset}${QUOTE_ASSET}`,
    },
  }
}

function perpTarget(asset: string): MarketTarget {
  const known = PERP_ASSETS[asset]
  if (known) {
    return { market: 'perp', instruments: { binance: known.binance, okx: known.okx, bybit: known.bybit } }
  }
  return {
    market: 'perp',
    instruments: {
      binance: `${asset}${QUOTE_ASSET}`,
      okx: `${asset}-${QUOTE_ASSET}-SWAP`,
      bybit: `${asset}${QUOTE_ASSET}`,
    },
  }
}

export function isKnownAsset(raw: string): boolean {
  const asset = canonicalAsset(raw)
  return Boolean(PERP_ASSETS[asset]) || KNOWN_CRYPTO_ASSETS.includes(asset)
}

export function resolveSymbol(raw: string): ResolvedSymbol | null {
  const asset = canonicalAsset(raw)
  if (!asset) return null
  if (PERP_ASSETS[asset]) {
    return { asset, targets: [perpTarget(asset)] }
  }
  return { asset, targets: [spotTarget(asset), perpTarget(asset)] }
}
