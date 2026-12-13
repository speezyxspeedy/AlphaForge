import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatPct,
  MetricCell,
  PageHeader,
  Panel,
  ResearchDisclaimer,
  selectClass,
  WarningNotice,
} from '../components/ui/Primitives';
import { calculateSimpleReturns } from '../quant/metrics';
import { computeRiskAnalytics } from '../quant/riskAnalytics';
import {
  getActiveBacktest,
  getActiveDataset,
  getActiveProject,
  useAlphaForgeStore,
} from '../store/useAlphaForgeStore';

export function RiskAnalyticsPage() {
  const state = useAlphaForgeStore();
  const activeBacktest = getActiveBacktest(state);
  const activeDataset = getActiveDataset(state);
  const activeProject = getActiveProject(state);

  const [sourceMode, setSourceMode] = useState<'backtest' | 'dataset'>(
    activeBacktest ? 'backtest' : 'dataset'
  );
  const [benchmarkId, setBenchmarkId] = useState<string>(
    activeProject?.benchmarkDatasetId ?? state.datasets[0]?.id ?? ''
  );

  const effectiveMode = sourceMode === 'backtest' && activeBacktest ? 'backtest' : 'dataset';
  const benchmarkDataset = state.datasets.find((d) => d.id === benchmarkId) ?? null;

  const risk = useMemo(() => {
    const benchPts = benchmarkDataset
      ? benchmarkDataset.bars.slice(1).map((b, i) => ({
          date: b.date,
          dailyReturn:
            benchmarkDataset.bars[i].close > 0
              ? (b.close - benchmarkDataset.bars[i].close) / benchmarkDataset.bars[i].close
              : 0,
        }))
      : null;

    if (effectiveMode === 'backtest' && activeBacktest) {
      return computeRiskAnalytics({
        name: `${activeBacktest.strategyName} (${activeBacktest.datasetName})`,
        points: activeBacktest.equityCurve.map((p) => ({
          date: p.date,
          equity: p.equity,
          dailyReturn: p.dailyReturn,
          exposure: p.exposure,
        })),
        benchmarkName: benchmarkDataset?.symbol ?? null,
        benchmarkPoints: benchPts,
        riskFreeRatePct: state.settings.defaultRiskFreeRatePct,
        annualizationDays: state.settings.defaultAnnualizationDays,
      });
    }

    const closes = activeDataset.bars.map((b) => b.close);
    const rets = [0, ...calculateSimpleReturns(closes)];
    return computeRiskAnalytics({
      name: `${activeDataset.name} (Buy & Hold)`,
      points: activeDataset.bars.map((b, i) => ({
        date: b.date,
        equity: b.close,
        dailyReturn: rets[i],
        exposure: 1,
      })),
      benchmarkName: benchmarkDataset?.symbol ?? null,
      benchmarkPoints: benchPts,
      riskFreeRatePct: state.settings.defaultRiskFreeRatePct,
      annualizationDays: state.settings.defaultAnnualizationDays,
    });
  }, [
    effectiveMode,
    activeBacktest,
    activeDataset,
    benchmarkDataset,
    state.settings.defaultRiskFreeRatePct,
    state.settings.defaultAnnualizationDays,
  ]);

  const rollingChart = useMemo(() => {
    const r = risk.rollingVolatility;
    const step = r.length > 320 ? Math.ceil(r.length / 320) : 1;
    return r.filter((_, i) => i % step === 0 || i === r.length - 1);
  }, [risk.rollingVolatility]);

  const ddChart = useMemo(() => {
    const d = risk.drawdownSeries;
    const step = d.length > 320 ? Math.ceil(d.length / 320) : 1;
    return d.filter((_, i) => i % step === 0 || i === d.length - 1);
  }, [risk.drawdownSeries]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Risk Analytics"
        subtitle="Tail risk, drawdown duration, volatility term structure, Value at Risk (Historical & Parametric), Conditional VaR, and benchmark factor exposure."
        meta={[
          risk.sourceName,
          `${risk.observationCount} Daily Returns`,
          `Benchmark: ${risk.benchmarkName ?? 'None'}`,
        ]}
        actions={
          <>
            <select
              value={effectiveMode}
              onChange={(e) => setSourceMode(e.target.value as 'backtest' | 'dataset')}
              className={selectClass}
              aria-label="Select risk analysis target"
            >
              <option value="dataset">Dataset: {activeDataset.symbol}</option>
              <option value="backtest" disabled={!activeBacktest}>
                {activeBacktest ? `Backtest: ${activeBacktest.strategyName}` : 'Backtest (None run)'}
              </option>
            </select>
            <select
              value={benchmarkId}
              onChange={(e) => setBenchmarkId(e.target.value)}
              className={selectClass}
              aria-label="Select benchmark dataset"
            >
              {state.datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  Benchmark: {d.symbol}
                </option>
              ))}
            </select>
          </>
        }
      />

      <WarningNotice messages={risk.warnings} />

      {/* Core Risk Metrics with Tooltips */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <MetricCell
          label="Annualized Volatility"
          value={`${risk.annualizedVolatilityPct.toFixed(2)}%`}
          sublabel={`Downside Dev: ${risk.downsideDeviationPct.toFixed(2)}%`}
          tooltip={`Sample standard deviation of daily returns scaled by √${state.settings.defaultAnnualizationDays}.`}
        />
        <MetricCell
          label="Max Drawdown"
          value={`-${risk.maxDrawdownPct.toFixed(2)}%`}
          tone="negative"
          sublabel={`Max duration: ${risk.maxDrawdownDurationBars} bars`}
          tooltip="Largest historical peak-to-trough decline. Duration counts maximum consecutive trading bars spent below a prior high-water mark."
        />
        <MetricCell
          label="Historical VaR (95%)"
          value={`-${risk.historicalVar95Pct.toFixed(2)}%`}
          tone="warning"
          sublabel={`99% VaR: -${risk.historicalVar99Pct.toFixed(2)}%`}
          tooltip="Empirical 5th percentile daily return loss (1-day horizon) computed directly from sorted historical returns without normality assumptions."
        />
        <MetricCell
          label="Parametric VaR (95%)"
          value={`-${risk.parametricVar95Pct.toFixed(2)}%`}
          tone="warning"
          sublabel={`99% VaR: -${risk.parametricVar99Pct.toFixed(2)}%`}
          tooltip="Gaussian 1-day VaR assuming normal returns: -(μ - 1.645σ). Compare against Historical VaR when excess kurtosis is elevated."
        />
        <MetricCell
          label="CVaR / Expected Shortfall (95%)"
          value={`-${risk.cvar95Pct.toFixed(2)}%`}
          tone="negative"
          sublabel={`99% CVaR: -${risk.cvar99Pct.toFixed(2)}%`}
          tooltip="Average daily loss conditional on returns falling in the worst 5% tail — captures tail severity beyond the VaR threshold."
        />
        <MetricCell
          label="Sharpe / Sortino"
          value={`${risk.sharpeRatio.toFixed(2)} / ${risk.sortinoRatio.toFixed(2)}`}
          tone={risk.sharpeRatio >= 1 ? 'positive' : 'neutral'}
          sublabel={`Calmar: ${risk.calmarRatio.toFixed(2)}`}
          tooltip={`Risk-adjusted return ratios using Rf = ${state.settings.defaultRiskFreeRatePct}% and ${state.settings.defaultAnnualizationDays} trading days/year.`}
        />
      </div>

      {/* Benchmark & Higher Moments Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <MetricCell
          label={`Beta vs ${risk.benchmarkName ?? 'BM'}`}
          value={risk.beta !== null ? risk.beta.toFixed(3) : 'N/A'}
          sublabel={`Corr: ${risk.correlationToBenchmark !== null ? risk.correlationToBenchmark.toFixed(3) : 'N/A'}`}
          tooltip="Slope of linear regression of daily returns against benchmark daily returns: Cov(Rp, Rb) / Var(Rb)."
        />
        <MetricCell
          label="Jensen's Alpha (Ann.)"
          value={risk.alphaAnnualizedPct !== null ? formatPct(risk.alphaAnnualizedPct) : 'N/A'}
          tone={
            risk.alphaAnnualizedPct !== null && risk.alphaAnnualizedPct > 0
              ? 'positive'
              : risk.alphaAnnualizedPct !== null && risk.alphaAnnualizedPct < 0
              ? 'negative'
              : 'neutral'
          }
          tooltip="Annualized excess return above CAPM expectation: Rp - [Rf + β(Rb - Rf)]."
        />
        <MetricCell
          label="Tracking Error (Ann.)"
          value={risk.trackingErrorPct !== null ? `${risk.trackingErrorPct.toFixed(2)}%` : 'N/A'}
          sublabel={`Info Ratio: ${risk.informationRatio !== null ? risk.informationRatio.toFixed(2) : 'N/A'}`}
          tooltip="Annualized standard deviation of active return differences (Rp - Rb)."
        />
        <MetricCell
          label="Return Skewness"
          value={risk.skewness.toFixed(2)}
          tone={risk.skewness < -0.5 ? 'warning' : 'neutral'}
          sublabel="Negative = left-tail bias"
          tooltip="Third standardized moment of daily returns. Negative skewness indicates more extreme downside outliers than upside."
        />
        <MetricCell
          label="Excess Kurtosis"
          value={risk.excessKurtosis.toFixed(2)}
          tone={risk.excessKurtosis > 3 ? 'warning' : 'neutral'}
          sublabel="Normal distribution = 0"
          tooltip="Measures tail heaviness relative to a Gaussian distribution. Positive values indicate fat tails."
        />
        <MetricCell
          label="Avg Market Exposure"
          value={`${risk.avgExposurePct.toFixed(1)}%`}
          sublabel={`Current DD: -${risk.currentDrawdownPct.toFixed(2)}%`}
        />
      </div>

      {/* Charts: Rolling Volatility + Drawdown Profile */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Panel
          title="Rolling Annualized Volatility (21-Day vs 63-Day)"
          subtitle="Tracks volatility regime expansion and clustering across historical dates."
          className="xl:col-span-7"
        >
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rollingChart} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  minTickGap={45}
                />
                <YAxis
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  tickFormatter={(v) => `${v}%`}
                  width={44}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#141B26',
                    borderColor: '#2D3B52',
                    borderRadius: 6,
                    fontSize: 12,
                    fontFamily: 'IBM Plex Mono',
                  }}
                  formatter={(v) => [`${Number(v).toFixed(2)}%`]}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="vol21Pct" name="21D Vol %" stroke="#3B82F6" strokeWidth={1.75} dot={false} />
                <Line type="monotone" dataKey="vol63Pct" name="63D Vol %" stroke="#F59E0B" strokeWidth={1.75} dot={false} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Daily Return Distribution (%)"
          subtitle="Empirical frequency histogram illustrating skewness and tail outliers."
          className="xl:col-span-5"
        >
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={risk.returnHistogram} margin={{ top: 8, right: 10, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="binLabel"
                  tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                  interval={3}
                />
                <YAxis
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  width={36}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#141B26',
                    borderColor: '#2D3B52',
                    borderRadius: 6,
                    fontSize: 12,
                    fontFamily: 'IBM Plex Mono',
                  }}
                />
                <Bar dataKey="count" name="Trading Days" fill="#3B82F6" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel
        title="Historical Underwater Drawdown Profile (%)"
        subtitle={`Longest underwater episode: ${risk.maxDrawdownDurationBars} trading bars`}
      >
        <div className="h-[230px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={ddChart} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
              <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                minTickGap={45}
              />
              <YAxis
                tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                tickFormatter={(v) => `${v}%`}
                width={44}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#141B26',
                  borderColor: '#2D3B52',
                  borderRadius: 6,
                  fontSize: 12,
                  fontFamily: 'IBM Plex Mono',
                }}
                formatter={(v) => [`${Number(v).toFixed(2)}%`, 'Drawdown']}
              />
              <Area
                type="monotone"
                dataKey="drawdownPct"
                stroke="#EF4444"
                fill="#EF4444"
                fillOpacity={0.18}
                strokeWidth={1.5}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <ResearchDisclaimer compact />
    </div>
  );
}
