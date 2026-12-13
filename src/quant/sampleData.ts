import { Dataset, OHLCVBar } from './types';

/**
 * Deterministic seeded PRNG (Mulberry32) for reproducible sample historical datasets.
 * Clearly labeled as synthetic sample datasets for educational & research simulation.
 */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nextGaussian(rng: () => number): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function generateTradingDates(startISO: string, count: number): string[] {
  const dates: string[] = [];
  const d = new Date(`${startISO}T00:00:00Z`);
  while (dates.length < count) {
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) {
      dates.push(d.toISOString().slice(0, 10));
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return dates;
}

interface RegimeSpec {
  bars: number;
  annualDrift: number;
  annualVol: number;
}

function buildSampleSeries(params: {
  dates: string[];
  initialPrice: number;
  baseVolume: number;
  seed: number;
  marketFactors: number[];
  marketBeta: number;
  regimes: RegimeSpec[];
}): OHLCVBar[] {
  const rng = createSeededRng(params.seed);
  const bars: OHLCVBar[] = [];
  let price = params.initialPrice;

  // Expand regime schedule per bar
  const barDrift: number[] = [];
  const barVol: number[] = [];
  for (const r of params.regimes) {
    for (let k = 0; k < r.bars; k++) {
      barDrift.push(r.annualDrift / 252);
      barVol.push(r.annualVol / Math.sqrt(252));
    }
  }

  for (let i = 0; i < params.dates.length; i++) {
    const drift = barDrift[i] ?? barDrift[barDrift.length - 1];
    const vol = barVol[i] ?? barVol[barVol.length - 1];
    const idioShock = nextGaussian(rng);
    const mktShock = params.marketFactors[i] ?? 0;

    // Combine common market factor with idiosyncratic shock
    const combinedZ =
      params.marketBeta * mktShock +
      Math.sqrt(Math.max(0.05, 1 - params.marketBeta * params.marketBeta)) * idioShock;

    const gapZ = nextGaussian(rng) * 0.22;
    const open = i === 0 ? price : Math.max(0.5, price * Math.exp(gapZ * vol));
    const close = Math.max(0.5, price * Math.exp(drift - 0.5 * vol * vol + vol * combinedZ));

    const intrabarRange = Math.abs(nextGaussian(rng)) * vol * 0.65 + vol * 0.25;
    const high = Math.max(open, close) * (1 + intrabarRange * (0.4 + rng() * 0.6));
    const low = Math.max(0.25, Math.min(open, close) * (1 - intrabarRange * (0.4 + rng() * 0.6)));

    // Volume increases on large absolute moves
    const absMove = Math.abs(close - open) / open;
    const volMultiplier = 0.72 + rng() * 0.55 + Math.min(2.2, absMove / Math.max(vol, 0.005) * 0.45);
    const volume = Math.round(params.baseVolume * volMultiplier);

    const date = params.dates[i];
    bars.push({
      date,
      timestamp: Date.parse(`${date}T00:00:00Z`),
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume,
    });
    price = close;
  }

  return bars;
}

export function createSampleDatasets(): Dataset[] {
  const barCount = 756; // 3 full trading years
  const dates = generateTradingDates('2023-01-03', barCount);

  // Common market factor to induce realistic cross-asset correlations
  const factorRng = createSeededRng(20250101);
  const marketFactors = Array.from({ length: barCount }, () => nextGaussian(factorRng));

  const spxBars = buildSampleSeries({
    dates,
    initialPrice: 384.5,
    baseVolume: 68_000_000,
    seed: 1011,
    marketFactors,
    marketBeta: 0.92,
    regimes: [
      { bars: 150, annualDrift: 0.16, annualVol: 0.15 }, // Bull trend
      { bars: 110, annualDrift: -0.02, annualVol: 0.12 }, // Sideways consolidation
      { bars: 95, annualDrift: -0.18, annualVol: 0.29 }, // High-vol drawdown
      { bars: 185, annualDrift: 0.22, annualVol: 0.14 }, // Strong recovery trend
      { bars: 100, annualDrift: 0.03, annualVol: 0.11 }, // Low-vol range
      { bars: 116, annualDrift: 0.13, annualVol: 0.17 }, // Late-cycle advance
    ],
  });

  const ndxBars = buildSampleSeries({
    dates,
    initialPrice: 268.2,
    baseVolume: 51_000_000,
    seed: 2022,
    marketFactors,
    marketBeta: 0.85,
    regimes: [
      { bars: 150, annualDrift: 0.25, annualVol: 0.21 },
      { bars: 110, annualDrift: 0.01, annualVol: 0.17 },
      { bars: 95, annualDrift: -0.25, annualVol: 0.36 },
      { bars: 185, annualDrift: 0.30, annualVol: 0.20 },
      { bars: 100, annualDrift: 0.05, annualVol: 0.16 },
      { bars: 116, annualDrift: 0.18, annualVol: 0.22 },
    ],
  });

  const tltBars = buildSampleSeries({
    dates,
    initialPrice: 102.4,
    baseVolume: 24_000_000,
    seed: 3033,
    marketFactors,
    marketBeta: -0.34,
    regimes: [
      { bars: 150, annualDrift: -0.04, annualVol: 0.14 },
      { bars: 110, annualDrift: 0.02, annualVol: 0.12 },
      { bars: 95, annualDrift: 0.14, annualVol: 0.19 }, // Flight to safety
      { bars: 185, annualDrift: -0.03, annualVol: 0.15 },
      { bars: 100, annualDrift: 0.05, annualVol: 0.11 },
      { bars: 116, annualDrift: 0.04, annualVol: 0.13 },
    ],
  });

  const gldBars = buildSampleSeries({
    dates,
    initialPrice: 171.8,
    baseVolume: 9_500_000,
    seed: 4044,
    marketFactors,
    marketBeta: 0.12,
    regimes: [
      { bars: 150, annualDrift: 0.08, annualVol: 0.13 },
      { bars: 110, annualDrift: 0.04, annualVol: 0.11 },
      { bars: 95, annualDrift: 0.15, annualVol: 0.18 },
      { bars: 185, annualDrift: 0.11, annualVol: 0.14 },
      { bars: 100, annualDrift: 0.06, annualVol: 0.10 },
      { bars: 116, annualDrift: 0.09, annualVol: 0.14 },
    ],
  });

  const btcBars = buildSampleSeries({
    dates,
    initialPrice: 21400.0,
    baseVolume: 1_850_000,
    seed: 5055,
    marketFactors,
    marketBeta: 0.44,
    regimes: [
      { bars: 150, annualDrift: 0.48, annualVol: 0.46 },
      { bars: 110, annualDrift: -0.08, annualVol: 0.35 },
      { bars: 95, annualDrift: -0.45, annualVol: 0.64 },
      { bars: 185, annualDrift: 0.58, annualVol: 0.48 },
      { bars: 100, annualDrift: 0.12, annualVol: 0.32 },
      { bars: 116, annualDrift: 0.28, annualVol: 0.44 },
    ],
  });

  const mkDataset = (
    id: string,
    name: string,
    symbol: string,
    assetClass: Dataset['assetClass'],
    description: string,
    bars: OHLCVBar[]
  ): Dataset => ({
    id,
    name,
    symbol,
    assetClass,
    description,
    source: 'sample',
    frequency: 'Daily',
    createdAt: '2026-01-01T00:00:00.000Z',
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
  });

  return [
    mkDataset(
      'sample-spx-daily',
      'US Large-Cap Equity Sample (SPX-SIM)',
      'SPX-SIM',
      'Equity Index',
      'Deterministic 3-year daily OHLCV sample dataset with multi-regime dynamics (trend, consolidation, volatility shock). Educational simulation only — not live market data.',
      spxBars
    ),
    mkDataset(
      'sample-ndx-daily',
      'Growth & Tech Equity Sample (NDX-SIM)',
      'NDX-SIM',
      'Equity Index',
      'Higher-beta equity sample dataset correlated with SPX-SIM for multi-asset portfolio optimization and factor research. Not live market data.',
      ndxBars
    ),
    mkDataset(
      'sample-tlt-daily',
      'Long-Duration Treasury Sample (TLT-SIM)',
      'TLT-SIM',
      'Fixed Income',
      'Negatively correlated fixed-income proxy sample dataset for diversification, minimum-variance, and risk parity testing. Not live market data.',
      tltBars
    ),
    mkDataset(
      'sample-gld-daily',
      'Precious Metals Commodity Sample (GLD-SIM)',
      'GLD-SIM',
      'Commodity',
      'Low-beta defensive commodity sample dataset with mild inflation drift. Not live market data.',
      gldBars
    ),
    mkDataset(
      'sample-btc-daily',
      'High-Volatility Digital Asset Sample (BTC-SIM)',
      'BTC-SIM',
      'Digital Asset',
      'High-volatility momentum and drawdown stress-test sample series. Not live market data.',
      btcBars
    ),
  ];
}
