import { getQuote, isKnownAsset, canonicalAsset, VENUE_CLIENTS } from '@/lib/market'
import {
  MAX_TOOL_SYMBOLS,
  QUERY_SYMBOL_PATTERN,
  SYMBOL_QUERY_STOPWORDS,
  VENUE_DISPLAY_NAMES,
} from '@/lib/market/constants'
import type { Quote } from '@/lib/market'

type GetMarketQuotesArgs = {
  symbols?: string
  query?: string
}

function parseSymbolsFromInput(input: string): string[] {
  const unique = new Set<string>()
  for (const token of input.split(/[\s,;|]+/)) {
    const upper = token.trim().toUpperCase()
    if (!upper || SYMBOL_QUERY_STOPWORDS.has(upper)) continue
    const asset = canonicalAsset(token)
    if (asset) unique.add(asset)
  }
  return Array.from(unique).slice(0, MAX_TOOL_SYMBOLS)
}

function extractSymbolsFromQuery(query: string): string[] {
  const unique = new Set<string>()
  for (const token of query.match(QUERY_SYMBOL_PATTERN) ?? []) {
    const upper = token.toUpperCase()
    if (SYMBOL_QUERY_STOPWORDS.has(upper)) continue
    const isTicker = token === upper
    if (isKnownAsset(token) || isTicker) {
      const asset = canonicalAsset(token)
      if (asset) unique.add(asset)
    }
  }
  return Array.from(unique).slice(0, MAX_TOOL_SYMBOLS)
}

function pickRequestedSymbols(args: GetMarketQuotesArgs): string[] {
  const fromSymbols = args.symbols ? parseSymbolsFromInput(args.symbols) : []
  if (fromSymbols.length > 0) return fromSymbols
  const query = args.query?.trim() ?? ''
  return query ? extractSymbolsFromQuery(query) : []
}

function toItem(quote: Quote): Record<string, unknown> {
  return {
    symbol: quote.symbol,
    name: quote.symbol,
    instrument: quote.instrument,
    market: quote.market,
    price: quote.price,
    change24hPct: quote.change24hPct,
    changePercent: quote.change24hPct,
    dayHigh: quote.high24h,
    dayLow: quote.low24h,
    volume24h: quote.volume24h,
    updatedAt: new Date(quote.ts).toISOString(),
    venue: quote.venue,
    source: VENUE_DISPLAY_NAMES[quote.venue],
    url: VENUE_CLIENTS[quote.venue].tradeUrl(quote.instrument, quote.market),
  }
}

export async function getMarketQuotesTool(args: GetMarketQuotesArgs): Promise<Record<string, unknown>> {
  const requestedSymbols = pickRequestedSymbols(args)

  if (requestedSymbols.length === 0) {
    return { success: false, error: 'NO_SYMBOLS_FOUND', count: 0, items: [] }
  }

  const quotes = await Promise.all(requestedSymbols.map((symbol) => getQuote(symbol)))
  const items: Record<string, unknown>[] = []
  const missingSymbols: string[] = []
  let available = 0

  quotes.forEach((quote, index) => {
    if (quote) {
      items.push(toItem(quote))
      available += 1
    } else {
      missingSymbols.push(requestedSymbols[index])
      items.push({ symbol: requestedSymbols[index], unavailable: true })
    }
  })

  if (available === 0) {
    return { success: false, error: 'QUOTE_FETCH_FAILED', count: 0, items, requestedSymbols, missingSymbols }
  }

  return { success: true, count: available, items, requestedSymbols, missingSymbols }
}
