/**
 * Core domain types for AlphaForge Quantitative Research Platform.
 * Pure TypeScript — decoupled from UI components.
 */

export type PageId =
  | 'overview'
  | 'strategy-lab'
  | 'backtest'
  | 'walk-forward'
  | 'portfolio-optimizer'
  | 'monte-carlo'
  | 'risk-analytics'
  | 'factor-research'
  | 'regime-explorer'
  | 'correlation-matrix'
  | 'trade-explorer'
  | 'reports'
  | 'datasets'
  | 'settings';

export interface OHLCVBar {
  /** ISO date string YYYY-MM-DD (or ISO timestamp) */
  date: string;
  /** Epoch milliseconds UTC */
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface DatasetAnomaly {
  row: number;
  date?: string;
  issue: string;
  action: 'dropped' | 'repaired' | 'deduplicated' | 'flagged';
}

export interface DatasetQualityReport {
  totalRawRows: number;
  validRows: number;
  droppedRows: number;
  duplicateTimestampsRemoved: number;
  missingValuesDetected: number;
  ohclViolationsRepaired: number;
  dateGapsDetected: number;
  completenessPct: number;
  anomalies: DatasetAnomaly[];
}

export type DatasetSource = 'sample' | 'imported';

export interface Dataset {
  id: string;
  name: string;
  symbol: string;
  assetClass: 'Equity Index' | 'Fixed Income' | 'Commodity' | 'Digital Asset' | 'Custom';
  description: string;
  source: DatasetSource;
  frequency: 'Daily' | 'Intraday';
  createdAt: string;
  startDate: string;
  endDate: string;
  barCount: number;
  bars: OHLCVBar[];
  quality: DatasetQualityReport;
}

export type IndicatorType =
  | 'PRICE'
  | 'SMA'
  | 'EMA'
  | 'RSI'
  | 'MACD_LINE'
  | 'MACD_SIGNAL'
  | 'MACD_HIST'
  | 'BB_UPPER'
  | 'BB_MIDDLE'
  | 'BB_LOWER'
  | 'ATR'
  | 'MOMENTUM'
  | 'VOLUME'
  | 'VOLUME_MA'
  | 'HIGHEST_HIGH'
  | 'LOWEST_LOW'
  | 'CONSTANT';

export type PriceField = 'close' | 'open' | 'high' | 'low';

export interface OperandSpec {
  type: IndicatorType;
  priceField?: PriceField;
  period?: number;
  fastPeriod?: number;
  slowPeriod?: number;
  signalPeriod?: number;
  stdDev?: number;
  value?: number;
}

export type ComparisonOperator =
  | '>'
  | '<'
  | '>='
  | '<='
  | 'crosses_above'
  | 'crosses_below';

export interface ConditionRule {
  id: string;
  left: OperandSpec;
  operator: ComparisonOperator;
  right: OperandSpec;
}

export interface ConditionGroup {
  id: string;
  logic: 'AND' | 'OR';
  rules: ConditionRule[];
}

export type PositionSizingMode = 'percent_equity' | 'fixed_amount' | 'atr_risk';
export type ExecutionPriceModel = 'next_open' | 'same_close';

export interface StrategyConfig {
  id: string;
  name: string;
  description: string;
  templateId?: string;
  direction: 'long_only' | 'long_short';
  entryGroups: ConditionGroup[];
  entryGroupCombinator: 'AND' | 'OR';
  exitGroups: ConditionGroup[];
  exitGroupCombinator: 'AND' | 'OR';
  stopLossPct: number | null; // e.g., 5 means 5%
  takeProfitPct: number | null; // e.g., 12 means 12%
  positionSizing: PositionSizingMode;
  positionSizeValue: number; // % of equity (e.g. 95), fixed $ (e.g. 50000), or % risk per trade (e.g. 1.5)
  atrRiskMultiplier?: number; // e.g. 2x ATR for atr_risk sizing
  initialCapital: number;
  feeBps: number; // basis points per side, e.g., 5 = 0.05%
  slippageBps: number; // basis points adverse execution, e.g., 5 = 0.05%
  executionModel: ExecutionPriceModel;
  createdAt: string;
  updatedAt: string;
}

export interface Trade {
  id: string;
  side: 'LONG' | 'SHORT';
  entryDate: string;
  exitDate: string;
  entryBarIndex: number;
  exitBarIndex: number;
  signalDate: string;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  grossPnL: number;
  fees: number;
  slippageCost: number;
  netPnL: number;
  returnPct: number;
  holdingBars: number;
  holdingDays: number;
  exitReason: 'Signal' | 'Stop-Loss' | 'Take-Profit' | 'End of Data';
}

export interface EquityPoint {
  date: string;
  timestamp: number;
  equity: number;
  cash: number;
  positionValue: number;
  drawdown: number;
  drawdownPct: number;
  dailyReturn: number;
  benchmarkEquity: number;
  benchmarkReturn: number;
  exposure: number; // 0 to 1+
}

export interface PerformanceMetrics {
  totalReturnPct: number;
  annualizedReturnPct: number;
  cagrPct: number;
  benchmarkTotalReturnPct: number;
  excessReturnPct: number;
  sharpeRatio: number;
  sortinoRatio: number;
  calmarRatio: number;
  maxDrawdownPct: number;
  maxDrawdownDurationBars: number;
  annualizedVolatilityPct: number;
  winRatePct: number;
  profitFactor: number;
  avgWin: number;
  avgLoss: number;
  avgWinPct: number;
  avgLossPct: number;
  expectancy: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  exposurePct: number;
  totalFeesPaid: number;
  totalSlippagePaid: number;
  finalEquity: number;
  initialCapital: number;
  tradingDays: number;
}

export interface BacktestAssumptions {
  executionModel: ExecutionPriceModel;
  feeBps: number;
  slippageBps: number;
  annualizationDays: number;
  riskFreeRatePct: number;
  lookAheadProtection: string;
  missingDataPolicy: string;
  warmupBars: number;
}

export interface BacktestResult {
  id: string;
  strategyId: string;
  strategyName: string;
  datasetId: string;
  datasetName: string;
  datasetSource: DatasetSource;
  runAt: string;
  assumptions: BacktestAssumptions;
  metrics: PerformanceMetrics;
  equityCurve: EquityPoint[];
  trades: Trade[];
  warnings: string[];
}

export interface WalkForwardConfig {
  mode: 'rolling' | 'expanding';
  trainBars: number;
  testBars: number;
  stepBars: number;
  optimizeParam: 'stop_loss' | 'primary_period' | 'position_size';
  paramGrid: number[];
}

export interface WalkForwardFold {
  foldIndex: number;
  trainStart: string;
  trainEnd: string;
  testStart: string;
  testEnd: string;
  trainBars: number;
  testBars: number;
  selectedParamValue: number;
  inSampleReturnPct: number;
  inSampleSharpe: number;
  outOfSampleReturnPct: number;
  outOfSampleSharpe: number;
  outOfSampleMaxDDPct: number;
  outOfSampleTrades: number;
}

export interface WalkForwardResult {
  config: WalkForwardConfig;
  folds: WalkForwardFold[];
  stitchedOosEquity: { date: string; equity: number; drawdownPct: number; foldIndex: number }[];
  aggregateOosReturnPct: number;
  aggregateOosSharpe: number;
  aggregateOosMaxDDPct: number;
  avgInSampleSharpe: number;
  avgOutOfSampleSharpe: number;
  efficiencyRatio: number; // avgOosSharpe / avgIsSharpe
  warnings: string[];
}

export interface ReturnSeriesInput {
  id: string;
  name: string;
  type: 'asset' | 'strategy';
  points: { date: string; ret: number }[];
}

export interface PortfolioAllocationItem {
  id: string;
  name: string;
  weight: number;
  annualizedReturnPct: number;
  annualizedVolPct: number;
  marginalRiskContribution: number;
  riskContributionPct: number;
}

export interface PortfolioOptimizationResult {
  method: 'equal_weight' | 'min_variance' | 'max_sharpe' | 'custom';
  success: boolean;
  errorMessage?: string;
  overlappingDays: number;
  startDate: string;
  endDate: string;
  portfolioReturnPct: number;
  portfolioVolatilityPct: number;
  portfolioSharpe: number;
  allocations: PortfolioAllocationItem[];
  efficientFrontier: { volatilityPct: number; returnPct: number; sharpe: number }[];
  cumulativeCurve: { date: string; portfolio: number; equalWeight: number }[];
  warnings: string[];
}

export interface MonteCarloConfig {
  simulations: number;
  horizonDays: number;
  method: 'iid_bootstrap' | 'block_bootstrap';
  blockSize: number;
  initialCapital: number;
  drawdownThresholds: number[]; // e.g., [10, 20, 30]
  seed: number;
}

export interface MonteCarloResult {
  config: MonteCarloConfig;
  sourceName: string;
  historicalReturnCount: number;
  fanSeries: {
    day: number;
    p5: number;
    p25: number;
    p50: number;
    p75: number;
    p95: number;
  }[];
  samplePaths: number[][]; // subset of paths (e.g. 20) for overlay
  finalEquityStats: {
    worst: number;
    p5: number;
    p25: number;
    median: number;
    mean: number;
    p75: number;
    p95: number;
    best: number;
    probProfitPct: number;
  };
  drawdownStats: {
    medianMaxDDPct: number;
    p95MaxDDPct: number;
    worstMaxDDPct: number;
    thresholdBreachProbabilities: { thresholdPct: number; probabilityPct: number }[];
  };
  finalEquityHistogram: { binLabel: string; count: number; midpoint: number }[];
  maxDrawdownHistogram: { binLabel: string; count: number; midpoint: number }[];
  warnings: string[];
}

export interface RiskAnalyticsResult {
  sourceName: string;
  benchmarkName: string | null;
  observationCount: number;
  annualizedVolatilityPct: number;
  downsideDeviationPct: number;
  maxDrawdownPct: number;
  maxDrawdownDurationBars: number;
  currentDrawdownPct: number;
  sharpeRatio: number;
  sortinoRatio: number;
  calmarRatio: number;
  historicalVar95Pct: number;
  historicalVar99Pct: number;
  parametricVar95Pct: number;
  parametricVar99Pct: number;
  cvar95Pct: number;
  cvar99Pct: number;
  skewness: number;
  excessKurtosis: number;
  beta: number | null;
  alphaAnnualizedPct: number | null;
  correlationToBenchmark: number | null;
  trackingErrorPct: number | null;
  informationRatio: number | null;
  avgExposurePct: number;
  rollingVolatility: { date: string; vol21Pct: number; vol63Pct: number | null }[];
  drawdownSeries: { date: string; drawdownPct: number }[];
  returnHistogram: { binLabel: string; count: number; midpointPct: number }[];
  warnings: string[];
}

export type ProxyFactorId =
  | 'momentum'
  | 'low_volatility'
  | 'trend_strength'
  | 'volume_strength'
  | 'mean_reversion';

export interface FactorAssetScore {
  datasetId: string;
  symbol: string;
  name: string;
  scores: Record<ProxyFactorId, number>;
  compositeScore: number;
  rank: number;
}

export interface FactorResearchResult {
  asOfDate: string;
  overlappingDays: number;
  assetScores: FactorAssetScore[];
  factorPerformance: {
    factorId: ProxyFactorId;
    label: string;
    description: string;
    annualizedReturnPct: number;
    annualizedVolPct: number;
    sharpeRatio: number;
    maxDrawdownPct: number;
  }[];
  rollingFactorCurves: {
    date: string;
    momentum: number;
    low_volatility: number;
    trend_strength: number;
    volume_strength: number;
    mean_reversion: number;
  }[];
  factorCorrelationMatrix: {
    factors: ProxyFactorId[];
    matrix: number[][];
  };
  warnings: string[];
}

export type MarketRegimeLabel =
  | 'Trending'
  | 'Sideways'
  | 'High Volatility'
  | 'Low Volatility';

export interface RegimeBarPoint {
  date: string;
  close: number;
  regime: MarketRegimeLabel;
  trendScore: number;
  annualizedVolPct: number;
  assetReturnPct: number;
  strategyReturnPct: number | null;
}

export interface RegimeSummaryStat {
  regime: MarketRegimeLabel;
  barCount: number;
  sharePct: number;
  episodeCount: number;
  avgEpisodeDurationBars: number;
  assetAnnualizedReturnPct: number;
  assetAnnualizedVolPct: number;
  strategyAnnualizedReturnPct: number | null;
  strategyWinRatePct: number | null;
  strategySharpe: number | null;
}

export interface RegimeAnalysisResult {
  datasetName: string;
  strategyName: string | null;
  points: RegimeBarPoint[];
  summaries: RegimeSummaryStat[];
  rulesDescription: string;
  warnings: string[];
}

export interface CorrelationPair {
  idA: string;
  nameA: string;
  idB: string;
  nameB: string;
  correlation: number;
  overlapDays: number;
}

export interface CorrelationMatrixResult {
  lookbackLabel: string;
  seriesIds: string[];
  seriesNames: string[];
  seriesTypes: ('asset' | 'strategy')[];
  matrix: number[][];
  overlapCounts: number[][];
  highCorrelationPairs: CorrelationPair[];
  warnings: string[];
}

export interface ResearchProject {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  activeDatasetId: string;
  activeStrategyId: string;
  benchmarkDatasetId: string;
}

export interface ActivityLogItem {
  id: string;
  timestamp: string;
  category: 'dataset' | 'backtest' | 'strategy' | 'analysis' | 'project';
  title: string;
  detail: string;
  severity: 'info' | 'success' | 'warning';
}

export interface AppSettings {
  researcherName: string;
  researcherRole: string;
  defaultAnnualizationDays: number;
  defaultRiskFreeRatePct: number;
  defaultFeeBps: number;
  defaultSlippageBps: number;
  defaultInitialCapital: number;
  confirmBeforeDelete: boolean;
}
