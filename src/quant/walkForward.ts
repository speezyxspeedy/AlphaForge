import { runBacktest } from './backtestEngine';
import { calculateDrawdowns, calculateSharpeRatio, mean } from './metrics';
import {
  Dataset,
  StrategyConfig,
  WalkForwardConfig,
  WalkForwardFold,
  WalkForwardResult,
} from './types';

function applyWalkForwardParam(
  base: StrategyConfig,
  param: WalkForwardConfig['optimizeParam'],
  value: number
): StrategyConfig {
  const clone: StrategyConfig = JSON.parse(JSON.stringify(base));
  if (param === 'stop_loss') {
    clone.stopLossPct = value > 0 ? value : null;
  } else if (param === 'position_size') {
    clone.positionSizeValue = value;
  } else if (param === 'primary_period') {
    // Adjust the first periodic indicator in entry/exit rules proportionally
    const firstEntryRule = clone.entryGroups[0]?.rules[0];
    if (firstEntryRule) {
      if (firstEntryRule.left.period !== undefined) {
        const ratio =
          firstEntryRule.right.period && firstEntryRule.left.period
            ? firstEntryRule.right.period / firstEntryRule.left.period
            : null;
        firstEntryRule.left.period = Math.max(3, Math.round(value));
        if (ratio && firstEntryRule.right.period !== undefined) {
          firstEntryRule.right.period = Math.max(
            firstEntryRule.left.period + 2,
            Math.round(value * ratio)
          );
        }
      } else if (firstEntryRule.right.period !== undefined) {
        firstEntryRule.right.period = Math.max(3, Math.round(value));
      }
    }
    const firstExitRule = clone.exitGroups[0]?.rules[0];
    if (firstExitRule && firstExitRule.left.period !== undefined && firstEntryRule?.left.period) {
      firstExitRule.left.period = firstEntryRule.left.period;
      if (firstExitRule.right.period !== undefined && firstEntryRule?.right.period) {
        firstExitRule.right.period = firstEntryRule.right.period;
      }
    }
  }
  return clone;
}

/**
 * Walk-Forward Validation Engine.
 * For each fold:
 * 1. Evaluates `paramGrid` strictly on the Training window bars.
 * 2. Selects the parameter value maximizing in-sample Sharpe ratio.
 * 3. Runs that frozen parameter configuration on the unseen Out-of-Sample Testing window
 *    (with a causal warmup buffer sliced prior to testStart, while measuring returns strictly over test bars).
 */
export function runWalkForwardAnalysis(
  dataset: Dataset,
  baseStrategy: StrategyConfig,
  config: WalkForwardConfig,
  riskFreeRatePct = 4.0
): WalkForwardResult {
  const bars = dataset.bars;
  const warnings: string[] = [];

  if (bars.length < config.trainBars + config.testBars) {
    throw new Error(
      `Dataset has ${bars.length} bars, which is shorter than Training (${config.trainBars}) + Testing (${config.testBars}) bars.`
    );
  }

  const grid = config.paramGrid.length > 0 ? config.paramGrid : [5, 8, 12];
  const folds: WalkForwardFold[] = [];
  const stitchedOosEquity: WalkForwardResult['stitchedOosEquity'] = [];
  const allOosReturns: number[] = [];

  let runningEquity = baseStrategy.initialCapital;
  let cursor = config.trainBars;
  let foldIndex = 1;

  while (cursor + config.testBars <= bars.length) {
    const trainStartIdx = config.mode === 'expanding' ? 0 : Math.max(0, cursor - config.trainBars);
    const trainEndIdx = cursor; // exclusive
    const testStartIdx = cursor;
    const testEndIdx = Math.min(bars.length, cursor + config.testBars);

    const trainSlice: Dataset = {
      ...dataset,
      bars: bars.slice(trainStartIdx, trainEndIdx),
      barCount: trainEndIdx - trainStartIdx,
      startDate: bars[trainStartIdx].date,
      endDate: bars[trainEndIdx - 1].date,
    };

    // 1. Optimize strictly in-sample
    let bestParam = grid[0];
    let bestIsSharpe = -Infinity;
    let bestIsReturn = 0;

    for (const candidate of grid) {
      const candStrategy = applyWalkForwardParam(baseStrategy, config.optimizeParam, candidate);
      try {
        const res = runBacktest(trainSlice, candStrategy, { riskFreeRatePct });
        // Prefer configurations that actually traded; break ties with return
        const score = res.metrics.totalTrades > 0 ? res.metrics.sharpeRatio : -10;
        if (score > bestIsSharpe || (score === bestIsSharpe && res.metrics.totalReturnPct > bestIsReturn)) {
          bestIsSharpe = res.metrics.sharpeRatio;
          bestIsReturn = res.metrics.totalReturnPct;
          bestParam = candidate;
        }
      } catch {
        // skip invalid parameter candidate
      }
    }

    // 2. Evaluate chosen parameter out-of-sample
    // Include up to 60 bars of strictly historical prior data solely for indicator warmup,
    // then slice performance strictly over [testStartIdx, testEndIdx).
    const warmupLookback = Math.min(testStartIdx, 60);
    const oosWarmupSlice: Dataset = {
      ...dataset,
      bars: bars.slice(testStartIdx - warmupLookback, testEndIdx),
      barCount: testEndIdx - (testStartIdx - warmupLookback),
      startDate: bars[testStartIdx - warmupLookback].date,
      endDate: bars[testEndIdx - 1].date,
    };

    const frozenStrategy = applyWalkForwardParam(baseStrategy, config.optimizeParam, bestParam);
    const fullOosRes = runBacktest(oosWarmupSlice, frozenStrategy, { riskFreeRatePct });

    // Extract only the out-of-sample portion of equity curve
    const oosPoints = fullOosRes.equityCurve.slice(warmupLookback);
    const oosStartEq = oosPoints[0]?.equity ?? baseStrategy.initialCapital;
    const oosEndEq = oosPoints[oosPoints.length - 1]?.equity ?? oosStartEq;
    const oosReturnPct = oosStartEq > 0 ? ((oosEndEq - oosStartEq) / oosStartEq) * 100 : 0;

    const foldDailyReturns: number[] = [];
    for (let k = 1; k < oosPoints.length; k++) {
      const prev = oosPoints[k - 1].equity;
      const cur = oosPoints[k].equity;
      const r = prev > 0 ? (cur - prev) / prev : 0;
      foldDailyReturns.push(r);
      allOosReturns.push(r);
      runningEquity *= 1 + r;
      stitchedOosEquity.push({
        date: oosPoints[k].date,
        equity: Number(runningEquity.toFixed(2)),
        drawdownPct: 0,
        foldIndex,
      });
    }

    const foldSharpe = calculateSharpeRatio(foldDailyReturns, riskFreeRatePct);
    const foldDD = calculateDrawdowns(oosPoints.map((p) => p.equity));
    const oosStartDate = bars[testStartIdx].date;
    const oosTradesCount = fullOosRes.trades.filter((t) => t.entryDate >= oosStartDate).length;

    folds.push({
      foldIndex,
      trainStart: bars[trainStartIdx].date,
      trainEnd: bars[trainEndIdx - 1].date,
      testStart: bars[testStartIdx].date,
      testEnd: bars[testEndIdx - 1].date,
      trainBars: trainEndIdx - trainStartIdx,
      testBars: testEndIdx - testStartIdx,
      selectedParamValue: bestParam,
      inSampleReturnPct: Number(bestIsReturn.toFixed(2)),
      inSampleSharpe: Number((Number.isFinite(bestIsSharpe) ? bestIsSharpe : 0).toFixed(2)),
      outOfSampleReturnPct: Number(oosReturnPct.toFixed(2)),
      outOfSampleSharpe: Number(foldSharpe.toFixed(2)),
      outOfSampleMaxDDPct: Number(foldDD.maxDrawdownPct.toFixed(2)),
      outOfSampleTrades: oosTradesCount,
    });

    cursor += Math.max(10, config.stepBars);
    foldIndex++;
  }

  // Compute stitched drawdown series
  const stitchedDD = calculateDrawdowns(stitchedOosEquity.map((p) => p.equity));
  for (let i = 0; i < stitchedOosEquity.length; i++) {
    stitchedOosEquity[i].drawdownPct = Number(stitchedDD.drawdownPcts[i].toFixed(3));
  }

  const avgInSampleSharpe = mean(folds.map((f) => f.inSampleSharpe));
  const avgOutOfSampleSharpe = mean(folds.map((f) => f.outOfSampleSharpe));
  const efficiencyRatio =
    Math.abs(avgInSampleSharpe) > 0.05 ? avgOutOfSampleSharpe / avgInSampleSharpe : 0;

  const aggregateOosReturnPct =
    ((runningEquity - baseStrategy.initialCapital) / baseStrategy.initialCapital) * 100;
  const aggregateOosSharpe = calculateSharpeRatio(allOosReturns, riskFreeRatePct);

  if (folds.length < 3) {
    warnings.push(
      `Only ${folds.length} walk-forward fold(s) fit in this dataset. Shorter windows or more historical data improve stability assessment.`
    );
  }
  if (avgInSampleSharpe > 0.5 && efficiencyRatio < 0.5) {
    warnings.push(
      'Out-of-sample Sharpe degraded by more than 50% relative to in-sample performance — strong indication of parameter overfitting or regime shift.'
    );
  }

  return {
    config,
    folds,
    stitchedOosEquity,
    aggregateOosReturnPct: Number(aggregateOosReturnPct.toFixed(2)),
    aggregateOosSharpe: Number(aggregateOosSharpe.toFixed(2)),
    aggregateOosMaxDDPct: Number(stitchedDD.maxDrawdownPct.toFixed(2)),
    avgInSampleSharpe: Number(avgInSampleSharpe.toFixed(2)),
    avgOutOfSampleSharpe: Number(avgOutOfSampleSharpe.toFixed(2)),
    efficiencyRatio: Number(efficiencyRatio.toFixed(2)),
    warnings,
  };
}
