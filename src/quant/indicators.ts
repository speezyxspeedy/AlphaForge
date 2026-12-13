import { OHLCVBar, OperandSpec } from './types';

/**
 * Chronological technical indicator library.
 * Strictly causal: output[i] depends ONLY on bars[0..i].
 * Returns NaN for warmup periods where insufficient history exists.
 */

export function calculateSMA(values: number[], period: number): number[] {
  const n = values.length;
  const out = new Array<number>(n).fill(NaN);
  if (period < 1 || n === 0) return out;

  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += values[i];
    if (i >= period) {
      sum -= values[i - period];
    }
    if (i >= period - 1) {
      out[i] = sum / period;
    }
  }
  return out;
}

export function calculateEMA(values: number[], period: number): number[] {
  const n = values.length;
  const out = new Array<number>(n).fill(NaN);
  if (period < 1 || n < period) return out;

  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += values[i];
  }
  let ema = sum / period;
  out[period - 1] = ema;

  for (let i = period; i < n; i++) {
    ema = (values[i] - ema) * k + ema;
    out[i] = ema;
  }
  return out;
}

/**
 * Wilder's RSI (14 default). Range [0, 100].
 */
export function calculateRSI(values: number[], period = 14): number[] {
  const n = values.length;
  const out = new Array<number>(n).fill(NaN);
  if (period < 1 || n <= period) return out;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const delta = values[i] - values[i - 1];
    if (delta > 0) gainSum += delta;
    else lossSum += -delta;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < n; i++) {
    const delta = values[i] - values[i - 1];
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export interface MACDResult {
  macdLine: number[];
  signalLine: number[];
  histogram: number[];
}

export function calculateMACD(
  values: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): MACDResult {
  const n = values.length;
  const fast = calculateEMA(values, fastPeriod);
  const slow = calculateEMA(values, slowPeriod);
  const macdLine = new Array<number>(n).fill(NaN);
  const signalLine = new Array<number>(n).fill(NaN);
  const histogram = new Array<number>(n).fill(NaN);

  const validMacd: number[] = [];
  const validIndices: number[] = [];

  for (let i = 0; i < n; i++) {
    if (!Number.isNaN(fast[i]) && !Number.isNaN(slow[i])) {
      macdLine[i] = fast[i] - slow[i];
      validMacd.push(macdLine[i]);
      validIndices.push(i);
    }
  }

  const sigOnValid = calculateEMA(validMacd, signalPeriod);
  for (let j = 0; j < validIndices.length; j++) {
    const idx = validIndices[j];
    if (!Number.isNaN(sigOnValid[j])) {
      signalLine[idx] = sigOnValid[j];
      histogram[idx] = macdLine[idx] - signalLine[idx];
    }
  }

  return { macdLine, signalLine, histogram };
}

export interface BollingerBandsResult {
  upper: number[];
  middle: number[];
  lower: number[];
  bandwidth: number[];
}

export function calculateBollingerBands(
  values: number[],
  period = 20,
  stdDevMultiplier = 2
): BollingerBandsResult {
  const n = values.length;
  const middle = calculateSMA(values, period);
  const upper = new Array<number>(n).fill(NaN);
  const lower = new Array<number>(n).fill(NaN);
  const bandwidth = new Array<number>(n).fill(NaN);

  if (period < 2) return { upper, middle, lower, bandwidth };

  for (let i = period - 1; i < n; i++) {
    const mean = middle[i];
    let sumSq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = values[j] - mean;
      sumSq += diff * diff;
    }
    const sd = Math.sqrt(sumSq / period);
    upper[i] = mean + stdDevMultiplier * sd;
    lower[i] = mean - stdDevMultiplier * sd;
    bandwidth[i] = mean !== 0 ? (upper[i] - lower[i]) / mean : NaN;
  }

  return { upper, middle, lower, bandwidth };
}

/**
 * Wilder's Average True Range (ATR).
 */
export function calculateATR(bars: OHLCVBar[], period = 14): number[] {
  const n = bars.length;
  const out = new Array<number>(n).fill(NaN);
  if (period < 1 || n < period) return out;

  const tr = new Array<number>(n).fill(0);
  tr[0] = bars[0].high - bars[0].low;
  for (let i = 1; i < n; i++) {
    const prevClose = bars[i - 1].close;
    tr[i] = Math.max(
      bars[i].high - bars[i].low,
      Math.abs(bars[i].high - prevClose),
      Math.abs(bars[i].low - prevClose)
    );
  }

  let sum = 0;
  for (let i = 0; i < period; i++) sum += tr[i];
  let atr = sum / period;
  out[period - 1] = atr;

  for (let i = period; i < n; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
    out[i] = atr;
  }
  return out;
}

/**
 * Momentum expressed as Rate of Change (%): ((close[i] / close[i-period]) - 1) * 100
 */
export function calculateMomentum(values: number[], period = 14): number[] {
  const n = values.length;
  const out = new Array<number>(n).fill(NaN);
  if (period < 1) return out;
  for (let i = period; i < n; i++) {
    const prev = values[i - period];
    out[i] = prev !== 0 ? ((values[i] - prev) / prev) * 100 : NaN;
  }
  return out;
}

export function calculateVolumeMA(bars: OHLCVBar[], period = 20): number[] {
  return calculateSMA(
    bars.map((b) => b.volume),
    period
  );
}

/**
 * Prior N-bar Highest High strictly excluding the current bar (bars[i-period .. i-1])
 * so breakout checks like `close > HIGHEST_HIGH(20)` are unambiguous and look-ahead-free.
 */
export function calculatePriorHighestHigh(bars: OHLCVBar[], period = 20): number[] {
  const n = bars.length;
  const out = new Array<number>(n).fill(NaN);
  if (period < 1) return out;
  for (let i = period; i < n; i++) {
    let maxH = -Infinity;
    for (let j = i - period; j < i; j++) {
      if (bars[j].high > maxH) maxH = bars[j].high;
    }
    out[i] = maxH;
  }
  return out;
}

/**
 * Prior N-bar Lowest Low strictly excluding the current bar (bars[i-period .. i-1]).
 */
export function calculatePriorLowestLow(bars: OHLCVBar[], period = 20): number[] {
  const n = bars.length;
  const out = new Array<number>(n).fill(NaN);
  if (period < 1) return out;
  for (let i = period; i < n; i++) {
    let minL = Infinity;
    for (let j = i - period; j < i; j++) {
      if (bars[j].low < minL) minL = bars[j].low;
    }
    out[i] = minL;
  }
  return out;
}

/**
 * Resolve any OperandSpec into a cached numeric series aligned with `bars`.
 */
export function resolveOperandSeries(
  bars: OHLCVBar[],
  spec: OperandSpec,
  cache: Map<string, number[]>
): number[] {
  const key = JSON.stringify(spec);
  const existing = cache.get(key);
  if (existing) return existing;

  const closes = bars.map((b) => b.close);
  let series: number[];

  switch (spec.type) {
    case 'PRICE': {
      const f = spec.priceField ?? 'close';
      series = bars.map((b) => b[f]);
      break;
    }
    case 'CONSTANT':
      series = new Array<number>(bars.length).fill(spec.value ?? 0);
      break;
    case 'SMA':
      series = calculateSMA(closes, spec.period ?? 20);
      break;
    case 'EMA':
      series = calculateEMA(closes, spec.period ?? 20);
      break;
    case 'RSI':
      series = calculateRSI(closes, spec.period ?? 14);
      break;
    case 'MACD_LINE':
      series = calculateMACD(
        closes,
        spec.fastPeriod ?? 12,
        spec.slowPeriod ?? 26,
        spec.signalPeriod ?? 9
      ).macdLine;
      break;
    case 'MACD_SIGNAL':
      series = calculateMACD(
        closes,
        spec.fastPeriod ?? 12,
        spec.slowPeriod ?? 26,
        spec.signalPeriod ?? 9
      ).signalLine;
      break;
    case 'MACD_HIST':
      series = calculateMACD(
        closes,
        spec.fastPeriod ?? 12,
        spec.slowPeriod ?? 26,
        spec.signalPeriod ?? 9
      ).histogram;
      break;
    case 'BB_UPPER':
      series = calculateBollingerBands(closes, spec.period ?? 20, spec.stdDev ?? 2).upper;
      break;
    case 'BB_MIDDLE':
      series = calculateBollingerBands(closes, spec.period ?? 20, spec.stdDev ?? 2).middle;
      break;
    case 'BB_LOWER':
      series = calculateBollingerBands(closes, spec.period ?? 20, spec.stdDev ?? 2).lower;
      break;
    case 'ATR':
      series = calculateATR(bars, spec.period ?? 14);
      break;
    case 'MOMENTUM':
      series = calculateMomentum(closes, spec.period ?? 14);
      break;
    case 'VOLUME':
      series = bars.map((b) => b.volume);
      break;
    case 'VOLUME_MA':
      series = calculateVolumeMA(bars, spec.period ?? 20);
      break;
    case 'HIGHEST_HIGH':
      series = calculatePriorHighestHigh(bars, spec.period ?? 20);
      break;
    case 'LOWEST_LOW':
      series = calculatePriorLowestLow(bars, spec.period ?? 20);
      break;
    default:
      series = new Array<number>(bars.length).fill(NaN);
  }

  cache.set(key, series);
  return series;
}

export function formatOperandLabel(spec: OperandSpec): string {
  switch (spec.type) {
    case 'PRICE':
      return (spec.priceField ?? 'close').toUpperCase();
    case 'CONSTANT':
      return String(spec.value ?? 0);
    case 'SMA':
      return `SMA(${spec.period ?? 20})`;
    case 'EMA':
      return `EMA(${spec.period ?? 20})`;
    case 'RSI':
      return `RSI(${spec.period ?? 14})`;
    case 'MACD_LINE':
      return `MACD(${spec.fastPeriod ?? 12},${spec.slowPeriod ?? 26})`;
    case 'MACD_SIGNAL':
      return `MACD Signal(${spec.signalPeriod ?? 9})`;
    case 'MACD_HIST':
      return `MACD Hist(${spec.fastPeriod ?? 12},${spec.slowPeriod ?? 26},${spec.signalPeriod ?? 9})`;
    case 'BB_UPPER':
      return `BB Upper(${spec.period ?? 20}, ${spec.stdDev ?? 2}σ)`;
    case 'BB_MIDDLE':
      return `BB Mid(${spec.period ?? 20})`;
    case 'BB_LOWER':
      return `BB Lower(${spec.period ?? 20}, ${spec.stdDev ?? 2}σ)`;
    case 'ATR':
      return `ATR(${spec.period ?? 14})`;
    case 'MOMENTUM':
      return `Momentum(${spec.period ?? 14})`;
    case 'VOLUME':
      return 'Volume';
    case 'VOLUME_MA':
      return `Volume MA(${spec.period ?? 20})`;
    case 'HIGHEST_HIGH':
      return `Prior High(${spec.period ?? 20})`;
    case 'LOWEST_LOW':
      return `Prior Low(${spec.period ?? 20})`;
    default:
      return spec.type;
  }
}
