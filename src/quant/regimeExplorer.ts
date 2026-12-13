import { calculateSMA } from './indicators';
import { calculateSharpeRatio, calculateSimpleReturns, mean, percentile, sampleStdDev } from './metrics';
import {
  BacktestResult,
  Dataset,
  MarketRegimeLabel,
  RegimeAnalysisResult,
  RegimeBarPoint,
  RegimeSummaryStat,
} from './types';

export interface RegimeClassifierConfig {
  volWindow: number; // default 21
  trendWindow: number; // default 50
  highVolPercentile: number; // e.g. 0.75 (top 25% rolling vol)
  lowVolPercentile: number; // e.g. 0.25 (bottom 25% rolling vol)
  trendThresholdPct: number; // e.g. 3.0% absolute distance from SMA50
}

/**
 * Transparent Deterministic Rule-Based Market Regime Classifier.
 * Explicitly non-ML: classifies each bar using observable rolling volatility
 * and SMA trend deviation thresholds.
 */
export function analyzeMarketRegimes(
  dataset: Dataset,
  backtest: BacktestResult | null,
  config: RegimeClassifierConfig = {
    volWindow: 21,
    trendWindow: 50,
    highVolPercentile: 0.75,
    lowVolPercentile: 0.25,
    trendThresholdPct: 3.0,
  }
): RegimeAnalysisResult {
  const warnings: string[] = [];
  const bars = dataset.bars;
  if (bars.length < Math.max(config.volWindow, config.trendWindow) + 10) {
    throw new Error(
      `Dataset (${bars.length} bars) is too short for regime windows (trend=${config.trendWindow}, vol=${config.volWindow}).`
    );
  }

  const closes = bars.map((b) => b.close);
  const rets = [0, ...calculateSimpleReturns(closes)];
  const sma = calculateSMA(closes, config.trendWindow);

  // Rolling annualized volatility per bar
  const rollingVol: number[] = new Array<number>(bars.length).fill(NaN);
  for (let i = config.volWindow; i < bars.length; i++) {
    rollingVol[i] = sampleStdDev(rets.slice(i - config.volWindow + 1, i + 1)) * Math.sqrt(252) * 100;
  }

  const validVols = rollingVol.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const highVolCutoff = percentile(validVols, config.highVolPercentile);
  const lowVolCutoff = percentile(validVols, config.lowVolPercentile);

  const strategyReturnByDate = new Map<string, number>();
  if (backtest && backtest.datasetId === dataset.id) {
    for (const pt of backtest.equityCurve) {
      strategyReturnByDate.set(pt.date, pt.dailyReturn);
    }
  } else if (backtest && backtest.datasetId !== dataset.id) {
    warnings.push(
      `Active backtest (${backtest.strategyName}) was run on ${backtest.datasetName}, not ${dataset.name}. Strategy regime attribution is omitted until a matching backtest is run.`
    );
  }

  const startIdx = Math.max(config.volWindow, config.trendWindow);
  const points: RegimeBarPoint[] = [];

  for (let i = startIdx; i < bars.length; i++) {
    const vol = rollingVol[i];
    const smaVal = sma[i];
    const trendScore = smaVal > 0 ? ((closes[i] - smaVal) / smaVal) * 100 : 0;

    let regime: MarketRegimeLabel;
    if (vol >= highVolCutoff) {
      regime = 'High Volatility';
    } else if (Math.abs(trendScore) >= config.trendThresholdPct) {
      regime = 'Trending';
    } else if (vol <= lowVolCutoff) {
      regime = 'Low Volatility';
    } else {
      regime = 'Sideways';
    }

    const stratRet = strategyReturnByDate.has(bars[i].date)
      ? strategyReturnByDate.get(bars[i].date)! * 100
      : null;

    points.push({
      date: bars[i].date,
      close: bars[i].close,
      regime,
      trendScore: Number(trendScore.toFixed(2)),
      annualizedVolPct: Number(vol.toFixed(2)),
      assetReturnPct: Number((rets[i] * 100).toFixed(3)),
      strategyReturnPct: stratRet !== null ? Number(stratRet.toFixed(3)) : null,
    });
  }

  const regimes: MarketRegimeLabel[] = [
    'Trending',
    'Sideways',
    'High Volatility',
    'Low Volatility',
  ];

  const summaries: RegimeSummaryStat[] = regimes.map((regime) => {
    const subset = points.filter((p) => p.regime === regime);
    // Count contiguous episodes
    let episodes = 0;
    for (let i = 0; i < points.length; i++) {
      if (points[i].regime === regime && (i === 0 || points[i - 1].regime !== regime)) {
        episodes++;
      }
    }
    const assetRets = subset.map((p) => p.assetReturnPct / 100);
    const stratRets = subset
      .map((p) => p.strategyReturnPct)
      .filter((v): v is number => v !== null)
      .map((v) => v / 100);

    const hasStrat = stratRets.length > 0;
    const stratWinRate = hasStrat
      ? (stratRets.filter((r) => r > 0).length / stratRets.length) * 100
      : null;

    return {
      regime,
      barCount: subset.length,
      sharePct: Number(((subset.length / Math.max(1, points.length)) * 100).toFixed(1)),
      episodeCount: episodes,
      avgEpisodeDurationBars:
        episodes > 0 ? Number((subset.length / episodes).toFixed(1)) : 0,
      assetAnnualizedReturnPct: Number((mean(assetRets) * 252 * 100).toFixed(2)),
      assetAnnualizedVolPct: Number((sampleStdDev(assetRets) * Math.sqrt(252) * 100).toFixed(2)),
      strategyAnnualizedReturnPct: hasStrat
        ? Number((mean(stratRets) * 252 * 100).toFixed(2))
        : null,
      strategyWinRatePct: stratWinRate !== null ? Number(stratWinRate.toFixed(1)) : null,
      strategySharpe: hasStrat ? Number(calculateSharpeRatio(stratRets, 4.0, 252).toFixed(2)) : null,
    };
  });

  const rulesDescription =
    `Deterministic rule-based classification (no ML): ` +
    `High Volatility when ${config.volWindow}D annualized vol ≥ ${highVolCutoff.toFixed(1)}% (${Math.round(config.highVolPercentile * 100)}th pct); ` +
    `otherwise Trending when |Close vs SMA(${config.trendWindow})| ≥ ${config.trendThresholdPct.toFixed(1)}%; ` +
    `otherwise Low Volatility when ${config.volWindow}D vol ≤ ${lowVolCutoff.toFixed(1)}% (${Math.round(config.lowVolPercentile * 100)}th pct); ` +
    `remaining periods classified as Sideways.`;

  return {
    datasetName: dataset.name,
    strategyName:
      backtest && backtest.datasetId === dataset.id ? backtest.strategyName : null,
    points,
    summaries,
    rulesDescription,
    warnings,
  };
}
