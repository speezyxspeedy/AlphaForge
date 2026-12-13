import { buildHistogram, mean, percentile } from './metrics';
import { createSeededRng } from './sampleData';
import { MonteCarloConfig, MonteCarloResult } from './types';

/**
 * Bootstrap Resampling Monte Carlo Simulation Engine.
 * Supports IID bootstrap and stationary/fixed block bootstrap (which preserves
 * short-term volatility clustering and serial dependence in return series).
 * Outputs are simulated scenarios conditioned on historical return distribution,
 * NOT forecasts or predictions of future returns.
 */
export function runMonteCarloSimulation(
  historicalReturns: number[],
  sourceName: string,
  config: MonteCarloConfig
): MonteCarloResult {
  const warnings: string[] = [];
  if (historicalReturns.length < 15) {
    throw new Error(
      `At least 15 historical return observations are required for bootstrap resampling (received ${historicalReturns.length}).`
    );
  }
  if (historicalReturns.length < 60) {
    warnings.push(
      `Resampling from only ${historicalReturns.length} historical returns limits tail diversity in simulated paths.`
    );
  }

  const sims = Math.max(50, Math.min(3000, Math.round(config.simulations)));
  const horizon = Math.max(10, Math.min(1260, Math.round(config.horizonDays)));
  const blockSize = Math.max(2, Math.min(30, Math.round(config.blockSize || 5)));
  const rng = createSeededRng(config.seed || 42);
  const nHist = historicalReturns.length;

  // Store step equities column-wise: stepMatrix[day][sim]
  // Downsample fan output days if horizon > 260 only when rendering, keep exact steps here
  const stepValues: number[][] = Array.from({ length: horizon + 1 }, () =>
    new Array<number>(sims)
  );
  const finalEquities = new Array<number>(sims);
  const maxDrawdowns = new Array<number>(sims); // positive % magnitude
  const samplePathCount = Math.min(18, sims);
  const samplePaths: number[][] = Array.from({ length: samplePathCount }, () =>
    new Array<number>(horizon + 1)
  );

  for (let s = 0; s < sims; s++) {
    let eq = config.initialCapital;
    let peak = eq;
    let maxDD = 0;

    stepValues[0][s] = eq;
    if (s < samplePathCount) samplePaths[s][0] = eq;

    let day = 1;
    while (day <= horizon) {
      if (config.method === 'block_bootstrap') {
        const startIdx = Math.floor(rng() * nHist);
        for (let b = 0; b < blockSize && day <= horizon; b++) {
          const r = historicalReturns[(startIdx + b) % nHist];
          eq = Math.max(1, eq * (1 + r));
          if (eq > peak) peak = eq;
          const dd = ((peak - eq) / peak) * 100;
          if (dd > maxDD) maxDD = dd;
          stepValues[day][s] = eq;
          if (s < samplePathCount) samplePaths[s][day] = Number(eq.toFixed(2));
          day++;
        }
      } else {
        const idx = Math.floor(rng() * nHist);
        const r = historicalReturns[idx];
        eq = Math.max(1, eq * (1 + r));
        if (eq > peak) peak = eq;
        const dd = ((peak - eq) / peak) * 100;
        if (dd > maxDD) maxDD = dd;
        stepValues[day][s] = eq;
        if (s < samplePathCount) samplePaths[s][day] = Number(eq.toFixed(2));
        day++;
      }
    }

    finalEquities[s] = eq;
    maxDrawdowns[s] = maxDD;
  }

  // Compute percentile fan at each day
  const fanSeries: MonteCarloResult['fanSeries'] = [];
  for (let d = 0; d <= horizon; d++) {
    const col = [...stepValues[d]].sort((a, b) => a - b);
    fanSeries.push({
      day: d,
      p5: Number(percentile(col, 0.05).toFixed(2)),
      p25: Number(percentile(col, 0.25).toFixed(2)),
      p50: Number(percentile(col, 0.5).toFixed(2)),
      p75: Number(percentile(col, 0.75).toFixed(2)),
      p95: Number(percentile(col, 0.95).toFixed(2)),
    });
  }

  const sortedFinals = [...finalEquities].sort((a, b) => a - b);
  const sortedDDs = [...maxDrawdowns].sort((a, b) => a - b);
  const probProfitPct =
    (finalEquities.filter((v) => v > config.initialCapital).length / sims) * 100;

  const thresholdBreachProbabilities = config.drawdownThresholds.map((thresholdPct) => {
    const count = maxDrawdowns.filter((dd) => dd >= thresholdPct).length;
    return {
      thresholdPct,
      probabilityPct: Number(((count / sims) * 100).toFixed(1)),
    };
  });

  const finalEquityHistogram = buildHistogram(
    finalEquities,
    18,
    (v) => `$${(v / 1000).toFixed(0)}k`
  );
  const maxDrawdownHistogram = buildHistogram(
    maxDrawdowns,
    16,
    (v) => `-${v.toFixed(1)}%`
  );

  return {
    config: { ...config, simulations: sims, horizonDays: horizon, blockSize },
    sourceName,
    historicalReturnCount: nHist,
    fanSeries,
    samplePaths,
    finalEquityStats: {
      worst: Number(sortedFinals[0].toFixed(2)),
      p5: Number(percentile(sortedFinals, 0.05).toFixed(2)),
      p25: Number(percentile(sortedFinals, 0.25).toFixed(2)),
      median: Number(percentile(sortedFinals, 0.5).toFixed(2)),
      mean: Number(mean(finalEquities).toFixed(2)),
      p75: Number(percentile(sortedFinals, 0.75).toFixed(2)),
      p95: Number(percentile(sortedFinals, 0.95).toFixed(2)),
      best: Number(sortedFinals[sortedFinals.length - 1].toFixed(2)),
      probProfitPct: Number(probProfitPct.toFixed(1)),
    },
    drawdownStats: {
      medianMaxDDPct: Number(percentile(sortedDDs, 0.5).toFixed(2)),
      p95MaxDDPct: Number(percentile(sortedDDs, 0.95).toFixed(2)),
      worstMaxDDPct: Number(sortedDDs[sortedDDs.length - 1].toFixed(2)),
      thresholdBreachProbabilities,
    },
    finalEquityHistogram,
    maxDrawdownHistogram,
    warnings,
  };
}
