import { StrategyConfig } from './types';

export function createDefaultStrategyTemplates(): StrategyConfig[] {
  const now = '2026-01-01T00:00:00.000Z';

  return [
    {
      id: 'tpl-sma-crossover',
      name: 'SMA 20 / 50 Trend Crossover',
      description:
        'Classic dual moving-average trend follower. Enters when fast SMA(20) crosses above slow SMA(50) and exits on reverse cross.',
      templateId: 'sma-crossover',
      direction: 'long_only',
      entryGroupCombinator: 'AND',
      entryGroups: [
        {
          id: 'g-sma-in-1',
          logic: 'AND',
          rules: [
            {
              id: 'r-sma-in-1',
              left: { type: 'SMA', period: 20 },
              operator: 'crosses_above',
              right: { type: 'SMA', period: 50 },
            },
          ],
        },
      ],
      exitGroupCombinator: 'OR',
      exitGroups: [
        {
          id: 'g-sma-out-1',
          logic: 'AND',
          rules: [
            {
              id: 'r-sma-out-1',
              left: { type: 'SMA', period: 20 },
              operator: 'crosses_below',
              right: { type: 'SMA', period: 50 },
            },
          ],
        },
      ],
      stopLossPct: 7.5,
      takeProfitPct: null,
      positionSizing: 'percent_equity',
      positionSizeValue: 95,
      atrRiskMultiplier: 2,
      initialCapital: 100_000,
      feeBps: 5,
      slippageBps: 5,
      executionModel: 'next_open',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl-ema-momentum',
      name: 'EMA 12 / 26 Momentum Filter',
      description:
        'Combines fast/slow exponential moving average alignment with positive 14-day rate-of-change momentum confirmation.',
      templateId: 'ema-momentum',
      direction: 'long_only',
      entryGroupCombinator: 'AND',
      entryGroups: [
        {
          id: 'g-ema-in-1',
          logic: 'AND',
          rules: [
            {
              id: 'r-ema-in-1',
              left: { type: 'EMA', period: 12 },
              operator: '>',
              right: { type: 'EMA', period: 26 },
            },
            {
              id: 'r-ema-in-2',
              left: { type: 'MOMENTUM', period: 14 },
              operator: '>',
              right: { type: 'CONSTANT', value: 1.5 },
            },
          ],
        },
      ],
      exitGroupCombinator: 'OR',
      exitGroups: [
        {
          id: 'g-ema-out-1',
          logic: 'OR',
          rules: [
            {
              id: 'r-ema-out-1',
              left: { type: 'EMA', period: 12 },
              operator: '<',
              right: { type: 'EMA', period: 26 },
            },
            {
              id: 'r-ema-out-2',
              left: { type: 'MOMENTUM', period: 14 },
              operator: '<',
              right: { type: 'CONSTANT', value: -2 },
            },
          ],
        },
      ],
      stopLossPct: 6,
      takeProfitPct: 18,
      positionSizing: 'percent_equity',
      positionSizeValue: 90,
      atrRiskMultiplier: 2,
      initialCapital: 100_000,
      feeBps: 5,
      slippageBps: 5,
      executionModel: 'next_open',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl-rsi-reversion',
      name: 'RSI(14) Mean Reversion',
      description:
        'Contrarian mean-reversion model entering on short-term oversold RSI(<32) extensions and exiting as momentum normalizes above RSI(62).',
      templateId: 'rsi-reversion',
      direction: 'long_only',
      entryGroupCombinator: 'AND',
      entryGroups: [
        {
          id: 'g-rsi-in-1',
          logic: 'AND',
          rules: [
            {
              id: 'r-rsi-in-1',
              left: { type: 'RSI', period: 14 },
              operator: '<',
              right: { type: 'CONSTANT', value: 32 },
            },
          ],
        },
      ],
      exitGroupCombinator: 'OR',
      exitGroups: [
        {
          id: 'g-rsi-out-1',
          logic: 'AND',
          rules: [
            {
              id: 'r-rsi-out-1',
              left: { type: 'RSI', period: 14 },
              operator: '>',
              right: { type: 'CONSTANT', value: 62 },
            },
          ],
        },
      ],
      stopLossPct: 5,
      takeProfitPct: 10,
      positionSizing: 'percent_equity',
      positionSizeValue: 85,
      atrRiskMultiplier: 2,
      initialCapital: 100_000,
      feeBps: 5,
      slippageBps: 5,
      executionModel: 'next_open',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl-macd-trend',
      name: 'MACD(12,26,9) Trend Following',
      description:
        'Captures intermediate directional swings when MACD line crosses its 9-period signal line, supporting Long/Short simulation.',
      templateId: 'macd-trend',
      direction: 'long_short',
      entryGroupCombinator: 'AND',
      entryGroups: [
        {
          id: 'g-macd-in-1',
          logic: 'AND',
          rules: [
            {
              id: 'r-macd-in-1',
              left: { type: 'MACD_LINE', fastPeriod: 12, slowPeriod: 26, signalPeriod: 9 },
              operator: 'crosses_above',
              right: { type: 'MACD_SIGNAL', fastPeriod: 12, slowPeriod: 26, signalPeriod: 9 },
            },
          ],
        },
      ],
      exitGroupCombinator: 'OR',
      exitGroups: [
        {
          id: 'g-macd-out-1',
          logic: 'AND',
          rules: [
            {
              id: 'r-macd-out-1',
              left: { type: 'MACD_LINE', fastPeriod: 12, slowPeriod: 26, signalPeriod: 9 },
              operator: 'crosses_below',
              right: { type: 'MACD_SIGNAL', fastPeriod: 12, slowPeriod: 26, signalPeriod: 9 },
            },
          ],
        },
      ],
      stopLossPct: 6,
      takeProfitPct: null,
      positionSizing: 'percent_equity',
      positionSizeValue: 80,
      atrRiskMultiplier: 2,
      initialCapital: 100_000,
      feeBps: 5,
      slippageBps: 5,
      executionModel: 'next_open',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl-bb-reversion',
      name: 'Bollinger Band (20, 2σ) Reversion',
      description:
        'Volatility-envelope mean reversion buying closes below the lower 2σ band and taking profit on return to the 20-day mean.',
      templateId: 'bb-reversion',
      direction: 'long_only',
      entryGroupCombinator: 'AND',
      entryGroups: [
        {
          id: 'g-bb-in-1',
          logic: 'AND',
          rules: [
            {
              id: 'r-bb-in-1',
              left: { type: 'PRICE', priceField: 'close' },
              operator: '<',
              right: { type: 'BB_LOWER', period: 20, stdDev: 2 },
            },
          ],
        },
      ],
      exitGroupCombinator: 'OR',
      exitGroups: [
        {
          id: 'g-bb-out-1',
          logic: 'AND',
          rules: [
            {
              id: 'r-bb-out-1',
              left: { type: 'PRICE', priceField: 'close' },
              operator: '>',
              right: { type: 'BB_MIDDLE', period: 20, stdDev: 2 },
            },
          ],
        },
      ],
      stopLossPct: 5.5,
      takeProfitPct: 12,
      positionSizing: 'percent_equity',
      positionSizeValue: 90,
      atrRiskMultiplier: 2,
      initialCapital: 100_000,
      feeBps: 5,
      slippageBps: 5,
      executionModel: 'next_open',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tpl-channel-breakout',
      name: 'Donchian 20-Day Volume Breakout',
      description:
        'Channel breakout entering when close clears the prior 20-day high on above-average volume, exiting below the prior 10-day low.',
      templateId: 'breakout',
      direction: 'long_only',
      entryGroupCombinator: 'AND',
      entryGroups: [
        {
          id: 'g-brk-in-1',
          logic: 'AND',
          rules: [
            {
              id: 'r-brk-in-1',
              left: { type: 'PRICE', priceField: 'close' },
              operator: '>',
              right: { type: 'HIGHEST_HIGH', period: 20 },
            },
            {
              id: 'r-brk-in-2',
              left: { type: 'VOLUME' },
              operator: '>',
              right: { type: 'VOLUME_MA', period: 20 },
            },
          ],
        },
      ],
      exitGroupCombinator: 'OR',
      exitGroups: [
        {
          id: 'g-brk-out-1',
          logic: 'AND',
          rules: [
            {
              id: 'r-brk-out-1',
              left: { type: 'PRICE', priceField: 'close' },
              operator: '<',
              right: { type: 'LOWEST_LOW', period: 10 },
            },
          ],
        },
      ],
      stopLossPct: 8,
      takeProfitPct: null,
      positionSizing: 'atr_risk',
      positionSizeValue: 1.5,
      atrRiskMultiplier: 2,
      initialCapital: 100_000,
      feeBps: 5,
      slippageBps: 5,
      executionModel: 'next_open',
      createdAt: now,
      updatedAt: now,
    },
  ];
}
