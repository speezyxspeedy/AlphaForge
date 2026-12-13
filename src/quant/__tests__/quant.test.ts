import { describe, expect, it } from 'vitest';
import { runBacktest } from '../backtestEngine';
import { parseOHLCVCsv } from '../csvParser';
import {
  calculateATR,
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateMomentum,
  calculateRSI,
  calculateSMA,
  calculateVolumeMA,
} from '../indicators';
import {
  calculateCAGR,
  calculateDrawdowns,
  calculateSharpeRatio,
  calculateSimpleReturns,
  calculateSortinoRatio,
} from '../metrics';
import { runMonteCarloSimulation } from '../monteCarlo';
import { runPortfolioOptimization } from '../portfolioOptimizer';
import { createSampleDatasets } from '../sampleData';
import { createDefaultStrategyTemplates } from '../strategyTemplates';
import { Dataset, OHLCVBar, StrategyConfig } from '../types';

function makeBars(closes: number[], opens?: number[]): OHLCVBar[] {
  return closes.map((c, i) => {
    const o = opens ? opens[i] : c;
    const d = new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
    return {
      date: d,
      timestamp: Date.parse(`${d}T00:00:00Z`),
      open: o,
      high: Math.max(o, c) + 1,
      low: Math.max(0.1, Math.min(o, c) - 1),
      close: c,
      volume: 1000 + i * 10,
    };
  });
}

describe('1. Indicator Calculations', () => {
  it('computes exact SMA and EMA values with NaN warmup', () => {
    const values = [10, 20, 30, 40, 50];
    const sma3 = calculateSMA(values, 3);
    expect(Number.isNaN(sma3[0])).toBe(true);
    expect(Number.isNaN(sma3[1])).toBe(true);
    expect(sma3[2]).toBeCloseTo(20, 6);
    expect(sma3[3]).toBeCloseTo(30, 6);
    expect(sma3[4]).toBeCloseTo(40, 6);

    const ema3 = calculateEMA(values, 3);
    // k = 2 / (3 + 1) = 0.5; ema[2] = 20; ema[3] = 20 + 0.5*(40-20) = 30; ema[4] = 30 + 0.5*(50-30) = 40
    expect(ema3[2]).toBeCloseTo(20, 6);
    expect(ema3[3]).toBeCloseTo(30, 6);
    expect(ema3[4]).toBeCloseTo(40, 6);
  });

  it('computes RSI bounded within [0, 100], MACD, Bollinger Bands, ATR, Momentum, and Volume MA', () => {
    const upSeries = Array.from({ length: 40 }, (_, i) => 100 + i * 2);
    const rsi = calculateRSI(upSeries, 14);
    expect(rsi[14]).toBeCloseTo(100, 4);

    const bars = makeBars(upSeries);
    const bb = calculateBollingerBands(upSeries, 10, 2);
    expect(bb.upper[15]).toBeGreaterThan(bb.middle[15]);
    expect(bb.lower[15]).toBeLessThan(bb.middle[15]);

    const macd = calculateMACD(upSeries, 5, 10, 4);
    expect(macd.macdLine[15]).toBeGreaterThan(0);

    const atr = calculateATR(bars, 14);
    expect(atr[20]).toBeGreaterThan(0);

    const mom = calculateMomentum(upSeries, 5);
    expect(mom[5]).toBeCloseTo(((110 - 100) / 100) * 100, 5);

    const vma = calculateVolumeMA(bars, 5);
    expect(vma[4]).toBeCloseTo(1020, 5);
  });
});

describe('2. Return, Drawdown, Sharpe & Sortino Calculations', () => {
  it('computes simple returns and CAGR accurately', () => {
    const rets = calculateSimpleReturns([100, 110, 99]);
    expect(rets[0]).toBeCloseTo(0.1, 6);
    expect(rets[1]).toBeCloseTo(-0.1, 6);

    // 100 -> 121 over 2 trading years (504 trading days) => 10% CAGR
    const cagr = calculateCAGR(100, 121, 504, 252);
    expect(cagr).toBeCloseTo(10.0, 4);
  });

  it('computes maximum drawdown magnitude and duration correctly', () => {
    const eq = [100, 120, 108, 96, 102, 114, 125];
    const dd = calculateDrawdowns(eq);
    // Peak 120 -> Trough 96 => -20% drawdown; underwater for indices 2,3,4,5 (4 bars)
    expect(dd.maxDrawdownPct).toBeCloseTo(20.0, 5);
    expect(dd.maxDrawdownDurationBars).toBe(4);
    expect(dd.currentDrawdownPct).toBeCloseTo(0, 5);
  });

  it('computes positive Sharpe and Sortino ratios for positively drifting returns', () => {
    const rets = [0.012, -0.004, 0.015, 0.008, -0.002, 0.011, 0.009, -0.005, 0.014, 0.007];
    const sharpe = calculateSharpeRatio(rets, 0, 252);
    const sortino = calculateSortinoRatio(rets, 0, 252);
    expect(sharpe).toBeGreaterThan(0);
    // Because downside deviations are smaller than total volatility here, Sortino > Sharpe
    expect(sortino).toBeGreaterThan(sharpe);
  });
});

describe('3. Backtest Execution Assumptions & Transaction Costs', () => {
  it('enforces zero look-ahead bias: signal on bar t executes on bar t+1 open', () => {
    // Construct bars where close crosses above 100 at index 2 (close = 105),
    // and bar index 3 has distinct open = 107.0 so we can verify exact fill price.
    const closes = [95, 98, 105, 112, 115, 90, 88];
    const opens = [95, 97, 99, 107, 113, 114, 89];
    const bars = makeBars(closes, opens);
    const dataset: Dataset = {
      id: 'test-ds',
      name: 'Test DS',
      symbol: 'TEST',
      assetClass: 'Custom',
      description: 'Unit test dataset',
      source: 'imported',
      frequency: 'Daily',
      createdAt: '2026-01-01T00:00:00Z',
      startDate: bars[0].date,
      endDate: bars[bars.length - 1].date,
      barCount: bars.length,
      bars,
      quality: {
        totalRawRows: bars.length,
        validRows: bars.length,
        droppedRows: 0,
        duplicateTimestampsRemoved: 0,
        missingValuesDetected: 0,
        ohclViolationsRepaired: 0,
        dateGapsDetected: 0,
        completenessPct: 100,
        anomalies: [],
      },
    };

    const strategy: StrategyConfig = {
      id: 'test-strat',
      name: 'Close > 100',
      description: 'Test',
      direction: 'long_only',
      entryGroupCombinator: 'AND',
      entryGroups: [
        {
          id: 'g1',
          logic: 'AND',
          rules: [
            {
              id: 'r1',
              left: { type: 'PRICE', priceField: 'close' },
              operator: '>',
              right: { type: 'CONSTANT', value: 100 },
            },
          ],
        },
      ],
      exitGroupCombinator: 'OR',
      exitGroups: [
        {
          id: 'g2',
          logic: 'AND',
          rules: [
            {
              id: 'r2',
              left: { type: 'PRICE', priceField: 'close' },
              operator: '<',
              right: { type: 'CONSTANT', value: 95 },
            },
          ],
        },
      ],
      stopLossPct: null,
      takeProfitPct: null,
      positionSizing: 'percent_equity',
      positionSizeValue: 100,
      initialCapital: 100_000,
      feeBps: 0,
      slippageBps: 0,
      executionModel: 'next_open',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const resZeroCost = runBacktest(dataset, strategy);
    expect(resZeroCost.trades.length).toBe(1);
    // Signal observed at bar 2 close (105), filled at bar 3 open (107)
    expect(resZeroCost.trades[0].signalDate).toBe(bars[2].date);
    expect(resZeroCost.trades[0].entryDate).toBe(bars[3].date);
    expect(resZeroCost.trades[0].entryPrice).toBeCloseTo(107, 4);
    // Exit signal observed at bar 5 close (90 < 95), filled at bar 6 open (89)
    expect(resZeroCost.trades[0].exitDate).toBe(bars[6].date);
    expect(resZeroCost.trades[0].exitPrice).toBeCloseTo(89, 4);

    // Now verify transaction fees + slippage strictly reduce final equity
    const resWithCosts = runBacktest(dataset, {
      ...strategy,
      feeBps: 20,
      slippageBps: 15,
    });
    expect(resWithCosts.metrics.totalFeesPaid).toBeGreaterThan(0);
    expect(resWithCosts.metrics.totalSlippagePaid).toBeGreaterThan(0);
    expect(resWithCosts.metrics.finalEquity).toBeLessThan(resZeroCost.metrics.finalEquity);
  });
});

describe('4. Portfolio Optimization & Weights', () => {
  it('enforces weight constraints, sums to 1, and achieves lower or equal volatility for min variance vs equal weight', () => {
    const datasets = createSampleDatasets().slice(0, 4);
    const series = datasets.map((d) => ({
      id: d.id,
      name: d.symbol,
      type: 'asset' as const,
      points: d.bars.slice(1).map((b, i) => ({
        date: b.date,
        ret: (b.close - d.bars[i].close) / d.bars[i].close,
      })),
    }));

    const eqRes = runPortfolioOptimization({ series, method: 'equal_weight' });
    const mvRes = runPortfolioOptimization({
      series,
      method: 'min_variance',
      minWeight: 0.05,
      maxWeight: 0.6,
    });

    expect(mvRes.success).toBe(true);
    const weightSum = mvRes.allocations.reduce((s, a) => s + a.weight, 0);
    expect(weightSum).toBeCloseTo(1.0, 4);
    for (const a of mvRes.allocations) {
      expect(a.weight).toBeGreaterThanOrEqual(0.0499);
      expect(a.weight).toBeLessThanOrEqual(0.6001);
    }
    expect(mvRes.portfolioVolatilityPct).toBeLessThanOrEqual(eqRes.portfolioVolatilityPct + 0.01);

    // Infeasible constraints must clearly fail
    const infeasible = runPortfolioOptimization({
      series,
      method: 'min_variance',
      minWeight: 0.3,
      maxWeight: 0.6,
    });
    expect(infeasible.success).toBe(false);
    expect(infeasible.errorMessage).toBeTruthy();
  });
});

describe('5. Monte Carlo Bootstrap Resampling & CSV Validation', () => {
  it('produces reproducible ordered percentiles and valid drawdown probabilities', () => {
    const sample = createSampleDatasets()[0];
    const rets = calculateSimpleReturns(sample.bars.map((b) => b.close));

    const mcA = runMonteCarloSimulation(rets, sample.name, {
      simulations: 200,
      horizonDays: 126,
      method: 'block_bootstrap',
      blockSize: 5,
      initialCapital: 100_000,
      drawdownThresholds: [10, 20],
      seed: 12345,
    });
    const mcB = runMonteCarloSimulation(rets, sample.name, {
      simulations: 200,
      horizonDays: 126,
      method: 'block_bootstrap',
      blockSize: 5,
      initialCapital: 100_000,
      drawdownThresholds: [10, 20],
      seed: 12345,
    });

    expect(mcA.fanSeries.length).toBe(127);
    expect(mcA.finalEquityStats.median).toBe(mcB.finalEquityStats.median);
    expect(mcA.finalEquityStats.p5).toBeLessThanOrEqual(mcA.finalEquityStats.p25);
    expect(mcA.finalEquityStats.p25).toBeLessThanOrEqual(mcA.finalEquityStats.median);
    expect(mcA.finalEquityStats.median).toBeLessThanOrEqual(mcA.finalEquityStats.p75);
    expect(mcA.finalEquityStats.p75).toBeLessThanOrEqual(mcA.finalEquityStats.p95);
    expect(mcA.drawdownStats.thresholdBreachProbabilities[0].probabilityPct).toBeGreaterThanOrEqual(
      mcA.drawdownStats.thresholdBreachProbabilities[1].probabilityPct
    );
  });

  it('deduplicates timestamps, sorts chronologically, and repairs OHLC violations on CSV import', () => {
    const csv = [
      'Date,Open,High,Low,Close,Volume',
      '2025-01-03,102,105,101,104,5000',
      '2025-01-02,100,99,103,101,4000', // out of order + OHLC violation
      '2025-01-03,102,106,101,105,5200', // duplicate timestamp
      'bad-date,100,101,99,100,1000', // malformed row
    ].join('\n');

    const parsed = parseOHLCVCsv(csv);
    expect(parsed.bars.length).toBe(2);
    expect(parsed.bars[0].date).toBe('2025-01-02');
    expect(parsed.bars[0].high).toBeGreaterThanOrEqual(parsed.bars[0].close);
    expect(parsed.bars[0].low).toBeLessThanOrEqual(parsed.bars[0].open);
    expect(parsed.bars[1].date).toBe('2025-01-03');
    expect(parsed.bars[1].close).toBe(105);
    expect(parsed.quality.duplicateTimestampsRemoved).toBe(1);
    expect(parsed.quality.droppedRows).toBe(1);
    expect(parsed.quality.ohclViolationsRepaired).toBe(1);
  });

  it('runs all 6 default strategy templates cleanly on sample data', () => {
    const sample = createSampleDatasets()[0];
    const templates = createDefaultStrategyTemplates();
    expect(templates.length).toBe(6);
    for (const strat of templates) {
      const res = runBacktest(sample, strat);
      expect(res.equityCurve.length).toBe(sample.bars.length);
      expect(Number.isFinite(res.metrics.sharpeRatio)).toBe(true);
      expect(Number.isFinite(res.metrics.maxDrawdownPct)).toBe(true);
    }
  });
});
