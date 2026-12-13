import { calculateATR, calculateMomentum, calculateRSI, calculateSMA, calculateVolumeMA } from './indicators';
import {
  calculateDrawdowns,
  calculatePearsonCorrelation,
  calculateSharpeRatio,
  calculateSimpleReturns,
  mean,
  sampleStdDev,
} from './metrics';
import {
  Dataset,
  FactorAssetScore,
  FactorResearchResult,
  ProxyFactorId,
} from './types';

export const PROXY_FACTOR_META: Record<
  ProxyFactorId,
  { label: string; shortLabel: string; description: string }
> = {
  momentum: {
    label: 'Momentum (63D ROC)',
    shortLabel: 'Momentum',
    description: 'Price-based 63-day rate of change proxy (medium-term trend persistence).',
  },
  low_volatility: {
    label: 'Low Volatility (Inv 21D Vol)',
    shortLabel: 'Low Vol',
    description: 'Inverse 21-day realized volatility proxy favoring defensive stability.',
  },
  trend_strength: {
    label: 'Trend Strength (SMA50 / ATR)',
    shortLabel: 'Trend',
    description: 'ATR-normalized price distance above 50-day SMA measuring directional conviction.',
  },
  volume_strength: {
    label: 'Volume Strength (Vol / VolMA20)',
    shortLabel: 'Volume',
    description: 'Relative participation proxy comparing recent volume to its 20-day moving average.',
  },
  mean_reversion: {
    label: 'Mean Reversion (Inv RSI-14)',
    shortLabel: 'Mean Rev',
    description: 'Short-term contrarian proxy scoring oversold assets higher (50 - RSI(14)).',
  },
};

const FACTOR_ORDER: ProxyFactorId[] = [
  'momentum',
  'low_volatility',
  'trend_strength',
  'volume_strength',
  'mean_reversion',
];

function zScoreArray(values: number[]): number[] {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length < 2) return values.map(() => 0);
  const m = mean(valid);
  const sd = sampleStdDev(valid);
  if (sd < 1e-9) return values.map(() => 0);
  return values.map((v) => (Number.isFinite(v) ? (v - m) / sd : 0));
}

/**
 * Custom Proxy Factor Research Engine.
 * Clearly distinct from academic fundamental factor models (Fama-French HML/SMB/RMW/CMA),
 * as all signals are derived strictly from OHLCV price and volume series.
 */
export function runFactorResearch(
  datasets: Dataset[],
  riskFreeRatePct = 4.0
): FactorResearchResult {
  const warnings: string[] = [];
  if (datasets.length < 2) {
    throw new Error(
      'At least 2 datasets are required for cross-sectional factor ranking and factor portfolio simulation.'
    );
  }

  // Align strictly on common dates
  const barMaps = datasets.map((d) => new Map(d.bars.map((b) => [b.date, b])));
  const commonDates = datasets[0].bars
    .map((b) => b.date)
    .filter((dt) => barMaps.every((m) => m.has(dt)))
    .sort();

  if (commonDates.length < 80) {
    throw new Error(
      `At least 80 overlapping trading days are required for factor calculations (found ${commonDates.length}).`
    );
  }

  if (datasets.length < 5) {
    warnings.push(
      `Cross-sectional universe has ${datasets.length} assets. Factor z-scores and top-ranked portfolios have high idiosyncratic noise in small universes.`
    );
  }

  // Precompute raw daily factor series & daily returns per dataset over aligned dates
  const alignedCount = commonDates.length;
  const rawFactors: Record<ProxyFactorId, number[][]> = {
    momentum: [],
    low_volatility: [],
    trend_strength: [],
    volume_strength: [],
    mean_reversion: [],
  };
  const assetDailyReturns: number[][] = [];

  for (let dIdx = 0; dIdx < datasets.length; dIdx++) {
    const bars = commonDates.map((dt) => barMaps[dIdx].get(dt)!);
    const closes = bars.map((b) => b.close);
    const rets = [0, ...calculateSimpleReturns(closes)];
    assetDailyReturns.push(rets);

    const mom63 = calculateMomentum(closes, 63);
    const sma50 = calculateSMA(closes, 50);
    const atr14 = calculateATR(bars, 14);
    const volMa20 = calculateVolumeMA(bars, 20);
    const rsi14 = calculateRSI(closes, 14);

    // 21-day inverse volatility
    const invVol = new Array<number>(alignedCount).fill(NaN);
    for (let i = 21; i < alignedCount; i++) {
      const sd = sampleStdDev(rets.slice(i - 20, i + 1)) * Math.sqrt(252);
      invVol[i] = sd > 1e-6 ? -sd : 0; // higher score = lower volatility
    }

    const trend = closes.map((c, i) => {
      if (Number.isNaN(sma50[i]) || Number.isNaN(atr14[i]) || atr14[i] <= 0) return NaN;
      return (c - sma50[i]) / atr14[i];
    });

    const volStrength = bars.map((b, i) => {
      if (Number.isNaN(volMa20[i]) || volMa20[i] <= 0) return NaN;
      return b.volume / volMa20[i];
    });

    const meanRev = rsi14.map((r) => (Number.isNaN(r) ? NaN : 50 - r));

    rawFactors.momentum.push(mom63);
    rawFactors.low_volatility.push(invVol);
    rawFactors.trend_strength.push(trend);
    rawFactors.volume_strength.push(volStrength);
    rawFactors.mean_reversion.push(meanRev);
  }

  // Latest cross-sectional z-scores (at final bar)
  const lastIdx = alignedCount - 1;
  const latestZByFactor: Record<ProxyFactorId, number[]> = {
    momentum: zScoreArray(rawFactors.momentum.map((s) => s[lastIdx])),
    low_volatility: zScoreArray(rawFactors.low_volatility.map((s) => s[lastIdx])),
    trend_strength: zScoreArray(rawFactors.trend_strength.map((s) => s[lastIdx])),
    volume_strength: zScoreArray(rawFactors.volume_strength.map((s) => s[lastIdx])),
    mean_reversion: zScoreArray(rawFactors.mean_reversion.map((s) => s[lastIdx])),
  };

  const assetScoresUnsorted: FactorAssetScore[] = datasets.map((ds, i) => {
    const scores: Record<ProxyFactorId, number> = {
      momentum: Number(latestZByFactor.momentum[i].toFixed(2)),
      low_volatility: Number(latestZByFactor.low_volatility[i].toFixed(2)),
      trend_strength: Number(latestZByFactor.trend_strength[i].toFixed(2)),
      volume_strength: Number(latestZByFactor.volume_strength[i].toFixed(2)),
      mean_reversion: Number(latestZByFactor.mean_reversion[i].toFixed(2)),
    };
    const composite = mean(Object.values(scores));
    return {
      datasetId: ds.id,
      symbol: ds.symbol,
      name: ds.name,
      scores,
      compositeScore: Number(composite.toFixed(2)),
      rank: 0,
    };
  });

  const assetScores = [...assetScoresUnsorted]
    .sort((a, b) => b.compositeScore - a.compositeScore)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  // Historical causal factor portfolio simulation:
  // Rebalance every 21 trading days using signals strictly observed at day t-1 (no look-ahead).
  // Long top half of assets ranked by factor score (equal-weighted).
  const startDay = 65;
  const topK = Math.max(1, Math.ceil(datasets.length / 2));
  const factorDailyReturns: Record<ProxyFactorId, number[]> = {
    momentum: [],
    low_volatility: [],
    trend_strength: [],
    volume_strength: [],
    mean_reversion: [],
  };
  const factorEquity: Record<ProxyFactorId, number> = {
    momentum: 100,
    low_volatility: 100,
    trend_strength: 100,
    volume_strength: 100,
    mean_reversion: 100,
  };
  const activeHoldings: Record<ProxyFactorId, number[]> = {
    momentum: [0],
    low_volatility: [0],
    trend_strength: [0],
    volume_strength: [0],
    mean_reversion: [0],
  };

  const rollingFactorCurves: FactorResearchResult['rollingFactorCurves'] = [];

  for (let t = startDay; t < alignedCount; t++) {
    // Rebalance every 21 trading days based on prior close t-1
    if ((t - startDay) % 21 === 0) {
      for (const fId of FACTOR_ORDER) {
        const ranked = datasets
          .map((_, idx) => ({ idx, val: rawFactors[fId][idx][t - 1] }))
          .filter((x) => Number.isFinite(x.val))
          .sort((a, b) => b.val - a.val);
        activeHoldings[fId] =
          ranked.length > 0 ? ranked.slice(0, topK).map((x) => x.idx) : [0];
      }
    }

    for (const fId of FACTOR_ORDER) {
      const holds = activeHoldings[fId];
      const dayRet = mean(holds.map((idx) => assetDailyReturns[idx][t]));
      factorDailyReturns[fId].push(dayRet);
      factorEquity[fId] *= 1 + dayRet;
    }

    rollingFactorCurves.push({
      date: commonDates[t],
      momentum: Number(factorEquity.momentum.toFixed(2)),
      low_volatility: Number(factorEquity.low_volatility.toFixed(2)),
      trend_strength: Number(factorEquity.trend_strength.toFixed(2)),
      volume_strength: Number(factorEquity.volume_strength.toFixed(2)),
      mean_reversion: Number(factorEquity.mean_reversion.toFixed(2)),
    });
  }

  const factorPerformance = FACTOR_ORDER.map((fId) => {
    const rets = factorDailyReturns[fId];
    const eqSeries = rollingFactorCurves.map((c) => c[fId]);
    const dd = calculateDrawdowns(eqSeries);
    const annRet = mean(rets) * 252 * 100;
    const annVol = sampleStdDev(rets) * Math.sqrt(252) * 100;
    const sharpe = calculateSharpeRatio(rets, riskFreeRatePct, 252);
    return {
      factorId: fId,
      label: PROXY_FACTOR_META[fId].label,
      description: PROXY_FACTOR_META[fId].description,
      annualizedReturnPct: Number(annRet.toFixed(2)),
      annualizedVolPct: Number(annVol.toFixed(2)),
      sharpeRatio: Number(sharpe.toFixed(2)),
      maxDrawdownPct: Number(dd.maxDrawdownPct.toFixed(2)),
    };
  });

  // Factor-to-factor correlation matrix from daily factor portfolio returns
  const corrMatrix: number[][] = FACTOR_ORDER.map((fA) =>
    FACTOR_ORDER.map((fB) =>
      fA === fB
        ? 1
        : Number(
            calculatePearsonCorrelation(
              factorDailyReturns[fA],
              factorDailyReturns[fB]
            ).toFixed(3)
          )
    )
  );

  return {
    asOfDate: commonDates[lastIdx],
    overlappingDays: alignedCount,
    assetScores,
    factorPerformance,
    rollingFactorCurves,
    factorCorrelationMatrix: {
      factors: FACTOR_ORDER,
      matrix: corrMatrix,
    },
    warnings,
  };
}
