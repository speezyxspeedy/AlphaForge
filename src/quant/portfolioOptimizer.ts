import { calculateCovariance, mean } from './metrics';
import { createSeededRng } from './sampleData';
import {
  PortfolioAllocationItem,
  PortfolioOptimizationResult,
  ReturnSeriesInput,
} from './types';

/**
 * Project a vector `v` onto the bounded simplex:
 *   sum(w_i) = 1,  minW <= w_i <= maxW
 * Uses bisection on the Lagrange multiplier lambda such that sum(clamp(v_i - lambda, minW, maxW)) = 1.
 */
export function projectOntoBoundedSimplex(
  v: number[],
  minW: number,
  maxW: number
): number[] {
  const n = v.length;
  if (n === 0) return [];
  let lo = Math.min(...v) - maxW - 1;
  let hi = Math.max(...v) - minW + 1;

  for (let iter = 0; iter < 60; iter++) {
    const mid = (lo + hi) / 2;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += Math.max(minW, Math.min(maxW, v[i] - mid));
    }
    if (sum > 1) lo = mid;
    else hi = mid;
  }

  const lam = (lo + hi) / 2;
  const w = v.map((x) => Math.max(minW, Math.min(maxW, x - lam)));
  const total = w.reduce((s, x) => s + x, 0);
  return total > 0 ? w.map((x) => x / total) : new Array(n).fill(1 / n);
}

function matVec(cov: number[][], w: number[]): number[] {
  const n = w.length;
  const out = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < n; j++) s += cov[i][j] * w[j];
    out[i] = s;
  }
  return out;
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function portfolioStats(
  w: number[],
  muAnnual: number[],
  covAnnual: number[][],
  rfAnnual: number
) {
  const ret = dot(w, muAnnual);
  const sigmaW = matVec(covAnnual, w);
  const variance = Math.max(1e-12, dot(w, sigmaW));
  const vol = Math.sqrt(variance);
  const sharpe = (ret - rfAnnual) / vol;
  return { ret, vol, variance, sharpe, sigmaW };
}

function optimizeMinVariance(
  covAnnual: number[][],
  minW: number,
  maxW: number
): number[] {
  const n = covAnnual.length;
  let w = new Array<number>(n).fill(1 / n);

  // Estimate Lipschitz constant L = 2 * max row sum of |cov|
  let maxRowSum = 0;
  for (let i = 0; i < n; i++) {
    let rs = 0;
    for (let j = 0; j < n; j++) rs += Math.abs(covAnnual[i][j]);
    if (rs > maxRowSum) maxRowSum = rs;
  }
  const step = 1 / Math.max(1e-6, 2 * maxRowSum);

  for (let iter = 0; iter < 500; iter++) {
    const grad = matVec(covAnnual, w).map((g) => 2 * g);
    const next = projectOntoBoundedSimplex(
      w.map((wi, idx) => wi - step * grad[idx]),
      minW,
      maxW
    );
    let diff = 0;
    for (let i = 0; i < n; i++) diff += Math.abs(next[i] - w[i]);
    w = next;
    if (diff < 1e-8) break;
  }
  return w;
}

function optimizeMaxSharpe(
  muAnnual: number[],
  covAnnual: number[][],
  rfAnnual: number,
  minW: number,
  maxW: number
): number[] {
  const n = muAnnual.length;
  const rng = createSeededRng(918273);

  // Start from equal-weight, min-variance, and several Dirichlet-like random feasible points
  const starts: number[][] = [
    new Array<number>(n).fill(1 / n),
    optimizeMinVariance(covAnnual, minW, maxW),
  ];

  // Single-asset concentrated starts projected onto bounds
  for (let i = 0; i < n; i++) {
    const v = new Array<number>(n).fill(minW);
    v[i] = maxW;
    starts.push(projectOntoBoundedSimplex(v, minW, maxW));
  }

  for (let s = 0; s < 16; s++) {
    const raw = Array.from({ length: n }, () => -Math.log(Math.max(1e-6, rng())));
    const sum = raw.reduce((a, b) => a + b, 0);
    starts.push(
      projectOntoBoundedSimplex(
        raw.map((x) => x / sum),
        minW,
        maxW
      )
    );
  }

  let bestW = starts[0];
  let bestSharpe = -Infinity;

  for (const start of starts) {
    let w = [...start];
    let cur = portfolioStats(w, muAnnual, covAnnual, rfAnnual);
    let lr = 0.08;

    for (let iter = 0; iter < 250; iter++) {
      // Gradient of Sharpe = (mu * vol - (ret - rf) * (Sigma*w)/vol) / vol^2
      const excess = cur.ret - rfAnnual;
      const grad = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        grad[i] =
          (muAnnual[i] * cur.vol - excess * (cur.sigmaW[i] / cur.vol)) /
          (cur.variance + 1e-12);
      }

      const candidate = projectOntoBoundedSimplex(
        w.map((wi, idx) => wi + lr * grad[idx]),
        minW,
        maxW
      );
      const nextStats = portfolioStats(candidate, muAnnual, covAnnual, rfAnnual);
      if (nextStats.sharpe > cur.sharpe + 1e-9) {
        w = candidate;
        cur = nextStats;
      } else {
        lr *= 0.5;
        if (lr < 1e-5) break;
      }
    }

    if (cur.sharpe > bestSharpe) {
      bestSharpe = cur.sharpe;
      bestW = w;
    }
  }

  return bestW;
}

export interface OptimizePortfolioParams {
  series: ReturnSeriesInput[];
  method: PortfolioOptimizationResult['method'];
  customWeights?: Record<string, number>; // decimal weights 0..1
  minWeight?: number; // decimal 0..1
  maxWeight?: number; // decimal 0..1
  riskFreeRatePct?: number;
  annualizationDays?: number;
}

export function runPortfolioOptimization(
  params: OptimizePortfolioParams
): PortfolioOptimizationResult {
  const {
    series,
    method,
    customWeights = {},
    minWeight = 0,
    maxWeight = 1,
    riskFreeRatePct = 4.0,
    annualizationDays = 252,
  } = params;

  const warnings: string[] = [];
  const n = series.length;

  const fail = (msg: string): PortfolioOptimizationResult => ({
    method,
    success: false,
    errorMessage: msg,
    overlappingDays: 0,
    startDate: '',
    endDate: '',
    portfolioReturnPct: 0,
    portfolioVolatilityPct: 0,
    portfolioSharpe: 0,
    allocations: [],
    efficientFrontier: [],
    cumulativeCurve: [],
    warnings,
  });

  if (n < 2) {
    return fail('Select at least 2 asset or strategy return series to optimize a portfolio.');
  }

  if (minWeight < 0 || maxWeight > 1 || minWeight > maxWeight) {
    return fail('Invalid weight constraints: ensure 0% <= Min Weight <= Max Weight <= 100%.');
  }
  if (method !== 'custom' && method !== 'equal_weight') {
    if (n * minWeight > 1 + 1e-6) {
      return fail(
        `Infeasible constraints: ${n} assets × ${(minWeight * 100).toFixed(1)}% minimum exceeds 100%.`
      );
    }
    if (n * maxWeight < 1 - 1e-6) {
      return fail(
        `Infeasible constraints: ${n} assets × ${(maxWeight * 100).toFixed(1)}% maximum cannot sum to 100%.`
      );
    }
  }

  // Align return series strictly by common dates
  const maps = series.map((s) => new Map(s.points.map((p) => [p.date, p.ret])));
  const firstDates = series[0].points.map((p) => p.date);
  const commonDates = firstDates.filter((d) => maps.every((m) => m.has(d))).sort();

  if (commonDates.length < 20) {
    return fail(
      `Insufficient overlapping trading dates (${commonDates.length} common days found; minimum 20 required for covariance estimation).`
    );
  }
  if (commonDates.length < 60) {
    warnings.push(
      `Only ${commonDates.length} overlapping trading days: covariance matrix estimates may be unstable.`
    );
  }

  const alignedReturns: number[][] = series.map((_, idx) =>
    commonDates.map((d) => maps[idx].get(d) ?? 0)
  );

  // Annualized mean vector & covariance matrix (with small ridge regularization for numerical stability)
  const muAnnual = alignedReturns.map((r) => mean(r) * annualizationDays);
  const covAnnual: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      const c = calculateCovariance(alignedReturns[i], alignedReturns[j]) * annualizationDays;
      covAnnual[i][j] = c;
      covAnnual[j][i] = c;
    }
    covAnnual[i][i] += 1e-8;
  }

  const rfAnnual = riskFreeRatePct / 100;
  let weights: number[];

  if (method === 'equal_weight') {
    weights = new Array<number>(n).fill(1 / n);
  } else if (method === 'min_variance') {
    weights = optimizeMinVariance(covAnnual, minWeight, maxWeight);
  } else if (method === 'max_sharpe') {
    weights = optimizeMaxSharpe(muAnnual, covAnnual, rfAnnual, minWeight, maxWeight);
  } else {
    const raw = series.map((s) => Math.max(0, customWeights[s.id] ?? 0));
    const sum = raw.reduce((a, b) => a + b, 0);
    if (Math.abs(sum - 1) > 0.005) {
      return fail(
        `Custom weights currently sum to ${(sum * 100).toFixed(1)}%. Weights must sum to 100.0% (click "Normalize Weights" or adjust sliders).`
      );
    }
    weights = sum > 0 ? raw.map((x) => x / sum) : new Array<number>(n).fill(1 / n);
  }

  const stats = portfolioStats(weights, muAnnual, covAnnual, rfAnnual);

  const allocations: PortfolioAllocationItem[] = series.map((s, i) => {
    const mrc = stats.vol > 0 ? stats.sigmaW[i] / stats.vol : 0;
    const rcPct = stats.variance > 0 ? ((weights[i] * stats.sigmaW[i]) / stats.variance) * 100 : 0;
    return {
      id: s.id,
      name: s.name,
      weight: Number(weights[i].toFixed(6)),
      annualizedReturnPct: Number((muAnnual[i] * 100).toFixed(2)),
      annualizedVolPct: Number((Math.sqrt(Math.max(0, covAnnual[i][i])) * 100).toFixed(2)),
      marginalRiskContribution: Number((mrc * 100).toFixed(2)),
      riskContributionPct: Number(rcPct.toFixed(2)),
    };
  });

  // Compute approximate efficient frontier via risk-aversion sweep: maximize w'mu - gamma * w'Sigma w
  const frontierPoints: { volatilityPct: number; returnPct: number; sharpe: number }[] = [];
  const gammas = [0.25, 0.5, 1, 2, 3.5, 5, 8, 12, 20, 35, 60, 120];
  for (const gamma of gammas) {
    let w = new Array<number>(n).fill(1 / n);
    let maxRow = 0;
    for (let i = 0; i < n; i++) {
      let rs = 0;
      for (let j = 0; j < n; j++) rs += Math.abs(covAnnual[i][j]);
      if (rs > maxRow) maxRow = rs;
    }
    const step = 1 / Math.max(1e-5, 2 * gamma * maxRow + 1);
    for (let iter = 0; iter < 220; iter++) {
      const sw = matVec(covAnnual, w);
      const grad = w.map((_, idx) => muAnnual[idx] - 2 * gamma * sw[idx]);
      w = projectOntoBoundedSimplex(
        w.map((wi, idx) => wi + step * grad[idx]),
        minWeight,
        maxWeight
      );
    }
    const st = portfolioStats(w, muAnnual, covAnnual, rfAnnual);
    frontierPoints.push({
      volatilityPct: Number((st.vol * 100).toFixed(2)),
      returnPct: Number((st.ret * 100).toFixed(2)),
      sharpe: Number(st.sharpe.toFixed(2)),
    });
  }
  frontierPoints.sort((a, b) => a.volatilityPct - b.volatilityPct);

  // Build cumulative equity index (base = 100) for selected allocation vs equal-weight
  let portIdx = 100;
  let eqIdx = 100;
  const eqW = 1 / n;
  const cumulativeCurve = commonDates.map((date, t) => {
    let rPort = 0;
    let rEq = 0;
    for (let i = 0; i < n; i++) {
      rPort += weights[i] * alignedReturns[i][t];
      rEq += eqW * alignedReturns[i][t];
    }
    portIdx *= 1 + rPort;
    eqIdx *= 1 + rEq;
    return {
      date,
      portfolio: Number(portIdx.toFixed(2)),
      equalWeight: Number(eqIdx.toFixed(2)),
    };
  });

  return {
    method,
    success: true,
    overlappingDays: commonDates.length,
    startDate: commonDates[0],
    endDate: commonDates[commonDates.length - 1],
    portfolioReturnPct: Number((stats.ret * 100).toFixed(2)),
    portfolioVolatilityPct: Number((stats.vol * 100).toFixed(2)),
    portfolioSharpe: Number(stats.sharpe.toFixed(2)),
    allocations,
    efficientFrontier: frontierPoints,
    cumulativeCurve,
    warnings,
  };
}
