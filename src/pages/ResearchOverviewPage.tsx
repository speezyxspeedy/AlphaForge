import React, { useMemo } from 'react';
import {
  ArrowRight,
  Database,
  Layers,
  Play,
  Sliders,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  EmptyState,
  formatCurrency,
  formatPct,
  MetricCell,
  PageHeader,
  Panel,
  primaryBtnClass,
  ResearchDisclaimer,
  secondaryBtnClass,
} from '../components/ui/Primitives';
import { computeRiskAnalytics } from '../quant/riskAnalytics';
import {
  getActiveBacktest,
  getActiveDataset,
  getActiveProject,
  getActiveStrategy,
  useAlphaForgeStore,
} from '../store/useAlphaForgeStore';

export function ResearchOverviewPage() {
  const state = useAlphaForgeStore();
  const activeProject = getActiveProject(state);
  const activeDataset = getActiveDataset(state);
  const activeStrategy = getActiveStrategy(state);
  const activeBacktest = getActiveBacktest(state);

  const riskSummary = useMemo(() => {
    if (!activeBacktest) return null;
    const bm = state.datasets.find((d) => d.id === activeProject?.benchmarkDatasetId) ?? null;
    const benchPts = bm
      ? bm.bars.slice(1).map((b, i) => ({
          date: b.date,
          dailyReturn: bm.bars[i].close > 0 ? (b.close - bm.bars[i].close) / bm.bars[i].close : 0,
        }))
      : null;

    return computeRiskAnalytics({
      name: activeBacktest.strategyName,
      points: activeBacktest.equityCurve.map((p) => ({
        date: p.date,
        equity: p.equity,
        dailyReturn: p.dailyReturn,
        exposure: p.exposure,
      })),
      benchmarkName: bm?.symbol ?? null,
      benchmarkPoints: benchPts,
      riskFreeRatePct: state.settings.defaultRiskFreeRatePct,
      annualizationDays: state.settings.defaultAnnualizationDays,
    });
  }, [activeBacktest, state.datasets, activeProject, state.settings]);

  const downsampledCurve = useMemo(() => {
    if (!activeBacktest) return [];
    const pts = activeBacktest.equityCurve;
    const step = pts.length > 260 ? Math.ceil(pts.length / 260) : 1;
    return pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  }, [activeBacktest]);

  const comparisonRuns = useMemo(
    () => state.backtests.filter((b) => b.datasetId === activeDataset?.id),
    [state.backtests, activeDataset]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Research Overview"
        subtitle={activeProject.description}
        meta={[
          `Active Dataset: ${activeDataset.symbol} (${activeDataset.source === 'sample' ? 'Sample Data' : 'Imported CSV'})`,
          `Strategy: ${activeStrategy.name}`,
          activeBacktest
            ? `Last Backtest: ${new Date(activeBacktest.runAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
            : 'No Backtest Run Yet',
        ]}
        actions={
          <>
            <button
              type="button"
              onClick={() => state.setActivePage('datasets')}
              className={secondaryBtnClass}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Datasets</span>
            </button>
            <button
              type="button"
              onClick={() => state.executeBatchBacktest(activeDataset.id)}
              className={secondaryBtnClass}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Benchmark All ({state.strategies.length})</span>
            </button>
            <button
              type="button"
              onClick={() => state.executeBacktest(activeStrategy.id, activeDataset.id)}
              className={primaryBtnClass}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run Backtest</span>
            </button>
          </>
        }
      />

      {/* Top Workspace Status & Dataset Quality Indicators */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricCell
          label="Active Historical Dataset"
          value={activeDataset.symbol}
          sublabel={`${activeDataset.barCount.toLocaleString()} bars · ${activeDataset.startDate} to ${activeDataset.endDate}`}
        />
        <MetricCell
          label="Dataset Quality Score"
          value={`${activeDataset.quality.completenessPct.toFixed(1)}%`}
          tone={activeDataset.quality.completenessPct >= 99 ? 'positive' : 'warning'}
          sublabel={`${activeDataset.quality.droppedRows} dropped · ${activeDataset.quality.dateGapsDetected} gaps · ${activeDataset.source === 'sample' ? 'Sample' : 'CSV'}`}
        />
        <MetricCell
          label="Selected Strategy"
          value={activeStrategy.direction === 'long_short' ? 'Long / Short' : 'Long-Only'}
          sublabel={`${activeStrategy.name} · ${activeStrategy.feeBps + activeStrategy.slippageBps}bps total cost`}
        />
        <MetricCell
          label="Last Backtest Status"
          value={
            activeBacktest
              ? formatPct(activeBacktest.metrics.totalReturnPct)
              : 'Pending Run'
          }
          tone={
            !activeBacktest
              ? 'neutral'
              : activeBacktest.metrics.totalReturnPct >= 0
              ? 'positive'
              : 'negative'
          }
          sublabel={
            activeBacktest
              ? `Sharpe ${activeBacktest.metrics.sharpeRatio.toFixed(2)} · Max DD -${activeBacktest.metrics.maxDrawdownPct.toFixed(2)}%`
              : 'Click Run Backtest to compute metrics'
          }
        />
      </div>

      {/* Empty State when no analysis has been executed vs Populated Analytics */}
      {!activeBacktest ? (
        <EmptyState
          icon={<Play className="w-5 h-5" />}
          title="Workspace Ready — No Backtest Executed Yet"
          description={`Select a strategy or import your own CSV dataset, then run a chronological simulation on ${activeDataset.symbol} (${activeDataset.barCount} bars) to populate equity curves, drawdowns, risk metrics, and trade diagnostics.`}
          action={
            <>
              <button
                type="button"
                onClick={() => state.executeBacktest(activeStrategy.id, activeDataset.id)}
                className={primaryBtnClass}
              >
                <Play className="w-3.5 h-3.5" />
                <span>Run {activeStrategy.name}</span>
              </button>
              <button
                type="button"
                onClick={() => state.executeBatchBacktest(activeDataset.id)}
                className={secondaryBtnClass}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Compare All {state.strategies.length} Templates</span>
              </button>
              <button
                type="button"
                onClick={() => state.setActivePage('strategy-lab')}
                className={secondaryBtnClass}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Configure Strategy</span>
              </button>
            </>
          }
        />
      ) : (
        <>
          {/* Equity Curve & Drawdown */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <Panel
              title={`Portfolio Equity Curve — ${activeBacktest.strategyName}`}
              subtitle={`${activeBacktest.datasetName} · Net of ${activeBacktest.assumptions.feeBps}bps fees & ${activeBacktest.assumptions.slippageBps}bps slippage`}
              className="xl:col-span-8"
              right={
                <button
                  type="button"
                  onClick={() => state.setActivePage('backtest')}
                  className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 cursor-pointer"
                >
                  <span>Full Engine</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              }
            >
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={downsampledCurve} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                      minTickGap={45}
                    />
                    <YAxis
                      tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                      tickFormatter={(v) => `$${(Number(v) / 1000).toFixed(0)}k`}
                      width={56}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141B26',
                        borderColor: '#2D3B52',
                        borderRadius: 6,
                        fontSize: 12,
                        fontFamily: 'IBM Plex Mono',
                      }}
                      formatter={(val, name) => [
                        formatCurrency(Number(val), 2),
                        name === 'equity' ? 'Strategy Equity' : 'Buy & Hold',
                      ]}
                    />
                    <Line type="monotone" dataKey="equity" stroke="#3B82F6" strokeWidth={2} dot={false} />
                    <Line
                      type="monotone"
                      dataKey="benchmarkEquity"
                      stroke="#64748B"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel
              title="Underwater Drawdown (%)"
              subtitle={`Max DD -${activeBacktest.metrics.maxDrawdownPct.toFixed(2)}% · Max Duration ${activeBacktest.metrics.maxDrawdownDurationBars} bars`}
              className="xl:col-span-4"
            >
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={downsampledCurve} margin={{ top: 8, right: 10, left: 0, bottom: 4 }}>
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                      minTickGap={55}
                    />
                    <YAxis
                      tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                      tickFormatter={(v) => `${v}%`}
                      width={42}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141B26',
                        borderColor: '#2D3B52',
                        borderRadius: 6,
                        fontSize: 12,
                        fontFamily: 'IBM Plex Mono',
                      }}
                      formatter={(val) => [`${Number(val).toFixed(2)}%`, 'Drawdown']}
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
          </div>

          {/* Risk Metric Summary */}
          {riskSummary && (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
              <MetricCell
                label="CAGR"
                value={formatPct(activeBacktest.metrics.cagrPct)}
                tone={activeBacktest.metrics.cagrPct >= 0 ? 'positive' : 'negative'}
              />
              <MetricCell
                label="Sharpe / Sortino"
                value={`${riskSummary.sharpeRatio.toFixed(2)} / ${riskSummary.sortinoRatio.toFixed(2)}`}
                tone={riskSummary.sharpeRatio >= 1 ? 'positive' : 'neutral'}
              />
              <MetricCell
                label="Annualized Vol"
                value={`${riskSummary.annualizedVolatilityPct.toFixed(2)}%`}
              />
              <MetricCell
                label="Historical VaR 95%"
                value={`-${riskSummary.historicalVar95Pct.toFixed(2)}%`}
                tone="warning"
                sublabel={`CVaR: -${riskSummary.cvar95Pct.toFixed(2)}%`}
              />
              <MetricCell
                label="Win Rate / PF"
                value={`${activeBacktest.metrics.winRatePct.toFixed(1)}% / ${activeBacktest.metrics.profitFactor.toFixed(2)}`}
                sublabel={`${activeBacktest.metrics.totalTrades} trades`}
              />
              <MetricCell
                label="Benchmark Beta"
                value={riskSummary.beta !== null ? riskSummary.beta.toFixed(3) : 'N/A'}
                sublabel={`Exposure: ${activeBacktest.metrics.exposurePct.toFixed(1)}%`}
              />
            </div>
          )}
        </>
      )}

      {/* Strategy Performance Comparison & Recent Research Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <Panel
          title={`Strategy Performance Comparison (${activeDataset.symbol})`}
          subtitle="Real calculated results from completed simulations on the active dataset."
          className="xl:col-span-8"
          noPadding
          right={
            <button
              type="button"
              onClick={() => state.executeBatchBacktest(activeDataset.id)}
              className={`${secondaryBtnClass} py-1 px-2.5 text-[11px]`}
            >
              Run All {state.strategies.length}
            </button>
          }
        >
          {comparisonRuns.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-slate-400">
              No strategies have been benchmarked on {activeDataset.symbol} yet. Click{' '}
              <span className="text-slate-200 font-medium">Run All {state.strategies.length}</span>{' '}
              to compare all configured strategies side-by-side.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-[#1E293B] bg-[#0C1018] text-slate-400 font-sans">
                    <th className="text-left font-medium px-4 py-2.5">Strategy</th>
                    <th className="text-right font-medium px-4 py-2.5">Total Return</th>
                    <th className="text-right font-medium px-4 py-2.5">CAGR</th>
                    <th className="text-right font-medium px-4 py-2.5">Sharpe</th>
                    <th className="text-right font-medium px-4 py-2.5">Max DD</th>
                    <th className="text-right font-medium px-4 py-2.5">Win Rate</th>
                    <th className="text-right font-medium px-4 py-2.5">Trades</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/60">
                  {comparisonRuns.map((run) => (
                    <tr
                      key={run.id}
                      onClick={() => state.setActiveBacktestId(run.id)}
                      className={`cursor-pointer transition-colors ${
                        run.id === activeBacktest?.id ? 'bg-blue-600/10' : 'hover:bg-[#141B26]'
                      }`}
                    >
                      <td className="px-4 py-2.5 font-sans font-medium text-slate-200">
                        {run.strategyName}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right ${
                          run.metrics.totalReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatPct(run.metrics.totalReturnPct)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-300">
                        {formatPct(run.metrics.cagrPct)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-200">
                        {run.metrics.sharpeRatio.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-rose-400">
                        -{run.metrics.maxDrawdownPct.toFixed(2)}%
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-300">
                        {run.metrics.winRatePct.toFixed(1)}%
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-400">
                        {run.metrics.totalTrades}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel
          title="Recent Research Activity"
          subtitle="Audit trail of imports, simulations, and validations."
          className="xl:col-span-4"
          noPadding
        >
          <div className="divide-y divide-[#1E293B]/70 max-h-[320px] overflow-y-auto">
            {state.activities.slice(0, 8).map((act) => (
              <div key={act.id} className="px-4 py-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-200 truncate">{act.title}</span>
                  <span className="font-mono text-[10px] text-slate-500 shrink-0">
                    {new Date(act.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{act.detail}</p>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <ResearchDisclaimer compact />
    </div>
  );
}
