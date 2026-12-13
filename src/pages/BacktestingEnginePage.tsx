import React, { useMemo } from 'react';
import { Layers, ListOrdered, Play, ShieldCheck } from 'lucide-react';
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
import { CandlestickChart } from '../components/charts/CandlestickChart';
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
  selectClass,
  WarningNotice,
} from '../components/ui/Primitives';
import {
  getActiveBacktest,
  getActiveDataset,
  getActiveStrategy,
  useAlphaForgeStore,
} from '../store/useAlphaForgeStore';

export function BacktestingEnginePage() {
  const state = useAlphaForgeStore();
  const activeDataset = getActiveDataset(state);
  const activeStrategy = getActiveStrategy(state);
  const activeBacktest = getActiveBacktest(state);

  const matchingDataset = useMemo(
    () => state.datasets.find((d) => d.id === activeBacktest?.datasetId) ?? activeDataset,
    [state.datasets, activeBacktest, activeDataset]
  );

  const sameDatasetRuns = useMemo(() => {
    if (!activeDataset) return [];
    return state.backtests.filter((b) => b.datasetId === activeDataset.id);
  }, [state.backtests, activeDataset]);

  // Downsample equity chart points cleanly for crisp rendering when > 400 bars
  const chartSeries = useMemo(() => {
    if (!activeBacktest) return [];
    const pts = activeBacktest.equityCurve;
    const step = pts.length > 350 ? Math.ceil(pts.length / 350) : 1;
    return pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  }, [activeBacktest]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Backtesting Engine"
        subtitle="Chronological historical simulation with strict no-look-ahead fill ordering, intrabar stop/target evaluation, fees, and slippage."
        meta={[
          `Dataset: ${activeDataset?.symbol} (${activeDataset?.source === 'sample' ? 'Sample' : 'Imported'})`,
          `Strategy: ${activeStrategy?.name}`,
        ]}
        actions={
          <>
            <select
              value={activeDataset?.id}
              onChange={(e) => state.setActiveDataset(e.target.value)}
              className={selectClass}
              aria-label="Select dataset for backtest"
            >
              {state.datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.symbol} ({d.source === 'sample' ? 'Sample' : 'CSV'})
                </option>
              ))}
            </select>
            <select
              value={activeStrategy?.id}
              onChange={(e) => state.setActiveStrategy(e.target.value)}
              className={selectClass}
              aria-label="Select strategy for backtest"
            >
              {state.strategies.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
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

      {!activeBacktest ? (
        <EmptyState
          icon={<Play className="w-5 h-5" />}
          title="No Backtest Executed Yet"
          description="Select a dataset and strategy above, then run a chronological simulation to compute realized equity, drawdown, trade logs, and risk-adjusted performance."
          action={
            <>
              <button
                type="button"
                onClick={() => state.executeBacktest(activeStrategy.id, activeDataset.id)}
                className={primaryBtnClass}
              >
                <Play className="w-3.5 h-3.5" />
                <span>Run {activeStrategy?.name}</span>
              </button>
              <button
                type="button"
                onClick={() => state.executeBatchBacktest(activeDataset.id)}
                className={secondaryBtnClass}
              >
                <span>Benchmark All {state.strategies.length} Strategies</span>
              </button>
            </>
          }
        />
      ) : (
        <>
          <WarningNotice messages={activeBacktest.warnings} />

          {/* Active Run Banner + Assumptions */}
          <div className="bg-[#0F141D] border border-[#1E293B] rounded-lg px-5 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-slate-300">
              <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
              <span className="font-semibold text-slate-100">{activeBacktest.strategyName}</span>
              <span className="text-slate-600">·</span>
              <span>{activeBacktest.datasetName}</span>
              <span className="text-slate-600">·</span>
              <span className="font-mono text-slate-400">
                {activeBacktest.assumptions.executionModel === 'next_open'
                  ? 'Next-Bar Open Fill (Zero Look-Ahead)'
                  : 'Same-Bar Close Fill'}
              </span>
              <span className="text-slate-600">·</span>
              <span className="font-mono text-slate-400">
                Fees {activeBacktest.assumptions.feeBps}bps / Slip {activeBacktest.assumptions.slippageBps}bps / Warmup {activeBacktest.assumptions.warmupBars}d
              </span>
            </div>
            <button
              type="button"
              onClick={() => state.setActivePage('trade-explorer')}
              className="text-blue-400 hover:text-blue-300 font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ListOrdered className="w-3.5 h-3.5" />
              <span>Inspect {activeBacktest.metrics.totalTrades} Trades</span>
            </button>
          </div>

          {/* 12 Core Institutional Performance Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <MetricCell
              label="Total Return"
              value={formatPct(activeBacktest.metrics.totalReturnPct)}
              tone={activeBacktest.metrics.totalReturnPct >= 0 ? 'positive' : 'negative'}
              sublabel={`Buy & Hold: ${formatPct(activeBacktest.metrics.benchmarkTotalReturnPct)}`}
            />
            <MetricCell
              label="CAGR"
              value={formatPct(activeBacktest.metrics.cagrPct)}
              tone={activeBacktest.metrics.cagrPct >= 0 ? 'positive' : 'negative'}
              sublabel={`Ann. Mean: ${formatPct(activeBacktest.metrics.annualizedReturnPct)}`}
              tooltip={`Compound Annual Growth Rate computed over ${activeBacktest.metrics.tradingDays} trading days using ${activeBacktest.assumptions.annualizationDays} trading days/year.`}
            />
            <MetricCell
              label="Sharpe Ratio"
              value={activeBacktest.metrics.sharpeRatio.toFixed(2)}
              tone={
                activeBacktest.metrics.sharpeRatio >= 1
                  ? 'positive'
                  : activeBacktest.metrics.sharpeRatio < 0
                  ? 'negative'
                  : 'neutral'
              }
              sublabel={`Rf = ${activeBacktest.assumptions.riskFreeRatePct}%`}
              tooltip="Annualized excess return over risk-free rate divided by annualized daily return standard deviation."
            />
            <MetricCell
              label="Sortino Ratio"
              value={activeBacktest.metrics.sortinoRatio.toFixed(2)}
              tone={activeBacktest.metrics.sortinoRatio >= 1 ? 'positive' : 'neutral'}
              sublabel={`Calmar: ${activeBacktest.metrics.calmarRatio.toFixed(2)}`}
              tooltip="Annualized excess return divided by downside semi-deviation below the daily risk-free hurdle."
            />
            <MetricCell
              label="Max Drawdown"
              value={`-${activeBacktest.metrics.maxDrawdownPct.toFixed(2)}%`}
              tone="negative"
              sublabel={`Max underwater: ${activeBacktest.metrics.maxDrawdownDurationBars} bars`}
            />
            <MetricCell
              label="Final Equity"
              value={formatCurrency(activeBacktest.metrics.finalEquity)}
              sublabel={`Start: ${formatCurrency(activeBacktest.metrics.initialCapital)}`}
            />
            <MetricCell
              label="Win Rate"
              value={`${activeBacktest.metrics.winRatePct.toFixed(1)}%`}
              sublabel={`${activeBacktest.metrics.winningTrades}W / ${activeBacktest.metrics.losingTrades}L`}
            />
            <MetricCell
              label="Profit Factor"
              value={activeBacktest.metrics.profitFactor.toFixed(2)}
              tone={activeBacktest.metrics.profitFactor >= 1.3 ? 'positive' : 'neutral'}
              sublabel={`Expectancy: ${formatCurrency(activeBacktest.metrics.expectancy, 0)}`}
            />
            <MetricCell
              label="Avg Winning Trade"
              value={formatCurrency(activeBacktest.metrics.avgWin, 0)}
              tone="positive"
              sublabel={formatPct(activeBacktest.metrics.avgWinPct)}
            />
            <MetricCell
              label="Avg Losing Trade"
              value={formatCurrency(activeBacktest.metrics.avgLoss, 0)}
              tone="negative"
              sublabel={formatPct(activeBacktest.metrics.avgLossPct, false)}
            />
            <MetricCell
              label="Total Trades"
              value={String(activeBacktest.metrics.totalTrades)}
              sublabel={`Fees + Slip: ${formatCurrency(
                activeBacktest.metrics.totalFeesPaid + activeBacktest.metrics.totalSlippagePaid,
                0
              )}`}
            />
            <MetricCell
              label="Market Exposure"
              value={`${activeBacktest.metrics.exposurePct.toFixed(1)}%`}
              sublabel={`Ann. Vol: ${activeBacktest.metrics.annualizedVolatilityPct.toFixed(1)}%`}
            />
          </div>

          {/* Equity Curve vs Buy & Hold + Drawdown */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <Panel
              title="Portfolio Equity Curve vs Buy-and-Hold Benchmark"
              subtitle="Net of commissions and adverse slippage. Benchmark assumes frictionless full-period hold."
              className="xl:col-span-8"
            >
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartSeries} margin={{ top: 8, right: 12, left: 6, bottom: 4 }}>
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                      tickLine={false}
                      axisLine={{ stroke: '#1E293B' }}
                      minTickGap={45}
                    />
                    <YAxis
                      tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                      tickLine={false}
                      axisLine={false}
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
                    <Line
                      type="monotone"
                      dataKey="equity"
                      stroke="#3B82F6"
                      strokeWidth={2}
                      dot={false}
                      name="equity"
                    />
                    <Line
                      type="monotone"
                      dataKey="benchmarkEquity"
                      stroke="#64748B"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      dot={false}
                      name="benchmarkEquity"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel
              title="Underwater Drawdown (%)"
              subtitle="Peak-to-trough decline from running high-water mark."
              className="xl:col-span-4"
            >
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartSeries} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                      tickLine={false}
                      axisLine={{ stroke: '#1E293B' }}
                      minTickGap={55}
                    />
                    <YAxis
                      tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => `${Number(v).toFixed(0)}%`}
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

          {/* Price Chart with Simulated Entry/Exit Markers */}
          {matchingDataset && (
            <Panel
              title={`${matchingDataset.symbol} Price Series & Simulated Trade Executions`}
              subtitle="Markers show actual fill timestamps (Entry arrow, Exit circle) under the selected execution model."
            >
              <CandlestickChart
                bars={matchingDataset.bars}
                trades={activeBacktest.trades}
                showSMA
                height={340}
              />
            </Panel>
          )}

          {/* Multi-Strategy Comparison Table */}
          {sameDatasetRuns.length > 1 && (
            <Panel
              title={`Strategy Performance Comparison — ${activeDataset?.symbol}`}
              subtitle="Click any completed simulation row to inspect its equity curve and trade ledger."
              noPadding
            >
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#1E293B] bg-[#0C1018] text-slate-400">
                      <th className="text-left font-medium px-4 py-2.5">Strategy</th>
                      <th className="text-right font-medium px-4 py-2.5">Total Return</th>
                      <th className="text-right font-medium px-4 py-2.5">CAGR</th>
                      <th className="text-right font-medium px-4 py-2.5">Sharpe</th>
                      <th className="text-right font-medium px-4 py-2.5">Sortino</th>
                      <th className="text-right font-medium px-4 py-2.5">Max DD</th>
                      <th className="text-right font-medium px-4 py-2.5">Win Rate</th>
                      <th className="text-right font-medium px-4 py-2.5">Profit Factor</th>
                      <th className="text-right font-medium px-4 py-2.5">Trades</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B]/60 font-mono tabular-nums">
                    {sameDatasetRuns.map((run) => {
                      const isCur = run.id === activeBacktest.id;
                      return (
                        <tr
                          key={run.id}
                          onClick={() => state.setActiveBacktestId(run.id)}
                          className={`cursor-pointer transition-colors ${
                            isCur ? 'bg-blue-600/10' : 'hover:bg-[#141B26]'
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
                          <td className="px-4 py-2.5 text-right text-slate-300">
                            {run.metrics.sortinoRatio.toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-rose-400">
                            -{run.metrics.maxDrawdownPct.toFixed(2)}%
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-300">
                            {run.metrics.winRatePct.toFixed(1)}%
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-300">
                            {run.metrics.profitFactor.toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-400">
                            {run.metrics.totalTrades}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {/* Documented Simulation Assumptions */}
          <Panel title="Documented Simulation & Execution Assumptions">
            <dl className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <dt className="text-slate-400 font-medium">Look-Ahead Bias Prevention</dt>
                <dd className="text-slate-200 mt-1 leading-relaxed">
                  {activeBacktest.assumptions.lookAheadProtection}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400 font-medium">Missing Data & Calendar Gaps</dt>
                <dd className="text-slate-200 mt-1 leading-relaxed">
                  {activeBacktest.assumptions.missingDataPolicy}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400 font-medium">Transaction Cost Model</dt>
                <dd className="text-slate-200 mt-1 leading-relaxed">
                  Commission of {activeBacktest.assumptions.feeBps} bps per side plus{' '}
                  {activeBacktest.assumptions.slippageBps} bps adverse execution slippage applied to
                  both entry and exit fills. Total drag: {formatCurrency(activeBacktest.metrics.totalFeesPaid + activeBacktest.metrics.totalSlippagePaid, 2)}.
                </dd>
              </div>
              <div>
                <dt className="text-slate-400 font-medium">Annualization & Risk-Free Benchmark</dt>
                <dd className="text-slate-200 mt-1 leading-relaxed">
                  Annualized return, CAGR, volatility, Sharpe, and Sortino assume{' '}
                  {activeBacktest.assumptions.annualizationDays} trading days per year and a{' '}
                  {activeBacktest.assumptions.riskFreeRatePct}% annual risk-free rate.
                </dd>
              </div>
            </dl>
          </Panel>
        </>
      )}

      <ResearchDisclaimer compact />
    </div>
  );
}
