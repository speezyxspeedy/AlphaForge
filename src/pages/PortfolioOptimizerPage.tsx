import React, { useMemo, useState } from 'react';
import { AlertCircle, Check } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  formatPct,
  inputClass,
  MetricCell,
  PageHeader,
  Panel,
  ResearchDisclaimer,
  secondaryBtnClass,
  WarningNotice,
} from '../components/ui/Primitives';
import { runPortfolioOptimization } from '../quant/portfolioOptimizer';
import { PortfolioOptimizationResult, ReturnSeriesInput } from '../quant/types';
import { useAlphaForgeStore } from '../store/useAlphaForgeStore';

export function PortfolioOptimizerPage() {
  const state = useAlphaForgeStore();

  // Combine all datasets + completed strategy backtests into selectable return series
  const availableSeries: ReturnSeriesInput[] = useMemo(() => {
    const assetSeries: ReturnSeriesInput[] = state.datasets.map((ds) => ({
      id: `asset:${ds.id}`,
      name: `${ds.symbol} (${ds.source === 'sample' ? 'Sample' : 'CSV'})`,
      type: 'asset',
      points: ds.bars.slice(1).map((b, i) => ({
        date: b.date,
        ret: ds.bars[i].close > 0 ? (b.close - ds.bars[i].close) / ds.bars[i].close : 0,
      })),
    }));

    const stratSeries: ReturnSeriesInput[] = state.backtests.map((bt) => ({
      id: `strat:${bt.id}`,
      name: `Strategy: ${bt.strategyName}`,
      type: 'strategy',
      points: bt.equityCurve.slice(1).map((p) => ({
        date: p.date,
        ret: p.dailyReturn,
      })),
    }));

    return [...assetSeries, ...stratSeries];
  }, [state.datasets, state.backtests]);

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    availableSeries.slice(0, Math.min(4, availableSeries.length)).map((s) => s.id)
  );
  const [method, setMethod] = useState<PortfolioOptimizationResult['method']>('max_sharpe');
  const [minWeightPct, setMinWeightPct] = useState(5);
  const [maxWeightPct, setMaxWeightPct] = useState(60);
  const [customWeightsPct, setCustomWeightsPct] = useState<Record<string, number>>({});

  const selectedSeries = useMemo(
    () => availableSeries.filter((s) => selectedIds.includes(s.id)),
    [availableSeries, selectedIds]
  );

  const toggleSeries = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // Ensure custom weights initialized cleanly for selected series
  const effectiveCustomWeightsDecimal = useMemo(() => {
    const out: Record<string, number> = {};
    const fallback = selectedSeries.length > 0 ? 100 / selectedSeries.length : 0;
    for (const s of selectedSeries) {
      out[s.id] = (customWeightsPct[s.id] ?? fallback) / 100;
    }
    return out;
  }, [selectedSeries, customWeightsPct]);

  const customWeightSumPct = useMemo(
    () =>
      selectedSeries.reduce(
        (sum, s) => sum + (customWeightsPct[s.id] ?? 100 / Math.max(1, selectedSeries.length)),
        0
      ),
    [selectedSeries, customWeightsPct]
  );

  const normalizeCustomWeights = () => {
    const sum = customWeightSumPct;
    if (sum <= 0 || selectedSeries.length === 0) return;
    const next: Record<string, number> = {};
    for (const s of selectedSeries) {
      const cur = customWeightsPct[s.id] ?? 100 / selectedSeries.length;
      next[s.id] = Number(((cur / sum) * 100).toFixed(1));
    }
    setCustomWeightsPct(next);
  };

  const result = useMemo(
    () =>
      runPortfolioOptimization({
        series: selectedSeries,
        method,
        customWeights: effectiveCustomWeightsDecimal,
        minWeight: minWeightPct / 100,
        maxWeight: maxWeightPct / 100,
        riskFreeRatePct: state.settings.defaultRiskFreeRatePct,
        annualizationDays: state.settings.defaultAnnualizationDays,
      }),
    [
      selectedSeries,
      method,
      effectiveCustomWeightsDecimal,
      minWeightPct,
      maxWeightPct,
      state.settings.defaultRiskFreeRatePct,
      state.settings.defaultAnnualizationDays,
    ]
  );

  const downsampledCurve = useMemo(() => {
    const c = result.cumulativeCurve;
    const step = c.length > 300 ? Math.ceil(c.length / 300) : 1;
    return c.filter((_, i) => i % step === 0 || i === c.length - 1);
  }, [result.cumulativeCurve]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Portfolio Optimizer"
        subtitle="Numerical mean-variance allocation across historical asset and strategy return series with bounded simplex constraints and risk contribution analytics."
        meta={[
          `${selectedSeries.length} Series Selected`,
          result.success
            ? `${result.overlappingDays} Common Trading Days (${result.startDate} → ${result.endDate})`
            : 'Optimization Incomplete',
        ]}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Controls */}
        <div className="xl:col-span-4 space-y-4">
          <Panel
            title="Select Return Series"
            subtitle="Combine historical asset datasets and/or simulated strategy return curves."
          >
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {availableSeries.map((s) => {
                const checked = selectedIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleSeries(s.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md border text-xs text-left transition-colors cursor-pointer ${
                      checked
                        ? 'bg-blue-600/10 border-blue-500/35 text-slate-100'
                        : 'bg-[#090C11] border-[#1E293B] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span className="truncate">{s.name}</span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] font-mono text-slate-500">
                        {s.type === 'asset' ? 'Asset' : 'Strategy'}
                      </span>
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center ${
                          checked
                            ? 'bg-blue-600 border-blue-500 text-white'
                            : 'border-[#2D3B52]'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel title="Allocation Objective & Constraints">
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['equal_weight', 'Equal Weight'],
                    ['min_variance', 'Min Variance'],
                    ['max_sharpe', 'Max Sharpe'],
                    ['custom', 'Custom Weights'],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`py-2 px-3 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
                      method === m
                        ? 'bg-blue-600/15 text-blue-400 border-blue-500/40'
                        : 'bg-[#090C11] text-slate-400 border-[#1E293B] hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {(method === 'min_variance' || method === 'max_sharpe') && (
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#1E293B]">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Min Weight (%)</label>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={minWeightPct}
                      onChange={(e) => setMinWeightPct(Math.max(0, Number(e.target.value)))}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Max Weight (%)</label>
                    <input
                      type="number"
                      min={10}
                      max={100}
                      value={maxWeightPct}
                      onChange={(e) => setMaxWeightPct(Math.min(100, Number(e.target.value)))}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>
              )}

              {method === 'custom' && selectedSeries.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-[#1E293B]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">
                      Weight Sum:{' '}
                      <span
                        className={`font-mono font-semibold ${
                          Math.abs(customWeightSumPct - 100) <= 0.5
                            ? 'text-emerald-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {customWeightSumPct.toFixed(1)}%
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={normalizeCustomWeights}
                      className={`${secondaryBtnClass} py-1 px-2.5 text-[11px]`}
                    >
                      Normalize to 100%
                    </button>
                  </div>
                  {selectedSeries.map((s) => {
                    const val =
                      customWeightsPct[s.id] ?? Number((100 / selectedSeries.length).toFixed(1));
                    return (
                      <div key={s.id} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-300 truncate max-w-[180px]">{s.name}</span>
                          <span className="font-mono text-slate-200">{val.toFixed(1)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={0.5}
                          value={val}
                          onChange={(e) =>
                            setCustomWeightsPct((prev) => ({
                              ...prev,
                              [s.id]: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-blue-500"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Panel>
        </div>

        {/* Right Analytical Results */}
        <div className="xl:col-span-8 space-y-5">
          {!result.success ? (
            <div className="bg-rose-950/25 border border-rose-500/35 rounded-lg p-5 flex items-start gap-3 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <div>
                <div className="font-semibold text-rose-300">Optimization Constraint / Data Error</div>
                <p className="mt-1 leading-relaxed">{result.errorMessage}</p>
              </div>
            </div>
          ) : (
            <>
              <WarningNotice messages={result.warnings} />

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <MetricCell
                  label="Expected Ann. Return"
                  value={formatPct(result.portfolioReturnPct)}
                  tone={result.portfolioReturnPct >= 0 ? 'positive' : 'negative'}
                  sublabel="Historical sample mean"
                />
                <MetricCell
                  label="Portfolio Volatility"
                  value={`${result.portfolioVolatilityPct.toFixed(2)}%`}
                  sublabel="Annualized std dev"
                />
                <MetricCell
                  label="Portfolio Sharpe"
                  value={result.portfolioSharpe.toFixed(2)}
                  tone={result.portfolioSharpe >= 1 ? 'positive' : 'neutral'}
                  sublabel={`Rf = ${state.settings.defaultRiskFreeRatePct}%`}
                />
                <MetricCell
                  label="Aligned History"
                  value={`${result.overlappingDays}d`}
                  sublabel={`${result.startDate} → ${result.endDate}`}
                />
              </div>

              {/* Weight vs Risk Contribution Bar Chart */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Panel
                  title="Capital Allocation vs Risk Contribution (%)"
                  subtitle="Compare capital weights against percentage contribution to total portfolio variance."
                >
                  <div className="h-[260px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={result.allocations.map((a) => ({
                          name: a.name.split(' ')[0],
                          weightPct: Number((a.weight * 100).toFixed(1)),
                          riskPct: Number(a.riskContributionPct.toFixed(1)),
                        }))}
                        margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                      >
                        <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="name"
                          tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                          tickLine={false}
                          axisLine={false}
                          tickFormatter={(v) => `${v}%`}
                          width={40}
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
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="weightPct" name="Capital Weight %" fill="#3B82F6" radius={[2, 2, 0, 0]} />
                        <Bar dataKey="riskPct" name="Risk Contrib %" fill="#F59E0B" radius={[2, 2, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Panel>

                <Panel
                  title="Efficient Frontier (Risk vs Return)"
                  subtitle="Constrained frontier sweep (blue) vs selected portfolio (emerald)."
                >
                  <div className="h-[260px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                        <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                        <XAxis
                          type="number"
                          dataKey="volatilityPct"
                          name="Volatility"
                          unit="%"
                          tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                        />
                        <YAxis
                          type="number"
                          dataKey="returnPct"
                          name="Return"
                          unit="%"
                          tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                          width={46}
                        />
                        <ZAxis range={[40, 120]} />
                        <Tooltip
                          cursor={{ strokeDasharray: '3 3' }}
                          contentStyle={{
                            backgroundColor: '#141B26',
                            borderColor: '#2D3B52',
                            borderRadius: 6,
                            fontSize: 12,
                            fontFamily: 'IBM Plex Mono',
                          }}
                        />
                        <Scatter
                          name="Frontier"
                          data={result.efficientFrontier}
                          fill="#3B82F6"
                          line={{ stroke: '#3B82F6', strokeWidth: 1.5 }}
                        />
                        <Scatter
                          name="Selected Portfolio"
                          data={[
                            {
                              volatilityPct: result.portfolioVolatilityPct,
                              returnPct: result.portfolioReturnPct,
                            },
                          ]}
                          fill="#10B981"
                        />
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>
                </Panel>
              </div>

              {/* Historical Rebalanced Growth Index */}
              <Panel
                title="Simulated Portfolio Growth Index (Base = 100)"
                subtitle="Daily constant-weight rebalancing comparison: optimized allocation vs equal-weight baseline."
              >
                <div className="h-[250px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={downsampledCurve} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                      <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                        tickLine={false}
                        minTickGap={45}
                      />
                      <YAxis
                        tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                        tickLine={false}
                        axisLine={false}
                        width={46}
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
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line
                        type="monotone"
                        dataKey="portfolio"
                        name="Optimized Portfolio"
                        stroke="#3B82F6"
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="equalWeight"
                        name="Equal Weight"
                        stroke="#64748B"
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Panel>

              {/* Detailed Allocation Table */}
              <Panel title="Constituent Weights & Risk Decomposition" noPadding>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs font-mono tabular-nums">
                    <thead>
                      <tr className="border-b border-[#1E293B] bg-[#0C1018] text-slate-400 font-sans">
                        <th className="text-left font-medium px-4 py-2.5">Asset / Strategy</th>
                        <th className="text-right font-medium px-4 py-2.5">Target Weight</th>
                        <th className="text-right font-medium px-4 py-2.5">Ann. Return</th>
                        <th className="text-right font-medium px-4 py-2.5">Ann. Volatility</th>
                        <th className="text-right font-medium px-4 py-2.5">Marginal Risk</th>
                        <th className="text-right font-medium px-4 py-2.5">Risk Contribution</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E293B]/60">
                      {result.allocations.map((a) => (
                        <tr key={a.id} className="hover:bg-[#141B26]">
                          <td className="px-4 py-2.5 font-sans text-slate-200 font-medium">
                            {a.name}
                          </td>
                          <td className="px-4 py-2.5 text-right text-blue-400 font-semibold">
                            {(a.weight * 100).toFixed(2)}%
                          </td>
                          <td
                            className={`px-4 py-2.5 text-right ${
                              a.annualizedReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {formatPct(a.annualizedReturnPct)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-300">
                            {a.annualizedVolPct.toFixed(2)}%
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-400">
                            {a.marginalRiskContribution.toFixed(2)}%
                          </td>
                          <td className="px-4 py-2.5 text-right text-amber-400">
                            {a.riskContributionPct.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </>
          )}
        </div>
      </div>

      <ResearchDisclaimer compact />
    </div>
  );
}
