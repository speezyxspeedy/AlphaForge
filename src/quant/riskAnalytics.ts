import {
  buildHistogram,
  calculateCAGR,
  calculateCovariance,
  calculateCVaR,
  calculateDrawdowns,
  calculateExcessKurtosis,
  calculateHistoricalVaR,
  calculateParametricVaR,
  calculatePearsonCorrelation,
  calculateSharpeRatio,
  calculateSkewness,
  calculateSortinoRatio,
  mean,
  sampleStdDev,
  sampleVariance,
} from './metrics';
import { RiskAnalyticsResult } from './types';

export interface RiskSeriesInput {
  name: string;
  points: { date: string; equity: number; dailyReturn: number; exposure?: number }[];
  benchmarkName?: string | null;
  benchmarkPoints?: { date: string; dailyReturn: number }[] | null;
  riskFreeRatePct?: number;
  annualizationDays?: number;
}

export function computeRiskAnalytics(input: RiskSeriesInput): RiskAnalyticsResult {
  const annualizationDays = input.annualizationDays ?? 252;
  const riskFreeRatePct = input.riskFreeRatePct ?? 4.0;
  const warnings: string[] = [];

  const pts = input.points;
  if (pts.length < 5) {
    throw new Error('At least 5 observations are required to compute risk analytics.');
  }
  if (pts.length < 63) {
    warnings.push(
      `Only ${pts.length} observations available; 63-day rolling volatility and 99% VaR tail estimates have elevated sampling error.`
    );
  }

  const returns = pts.slice(1).map((p) => p.dailyReturn);
  const equities = pts.map((p) => p.equity);
  const dd = calculateDrawdowns(equities);

  const annualizedVolPct = sampleStdDev(returns) * Math.sqrt(annualizationDays) * 100;

  // Downside deviation below daily risk-free rate
  const rfDaily = riskFreeRatePct / 100 / annualizationDays;
  const downsideSq = returns.reduce((sum, r) => {
    const diff = r - rfDaily;
    return diff < 0 ? sum + diff * diff : sum;
  }, 0);
  const downsideDevPct =
    Math.sqrt(downsideSq / Math.max(1, returns.length)) * Math.sqrt(annualizationDays) * 100;

  const sharpeRatio = calculateSharpeRatio(returns, riskFreeRatePct, annualizationDays);
  const sortinoRatio = calculateSortinoRatio(returns, riskFreeRatePct, annualizationDays);
  const cagr = calculateCAGR(
    equities[0],
    equities[equities.length - 1],
    Math.max(1, equities.length - 1),
    annualizationDays
  );
  const calmarRatio = dd.maxDrawdownPct > 0.01 ? cagr / dd.maxDrawdownPct : 0;

  const historicalVar95Pct = calculateHistoricalVaR(returns, 0.95);
  const historicalVar99Pct = calculateHistoricalVaR(returns, 0.99);
  const parametricVar95Pct = calculateParametricVaR(returns, 0.95);
  const parametricVar99Pct = calculateParametricVaR(returns, 0.99);
  const cvar95Pct = calculateCVaR(returns, 0.95);
  const cvar99Pct = calculateCVaR(returns, 0.99);

  const skewness = calculateSkewness(returns);
  const excessKurtosis = calculateExcessKurtosis(returns);

  if (excessKurtosis > 3) {
    warnings.push(
      `Fat-tailed return distribution detected (excess kurtosis = ${excessKurtosis.toFixed(2)}). Parametric Normal VaR may underestimate tail risk compared to Historical VaR and CVaR.`
    );
  }

  // Rolling 21-day & 63-day annualized volatility
  const rollingVolatility: RiskAnalyticsResult['rollingVolatility'] = [];
  for (let i = 21; i < pts.length; i++) {
    const slice21 = returns.slice(i - 21, i);
    const vol21Pct = sampleStdDev(slice21) * Math.sqrt(annualizationDays) * 100;
    let vol63Pct: number | null = null;
    if (i >= 63) {
      const slice63 = returns.slice(i - 63, i);
      vol63Pct = Number((sampleStdDev(slice63) * Math.sqrt(annualizationDays) * 100).toFixed(2));
    }
    rollingVolatility.push({
      date: pts[i].date,
      vol21Pct: Number(vol21Pct.toFixed(2)),
      vol63Pct,
    });
  }

  const drawdownSeries = pts.map((p, idx) => ({
    date: p.date,
    drawdownPct: Number(dd.drawdownPcts[idx].toFixed(3)),
  }));

  const returnHistogram = buildHistogram(
    returns.map((r) => r * 100),
    20,
    (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`
  ).map((b) => ({
    binLabel: b.binLabel,
    count: b.count,
    midpointPct: Number(b.midpoint.toFixed(3)),
  }));

  // Benchmark relative risk metrics
  let beta: number | null = null;
  let alphaAnnualizedPct: number | null = null;
  let correlationToBenchmark: number | null = null;
  let trackingErrorPct: number | null = null;
  let informationRatio: number | null = null;

  if (input.benchmarkPoints && input.benchmarkPoints.length > 5) {
    const benchMap = new Map(input.benchmarkPoints.map((b) => [b.date, b.dailyReturn]));
    const alignedPort: number[] = [];
    const alignedBench: number[] = [];
    for (let i = 1; i < pts.length; i++) {
      const bRet = benchMap.get(pts[i].date);
      if (bRet !== undefined) {
        alignedPort.push(pts[i].dailyReturn);
        alignedBench.push(bRet);
      }
    }
    if (alignedPort.length >= 20) {
      const varBench = sampleVariance(alignedBench);
      const covPB = calculateCovariance(alignedPort, alignedBench);
      beta = varBench > 1e-12 ? Number((covPB / varBench).toFixed(3)) : null;
      correlationToBenchmark = Number(
        calculatePearsonCorrelation(alignedPort, alignedBench).toFixed(3)
      );

      if (beta !== null) {
        const meanPortAnn = mean(alignedPort) * annualizationDays;
        const meanBenchAnn = mean(alignedBench) * annualizationDays;
        const rfAnn = riskFreeRatePct / 100;
        const jensenAlpha = meanPortAnn - (rfAnn + beta * (meanBenchAnn - rfAnn));
        alphaAnnualizedPct = Number((jensenAlpha * 100).toFixed(2));
      }

      const activeReturns = alignedPort.map((r, idx) => r - alignedBench[idx]);
      const te = sampleStdDev(activeReturns) * Math.sqrt(annualizationDays);
      trackingErrorPct = Number((te * 100).toFixed(2));
      informationRatio =
        te > 1e-8
          ? Number(((mean(activeReturns) * annualizationDays) / te).toFixed(2))
          : 0;
    } else {
      warnings.push(
        `Benchmark overlap (${alignedPort.length} days) is below 20 trading days; Beta and Information Ratio omitted.`
      );
    }
  }

  const avgExposurePct =
    mean(pts.map((p) => (p.exposure !== undefined ? p.exposure : 1))) * 100;

  return {
    sourceName: input.name,
    benchmarkName: input.benchmarkName ?? null,
    observationCount: returns.length,
    annualizedVolatilityPct: Number(annualizedVolPct.toFixed(2)),
    downsideDeviationPct: Number(downsideDevPct.toFixed(2)),
    maxDrawdownPct: Number(dd.maxDrawdownPct.toFixed(2)),
    maxDrawdownDurationBars: dd.maxDrawdownDurationBars,
    currentDrawdownPct: Number(dd.currentDrawdownPct.toFixed(2)),
    sharpeRatio: Number(sharpeRatio.toFixed(2)),
    sortinoRatio: Number(sortinoRatio.toFixed(2)),
    calmarRatio: Number(calmarRatio.toFixed(2)),
    historicalVar95Pct: Number(historicalVar95Pct.toFixed(2)),
    historicalVar99Pct: Number(historicalVar99Pct.toFixed(2)),
    parametricVar95Pct: Number(parametricVar95Pct.toFixed(2)),
    parametricVar99Pct: Number(parametricVar99Pct.toFixed(2)),
    cvar95Pct: Number(cvar95Pct.toFixed(2)),
    cvar99Pct: Number(cvar99Pct.toFixed(2)),
    skewness: Number(skewness.toFixed(2)),
    excessKurtosis: Number(excessKurtosis.toFixed(2)),
    beta,
    alphaAnnualizedPct,
    correlationToBenchmark,
    trackingErrorPct,
    informationRatio,
    avgExposurePct: Number(avgExposurePct.toFixed(1)),
    rollingVolatility,
    drawdownSeries,
    returnHistogram,
    warnings,
  };
}
