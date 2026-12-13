/**
 * Core financial statistics and portfolio risk math utilities.
 * Pure deterministic functions used across Backtest, Risk Analytics,
 * Portfolio Optimizer, Factor Research, and Correlation Matrix.
 */

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return sum / values.length;
}

export function sampleVariance(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  let sumSq = 0;
  for (let i = 0; i < values.length; i++) {
    const d = values[i] - m;
    sumSq += d * d;
  }
  return sumSq / (values.length - 1);
}

export function sampleStdDev(values: number[]): number {
  return Math.sqrt(sampleVariance(values));
}

export function calculateSimpleReturns(prices: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < prices.length; i++) {
    const prev = prices[i - 1];
    out.push(prev > 0 ? (prices[i] - prev) / prev : 0);
  }
  return out;
}

export function calculateCAGR(
  initialValue: number,
  finalValue: number,
  tradingDays: number,
  annualizationDays = 252
): number {
  if (initialValue <= 0 || finalValue <= 0 || tradingDays <= 0) return 0;
  const years = tradingDays / annualizationDays;
  if (years <= 0) return 0;
  return (Math.pow(finalValue / initialValue, 1 / years) - 1) * 100;
}

export interface DrawdownStats {
  drawdowns: number[];
  drawdownPcts: number[]; // negative percentages, e.g. -14.2
  maxDrawdownPct: number; // positive magnitude, e.g. 14.2
  maxDrawdownDurationBars: number;
  currentDrawdownPct: number; // positive magnitude
}

export function calculateDrawdowns(equityValues: number[]): DrawdownStats {
  const n = equityValues.length;
  const drawdowns = new Array<number>(n).fill(0);
  const drawdownPcts = new Array<number>(n).fill(0);
  if (n === 0) {
    return {
      drawdowns,
      drawdownPcts,
      maxDrawdownPct: 0,
      maxDrawdownDurationBars: 0,
      currentDrawdownPct: 0,
    };
  }

  let peak = equityValues[0];
  let maxDD = 0;
  let curDuration = 0;
  let maxDuration = 0;

  for (let i = 0; i < n; i++) {
    const eq = equityValues[i];
    if (eq >= peak) {
      peak = eq;
      curDuration = 0;
    } else {
      curDuration++;
      if (curDuration > maxDuration) maxDuration = curDuration;
    }
    const dd = eq - peak;
    const ddPct = peak > 0 ? (dd / peak) * 100 : 0;
    drawdowns[i] = dd;
    drawdownPcts[i] = ddPct;
    if (-ddPct > maxDD) maxDD = -ddPct;
  }

  const lastDD = n > 0 ? Math.max(0, -drawdownPcts[n - 1]) : 0;
  return {
    drawdowns,
    drawdownPcts,
    maxDrawdownPct: maxDD,
    maxDrawdownDurationBars: maxDuration,
    currentDrawdownPct: lastDD,
  };
}

/**
 * Annualized Sharpe Ratio from periodic (daily) decimal returns.
 */
export function calculateSharpeRatio(
  returns: number[],
  riskFreeRateAnnualPct = 4.0,
  annualizationDays = 252
): number {
  if (returns.length < 2) return 0;
  const rfDaily = riskFreeRateAnnualPct / 100 / annualizationDays;
  const excess = returns.map((r) => r - rfDaily);
  const sd = sampleStdDev(excess);
  if (sd === 0 || !Number.isFinite(sd)) return 0;
  return (mean(excess) / sd) * Math.sqrt(annualizationDays);
}

/**
 * Annualized Sortino Ratio using semi-deviation below daily risk-free target (MAR).
 */
export function calculateSortinoRatio(
  returns: number[],
  riskFreeRateAnnualPct = 4.0,
  annualizationDays = 252
): number {
  if (returns.length < 2) return 0;
  const rfDaily = riskFreeRateAnnualPct / 100 / annualizationDays;
  const excess = returns.map((r) => r - rfDaily);
  let downsideSqSum = 0;
  for (let i = 0; i < excess.length; i++) {
    if (excess[i] < 0) {
      downsideSqSum += excess[i] * excess[i];
    }
  }
  const downsideDev = Math.sqrt(downsideSqSum / excess.length);
  if (downsideDev === 0 || !Number.isFinite(downsideDev)) return 0;
  return (mean(excess) / downsideDev) * Math.sqrt(annualizationDays);
}

export function percentile(sortedValues: number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  const clamped = Math.max(0, Math.min(1, p));
  const idx = clamped * (sortedValues.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedValues[lo];
  return sortedValues[lo] + (sortedValues[hi] - sortedValues[lo]) * (idx - lo);
}

/**
 * Historical Value at Risk (positive % loss figure at confidence level e.g. 0.95 -> 5th percentile loss)
 */
export function calculateHistoricalVaR(returns: number[], confidence = 0.95): number {
  if (returns.length === 0) return 0;
  const sorted = [...returns].sort((a, b) => a - b);
  const q = percentile(sorted, 1 - confidence);
  return Math.max(0, -q * 100);
}

/**
 * Parametric Normal VaR (positive % loss figure).
 * Uses z = 1.64485 for 95%, z = 2.32635 for 99%.
 */
export function calculateParametricVaR(returns: number[], confidence = 0.95): number {
  if (returns.length < 2) return 0;
  const m = mean(returns);
  const sd = sampleStdDev(returns);
  const z = confidence >= 0.99 ? 2.326348 : 1.644854;
  const varDecimal = -(m - z * sd);
  return Math.max(0, varDecimal * 100);
}

/**
 * Historical Conditional VaR / Expected Shortfall (average loss in the worst (1-confidence) tail).
 */
export function calculateCVaR(returns: number[], confidence = 0.95): number {
  if (returns.length === 0) return 0;
  const sorted = [...returns].sort((a, b) => a - b);
  const tailCount = Math.max(1, Math.floor((1 - confidence) * sorted.length));
  const tail = sorted.slice(0, tailCount);
  return Math.max(0, -mean(tail) * 100);
}

export function calculateSkewness(values: number[]): number {
  const n = values.length;
  if (n < 3) return 0;
  const m = mean(values);
  const sd = sampleStdDev(values);
  if (sd === 0) return 0;
  let sumCube = 0;
  for (let i = 0; i < n; i++) {
    sumCube += Math.pow((values[i] - m) / sd, 3);
  }
  return (n / ((n - 1) * (n - 2))) * sumCube;
}

export function calculateExcessKurtosis(values: number[]): number {
  const n = values.length;
  if (n < 4) return 0;
  const m = mean(values);
  const sd = sampleStdDev(values);
  if (sd === 0) return 0;
  let sumQuad = 0;
  for (let i = 0; i < n; i++) {
    sumQuad += Math.pow((values[i] - m) / sd, 4);
  }
  const term1 = ((n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3))) * sumQuad;
  const term2 = (3 * (n - 1) * (n - 1)) / ((n - 2) * (n - 3));
  return term1 - term2;
}

export function calculatePearsonCorrelation(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 2) return 0;
  const mx = mean(x.slice(0, n));
  const my = mean(y.slice(0, n));
  let num = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  const denom = Math.sqrt(dx2 * dy2);
  if (denom === 0 || !Number.isFinite(denom)) return 0;
  return Math.max(-1, Math.min(1, num / denom));
}

export function calculateCovariance(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 2) return 0;
  const mx = mean(x.slice(0, n));
  const my = mean(y.slice(0, n));
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += (x[i] - mx) * (y[i] - my);
  }
  return sum / (n - 1);
}

export function buildHistogram(
  values: number[],
  bins = 16,
  formatLabel: (v: number) => string = (v) => v.toFixed(2)
): { binLabel: string; count: number; midpoint: number }[] {
  if (values.length === 0) return [];
  let minV = Infinity;
  let maxV = -Infinity;
  for (const v of values) {
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  if (minV === maxV) {
    return [{ binLabel: formatLabel(minV), count: values.length, midpoint: minV }];
  }
  const width = (maxV - minV) / bins;
  const counts = new Array<number>(bins).fill(0);
  for (const v of values) {
    const idx = Math.min(bins - 1, Math.max(0, Math.floor((v - minV) / width)));
    counts[idx]++;
  }
  return counts.map((count, i) => {
    const mid = minV + (i + 0.5) * width;
    return {
      binLabel: formatLabel(mid),
      count,
      midpoint: mid,
    };
  });
}
