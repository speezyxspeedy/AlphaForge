import React, { useMemo } from 'react';
import { Download, FileText, Play, Printer } from 'lucide-react';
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
  PageHeader,
  Panel,
  primaryBtnClass,
  ResearchDisclaimer,
  secondaryBtnClass,
  selectClass,
} from '../components/ui/Primitives';
import { downloadTextFile } from '../quant/csvParser';
import { computeRiskAnalytics } from '../quant/riskAnalytics';
import {
  getActiveBacktest,
  getActiveProject,
  useAlphaForgeStore,
} from '../store/useAlphaForgeStore';

export function ResearchReportsPage() {
  const state = useAlphaForgeStore();
  const activeBacktest = getActiveBacktest(state);
  const activeProject = getActiveProject(state);

  const strategy = useMemo(
    () => state.strategies.find((s) => s.id === activeBacktest?.strategyId) ?? null,
    [state.strategies, activeBacktest]
  );

  const dataset = useMemo(
    () => state.datasets.find((d) => d.id === activeBacktest?.datasetId) ?? null,
    [state.datasets, activeBacktest]
  );

  const riskMetrics = useMemo(() => {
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
      riskFreeRatePct: activeBacktest.assumptions.riskFreeRatePct,
      annualizationDays: activeBacktest.assumptions.annualizationDays,
    });
  }, [activeBacktest, state.datasets, activeProject]);

  const downsampledEquity = useMemo(() => {
    if (!activeBacktest) return [];
    const pts = activeBacktest.equityCurve;
    const step = pts.length > 280 ? Math.ceil(pts.length / 280) : 1;
    return pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  }, [activeBacktest]);

  const handleExportSummaryCsv = () => {
    if (!activeBacktest || !riskMetrics) return;
    const m = activeBacktest.metrics;
    const rows = [
      ['Metric', 'Value'],
      ['Project', activeProject.name],
      ['Strategy', activeBacktest.strategyName],
      ['Dataset', activeBacktest.datasetName],
      ['Dataset Origin', activeBacktest.datasetSource],
      ['Run Timestamp', activeBacktest.runAt],
      ['Execution Model', activeBacktest.assumptions.executionModel],
      ['Fee (bps)', String(activeBacktest.assumptions.feeBps)],
      ['Slippage (bps)', String(activeBacktest.assumptions.slippageBps)],
      ['Total Return (%)', String(m.totalReturnPct)],
      ['CAGR (%)', String(m.cagrPct)],
      ['Sharpe Ratio', String(m.sharpeRatio)],
      ['Sortino Ratio', String(m.sortinoRatio)],
      ['Max Drawdown (%)', String(-m.maxDrawdownPct)],
      ['Max DD Duration (bars)', String(m.maxDrawdownDurationBars)],
      ['Annualized Volatility (%)', String(m.annualizedVolatilityPct)],
      ['Historical VaR 95% (%)', String(-riskMetrics.historicalVar95Pct)],
      ['CVaR 95% (%)', String(-riskMetrics.cvar95Pct)],
      ['Win Rate (%)', String(m.winRatePct)],
      ['Profit Factor', String(m.profitFactor)],
      ['Total Trades', String(m.totalTrades)],
      ['Market Exposure (%)', String(m.exposurePct)],
      ['Final Equity ($)', String(m.finalEquity)],
    ];
    downloadTextFile(
      `alphaforge_report_${activeBacktest.strategyName.toLowerCase().replace(/\s+/g, '_')}.csv`,
      rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n')
    );
  };

  const handleExportEquityCsv = () => {
    if (!activeBacktest) return;
    const header = 'date,equity,cash,position_value,drawdown_pct,daily_return,benchmark_equity,exposure';
    const lines = activeBacktest.equityCurve.map((p) =>
      [
        p.date,
        p.equity,
        p.cash,
        p.positionValue,
        p.drawdownPct,
        p.dailyReturn.toFixed(6),
        p.benchmarkEquity,
        p.exposure.toFixed(4),
      ].join(',')
    );
    downloadTextFile(
      `alphaforge_equity_curve_${activeBacktest.strategyName.toLowerCase().replace(/\s+/g, '_')}.csv`,
      [header, ...lines].join('\n')
    );
  };

  return (
    <div className="space-y-5">
      <div className="no-print">
        <PageHeader
          title="Research Reports"
          subtitle="Generate audit-ready quantitative tear-sheets strictly from verified backtest, risk, and walk-forward calculations."
          meta={
            activeBacktest
              ? [activeProject.name, activeBacktest.strategyName, activeBacktest.datasetName]
              : ['No Calculated Backtest Available']
          }
          actions={
            activeBacktest && (
              <>
                {state.backtests.length > 1 && (
                  <select
                    value={activeBacktest.id}
                    onChange={(e) => state.setActiveBacktestId(e.target.value)}
                    className={selectClass}
                  >
                    {state.backtests.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.strategyName} ({b.datasetName.split(' ')[0]})
                      </option>
                    ))}
                  </select>
                )}
                <button type="button" onClick={handleExportSummaryCsv} className={secondaryBtnClass}>
                  <Download className="w-3.5 h-3.5" />
                  <span>Summary CSV</span>
                </button>
                <button type="button" onClick={handleExportEquityCsv} className={secondaryBtnClass}>
                  <Download className="w-3.5 h-3.5" />
                  <span>Equity Curve CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className={primaryBtnClass}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / Save PDF</span>
                </button>
              </>
            )
          }
        />
      </div>

      {!activeBacktest || !riskMetrics ? (
        <EmptyState
          icon={<FileText className="w-5 h-5" />}
          title="No Calculated Backtest Results for Report"
          description="AlphaForge never generates reports with fabricated numbers. Run a historical backtest first so every metric, chart, and trade table in this report reflects real calculations."
          action={
            <button
              type="button"
              onClick={() => state.executeBacktest()}
              className={primaryBtnClass}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run Backtest & Populate Report</span>
            </button>
          }
        />
      ) : (
        <div className="print-container space-y-5">
          {/* Tear-sheet Header */}
          <Panel>
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
              <div>
                <div className="text-xs text-slate-400 font-mono">
                  AlphaForge Quantitative Research Tear-Sheet · {new Date(activeBacktest.runAt).toLocaleString()}
                </div>
                <h2 className="text-xl font-bold text-slate-100 mt-1">
                  {activeBacktest.strategyName}
                </h2>
                <p className="text-xs text-slate-400 mt-1 max-w-2xl">
                  {strategy?.description ?? 'Systematic quantitative simulation.'}
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-300 space-y-1 md:text-right">
                <div>Project: {activeProject.name}</div>
                <div>Researcher: {state.settings.researcherName}</div>
                <div>
                  Dataset: {activeBacktest.datasetName} (
                  {activeBacktest.datasetSource === 'sample' ? 'Sample Simulation' : 'Imported CSV'})
                </div>
                {dataset && (
                  <div>
                    Range: {dataset.startDate} → {dataset.endDate} ({dataset.barCount} bars)
                  </div>
                )}
              </div>
            </div>
          </Panel>

          {/* Performance & Risk Metrics Summary Table */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Panel title="Calculated Performance Metrics" noPadding>
              <table className="w-full text-xs font-mono tabular-nums">
                <tbody className="divide-y divide-[#1E293B]/70">
                  {[
                    ['Total Return', formatPct(activeBacktest.metrics.totalReturnPct)],
                    ['Buy & Hold Benchmark Return', formatPct(activeBacktest.metrics.benchmarkTotalReturnPct)],
                    ['CAGR (Annualized)', formatPct(activeBacktest.metrics.cagrPct)],
                    ['Sharpe Ratio', activeBacktest.metrics.sharpeRatio.toFixed(2)],
                    ['Sortino Ratio', activeBacktest.metrics.sortinoRatio.toFixed(2)],
                    ['Calmar Ratio', activeBacktest.metrics.calmarRatio.toFixed(2)],
                    ['Initial Capital', formatCurrency(activeBacktest.metrics.initialCapital, 2)],
                    ['Final Equity', formatCurrency(activeBacktest.metrics.finalEquity, 2)],
                    ['Market Exposure', `${activeBacktest.metrics.exposurePct.toFixed(1)}%`],
                  ].map(([k, v]) => (
                    <tr key={k}>
                      <td className="px-4 py-2 font-sans text-slate-400">{k}</td>
                      <td className="px-4 py-2 text-right text-slate-100 font-medium">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>

            <Panel title="Calculated Risk & Trade Statistics" noPadding>
              <table className="w-full text-xs font-mono tabular-nums">
                <tbody className="divide-y divide-[#1E293B]/70">
                  {[
                    ['Maximum Drawdown', `-${activeBacktest.metrics.maxDrawdownPct.toFixed(2)}%`],
                    ['Max Drawdown Duration', `${activeBacktest.metrics.maxDrawdownDurationBars} bars`],
                    ['Annualized Volatility', `${riskMetrics.annualizedVolatilityPct.toFixed(2)}%`],
                    ['Historical VaR (95% / 99%)', `-${riskMetrics.historicalVar95Pct.toFixed(2)}% / -${riskMetrics.historicalVar99Pct.toFixed(2)}%`],
                    ['CVaR Expected Shortfall (95%)', `-${riskMetrics.cvar95Pct.toFixed(2)}%`],
                    ['Total Trades (Win / Loss)', `${activeBacktest.metrics.totalTrades} (${activeBacktest.metrics.winningTrades}W / ${activeBacktest.metrics.losingTrades}L)`],
                    ['Win Rate / Profit Factor', `${activeBacktest.metrics.winRatePct.toFixed(1)}% / ${activeBacktest.metrics.profitFactor.toFixed(2)}`],
                    ['Avg Win / Avg Loss', `${formatCurrency(activeBacktest.metrics.avgWin, 0)} / ${formatCurrency(activeBacktest.metrics.avgLoss, 0)}`],
                    ['Total Fees + Slippage', formatCurrency(activeBacktest.metrics.totalFeesPaid + activeBacktest.metrics.totalSlippagePaid, 2)],
                  ].map(([k, v]) => (
                    <tr key={k}>
                      <td className="px-4 py-2 font-sans text-slate-400">{k}</td>
                      <td className="px-4 py-2 text-right text-slate-100 font-medium">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </div>

          {/* Equity Curve & Drawdown Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Panel title="Equity Curve vs Buy-and-Hold">
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={downsampledEquity} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                      minTickGap={45}
                    />
                    <YAxis
                      tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                      tickFormatter={(v) => `$${(Number(v) / 1000).toFixed(0)}k`}
                      width={52}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141B26',
                        borderColor: '#2D3B52',
                        borderRadius: 6,
                        fontSize: 11,
                        fontFamily: 'IBM Plex Mono',
                      }}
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

            <Panel title="Underwater Drawdown (%)">
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={downsampledEquity} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                      minTickGap={45}
                    />
                    <YAxis
                      tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                      tickFormatter={(v) => `${v}%`}
                      width={42}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141B26',
                        borderColor: '#2D3B52',
                        borderRadius: 6,
                        fontSize: 11,
                        fontFamily: 'IBM Plex Mono',
                      }}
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

          {/* Walk-Forward Summary (Only included if actually run) */}
          {state.lastWalkForward && (
            <Panel
              title="Walk-Forward Validation Summary (Calculated)"
              subtitle={`${state.lastWalkForward.config.mode === 'rolling' ? 'Rolling' : 'Expanding'} windows · ${state.lastWalkForward.folds.length} out-of-sample folds`}
            >
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs font-mono tabular-nums">
                <div>
                  <div className="font-sans text-slate-400">Stitched OOS Return</div>
                  <div className="text-sm font-semibold text-slate-100 mt-0.5">
                    {formatPct(state.lastWalkForward.aggregateOosReturnPct)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-slate-400">Aggregate OOS Sharpe</div>
                  <div className="text-sm font-semibold text-slate-100 mt-0.5">
                    {state.lastWalkForward.aggregateOosSharpe.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-slate-400">Avg IS vs OOS Sharpe</div>
                  <div className="text-sm font-semibold text-slate-100 mt-0.5">
                    {state.lastWalkForward.avgInSampleSharpe.toFixed(2)} →{' '}
                    {state.lastWalkForward.avgOutOfSampleSharpe.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-slate-400">Walk-Forward Efficiency</div>
                  <div className="text-sm font-semibold text-slate-100 mt-0.5">
                    {(state.lastWalkForward.efficiencyRatio * 100).toFixed(0)}%
                  </div>
                </div>
              </div>
            </Panel>
          )}

          {/* Execution Assumptions */}
          <Panel title="Backtest Assumptions & Methodology Disclosures">
            <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4 leading-relaxed">
              <li>{activeBacktest.assumptions.lookAheadProtection}</li>
              <li>{activeBacktest.assumptions.missingDataPolicy}</li>
              <li>
                Transaction costs: {activeBacktest.assumptions.feeBps} bps commission per side +{' '}
                {activeBacktest.assumptions.slippageBps} bps adverse execution slippage.
              </li>
              <li>
                Annualization basis: {activeBacktest.assumptions.annualizationDays} trading days/year;
                risk-free rate {activeBacktest.assumptions.riskFreeRatePct}%.
              </li>
              <li>
                Indicator warmup consumed {activeBacktest.assumptions.warmupBars} initial bars before
                signal generation commenced.
              </li>
            </ul>
          </Panel>
        </div>
      )}

      <ResearchDisclaimer />
    </div>
  );
}
