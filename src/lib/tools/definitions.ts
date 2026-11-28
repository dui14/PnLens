import { CANDLE_INTERVALS } from '@/lib/market/types'
import { INDICATOR_LIMITS } from '@/lib/engines/indicators'
import {
  TOOL_CANDLES_DEFAULT,
  TOOL_CANDLES_MAX,
  TOOL_CANDLES_MIN,
  TOOL_INDICATORS_MAX,
  TOOL_INDICATORS_MIN,
} from '@/lib/ai/guardrails'

export const TOOL_NAMES = [
  'get_trade_history',
  'get_pnl_stats',
  'get_crypto_news',
  'get_market_quotes',
  'get_technical_indicators',
] as const
export type ToolName = (typeof TOOL_NAMES)[number]

export const TOOL_EXCHANGES = ['all', 'binance', 'okx', 'bybit', 'bitget', 'gateio'] as const
export type ToolExchange = (typeof TOOL_EXCHANGES)[number]

export const TOOL_PERIODS = ['7d', '30d', '90d'] as const
export type ToolPeriod = (typeof TOOL_PERIODS)[number]

type ToolParameter = {
  type: 'string' | 'number' | 'boolean' | 'object' | 'array'
  description: string
  enum?: readonly string[]
  properties?: Record<string, ToolParameter>
  required?: string[]
  items?: ToolParameter
  minItems?: number
  maxItems?: number
  additionalProperties?: boolean
}

type ToolParameters = {
  type: 'object'
  properties: Record<string, ToolParameter>
  required?: string[]
  additionalProperties?: boolean
}

const INDICATOR_TYPES = ['EMA', 'SMA', 'RSI', 'MACD', 'BB', 'VOLUME'] as const

export type OpenRouterToolDefinition = {
  type: 'function'
  function: {
    name: ToolName
    description: string
    parameters: ToolParameters
  }
}

export const TOOL_DEFINITIONS: OpenRouterToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_trade_history',
      description:
        "Get the signed-in user's own recent closed trades from PnLens. Use when the user asks about specific trades, their trade history, best or worst trades, or a symbol or exchange they traded. Do not use for aggregate PNL, win rate or totals (use get_pnl_stats), for greetings or concept questions, or for market prices.",
      parameters: {
        type: 'object',
        properties: {
          exchange: {
            type: 'string',
            description: 'Filter by exchange',
            enum: TOOL_EXCHANGES,
          },
          symbol: {
            type: 'string',
            description: 'Filter by trading pair, for example BTCUSDT',
          },
          limit: {
            type: 'number',
            description: 'Maximum number of trades, minimum 1, maximum 50',
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_pnl_stats',
      description:
        "Get the signed-in user's own PNL statistics (total PNL, win rate, trade count, fees) over a 7, 30 or 90 day period, optionally per exchange. Use when the user asks how they are performing or about profit, loss, win rate or fees. Do not use for individual trade lists (use get_trade_history), for market prices or news, or for greetings and concept questions.",
      parameters: {
        type: 'object',
        properties: {
          period: {
            type: 'string',
            description: 'Statistics period',
            enum: TOOL_PERIODS,
          },
          exchange: {
            type: 'string',
            description: 'Filter by exchange',
            enum: TOOL_EXCHANGES,
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_crypto_news',
      description:
        "Get the latest crypto news headlines from public RSS feeds, optionally filtered by a keyword. Use when the user asks for news, headlines, sentiment or what is happening in the crypto market. Do not use for prices (use get_market_quotes), for the user's own trades or PNL, or for general concept questions.",
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Keyword to filter news, for example bitcoin, ethereum, etf',
          },
          limit: {
            type: 'number',
            description: 'Maximum number of news items, minimum 1, maximum 12',
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_market_quotes',
      description:
        "Get current prices from Binance, OKX or Bybit. Supported: crypto spot (BTC, ETH, SOL, BNB, XRP and other major coins, as USDT pairs), stock and index perpetual contracts that track the underlying (NVDA, TSLA, AAPL, SPY, QQQ), gold (XAU) and silver (XAG). Use when the user asks for a current price or quote of a supported asset. Do not use for the user's own trades or PNL, for news, for chart or indicator analysis (use get_technical_indicators), or for unsupported assets.",
      parameters: {
        type: 'object',
        properties: {
          symbols: {
            type: 'string',
            description: 'Comma-separated list of symbols. Example: XAUUSD,NVDA',
          },
          query: {
            type: 'string',
            description: 'Question or keyword used to extract symbols when symbols is not provided',
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_technical_indicators',
      description:
        'Compute technical indicators (EMA, SMA, RSI, MACD, Bollinger Bands, volume) from live candles for a symbol and timeframe, with a recent candle summary (highs, lows, range). Use only when the user asked for chart or technical analysis AND the symbol, the timeframe and the indicators are all known, either stated by the user or accepted by the user as defaults. Do not use for plain price questions (use get_market_quotes), and do not call it when the timeframe or indicators are missing; ask the user first. Pass exactly the parameters the user requested.',
      parameters: {
        type: 'object',
        properties: {
          symbol: {
            type: 'string',
            description: 'Asset symbol, for example BTC, ETH, NVDA, XAU',
          },
          interval: {
            type: 'string',
            description: 'Candle timeframe',
            enum: CANDLE_INTERVALS,
          },
          indicators: {
            type: 'array',
            description: `Indicators to compute, ${TOOL_INDICATORS_MIN} to ${TOOL_INDICATORS_MAX} items`,
            minItems: TOOL_INDICATORS_MIN,
            maxItems: TOOL_INDICATORS_MAX,
            items: {
              type: 'object',
              description:
                'One indicator. type EMA, SMA, RSI and VOLUME use period. type MACD uses fast, slow and signal (fast must be less than slow). type BB uses period and stdDev. Omitted params use defaults: EMA/SMA/BB/VOLUME period 20, RSI period 14, MACD 12/26/9, BB stdDev 2.',
              properties: {
                type: {
                  type: 'string',
                  description: 'Indicator type',
                  enum: INDICATOR_TYPES,
                },
                period: {
                  type: 'number',
                  description: `Lookback in candles for EMA, SMA, RSI, BB and VOLUME, integer ${INDICATOR_LIMITS.period.min} to ${INDICATOR_LIMITS.period.max}`,
                },
                fast: {
                  type: 'number',
                  description: 'MACD fast EMA period, default 12, must be less than slow',
                },
                slow: {
                  type: 'number',
                  description: 'MACD slow EMA period, default 26',
                },
                signal: {
                  type: 'number',
                  description: 'MACD signal period, default 9',
                },
                stdDev: {
                  type: 'number',
                  description: `Bollinger Bands standard deviation multiplier, ${INDICATOR_LIMITS.stdDev.min} to ${INDICATOR_LIMITS.stdDev.max}, default 2`,
                },
              },
              required: ['type'],
              additionalProperties: false,
            },
          },
          candles: {
            type: 'number',
            description: `Number of recent candles to analyse, ${TOOL_CANDLES_MIN} to ${TOOL_CANDLES_MAX}, default ${TOOL_CANDLES_DEFAULT}`,
          },
        },
        required: ['symbol', 'interval', 'indicators'],
        additionalProperties: false,
      },
    },
  },
]
