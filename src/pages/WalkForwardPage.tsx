import React, { useState } from 'react';
import { GitBranch, Play } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  EmptyState,
  formatCurrency,
  formatPct,
  inputClass,
  MetricCell,
  PageHeader,
  Panel,
  primaryBtnClass,
  ResearchDisclaimer,
  selectClass,
  WarningNotice,
} from '../components/ui/Primitives';
import { WalkForwardConfig } from '../quant/types';
import { runWalkForwardAnalysis } from '../quant/walkForward';
import {
  getActiveDataset,
  getActiveStrategy,
  useAlphaForgeStore,
} from '../store/useAlphaForgeStore';

export function WalkForwardPage() {
  const state = useAlphaForgeStore();
  const activeDataset = getActiveDataset(state);
  const activeStrategy = getActiveStrategy(state);

  const [mode, setMode] = useState<'rolling' | 'expanding'>('rolling');
  const [trainBars, setTrainBars] = useState(252);
  const [testBars, setTestBars] = useState(90);
  const [stepBars, setStepBars] = useState(90);
  const [optimizeParam, setOptimizeParam] =
    useState<WalkForwardConfig['optimizeParam']>('stop_loss');
  const [gridInput, setGridInput] = useState('4, 6, 8, 12');
  const [error, setError] = useState<string | null>(null);

  const result = state.lastWalkForward;

  const handleRun = () => {
    setError(null);
    const parsedGrid = gridInput
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((v) => Number.isFinite(v) && v > 0);
    if (parsedGrid.length < 2) {
      setError('Provide at least 2 comma-separated positive parameter candidates (e.g. 4, 6, 8, 12).');
      return;
    }
    try {
      const wf = runWalkForwardAnalysis(
        activeDataset,
        activeStrategy,
        {
          mode,
          trainBars,
          testBars,
          stepBars,
          optimizeParam,
          paramGrid: parsedGrid,
        },
        state.settings.defaultRiskFreeRatePct
      );
      state.setLastWalkForward(wf);
      state.logActivity({
        category: 'analysis',
        title: `Walk-Forward completed (${wf.folds.length} folds)`,
        detail: `${activeStrategy.name} on ${activeDataset.symbol} · OOS Return ${formatPct(wf.aggregateOosReturnPct)} · OOS Sharpe ${wf.aggregateOosSharpe}`,
        severity: wf.warnings.length > 0 ? 'warning' : 'success',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Walk-forward validation failed.');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Walk-Forward Validation"
        subtitle="Test parameter stability out-of-sample by optimizing strictly on historical training windows and evaluating frozen parameters on unseen testing windows."
        meta={[
          `Dataset: ${activeDataset?.symbol} (${activeDataset?.barCount} bars)`,
          `Strategy: ${activeStrategy?.name}`,
        ]}
        actions={
          <button type="button" onClick={handleRun} className={primaryBtnClass}>
            <Play className="w-3.5 h-3.5" />
            <span>Run Walk-Forward Validation</span>
          </button>
        }
      />

      {/* Explicit educational warning */}
      <div className="bg-[#0F141D] border border-[#1E293B] rounded-lg px-4 py-3 text-xs text-slate-300 leading-relaxed">
        <span className="font-semibold text-amber-300">Validation Principle: </span>
        Strong historical backtests do not guarantee future results. Walk-forward analysis helps
        surface overfitting by measuring how much in-sample Sharpe ratio degrades when parameters
        are applied out-of-sample across consecutive market regimes.
      </div>

      {/* Configuration Panel */}
      <Panel title="Window & Parameter Sweep Configuration">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Window Scheme</label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as 'rolling' | 'expanding')}
              className={`${selectClass} w-full`}
            >
              <option value="rolling">Rolling Window</option>
              <option value="expanding">Expanding Anchor</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Training Window (bars)</label>
            <input
              type="number"
              min={80}
              max={600}
              value={trainBars}
              onChange={(e) => setTrainBars(Math.max(80, Number(e.target.value)))}
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Testing Window (bars)</label>
            <input
              type="number"
              min={30}
              max={252}
              value={testBars}
              onChange={(e) => setTestBars(Math.max(30, Number(e.target.value)))}
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Step Size (bars)</label>
            <input
              type="number"
              min={20}
              max={252}
              value={stepBars}
              onChange={(e) => setStepBars(Math.max(20, Number(e.target.value)))}
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Optimized Parameter</label>
            <select
              value={optimizeParam}
              onChange={(e) => {
                const next = e.target.value as WalkForwardConfig['optimizeParam'];
                setOptimizeParam(next);
                if (next === 'stop_loss') setGridInput('4, 6, 8, 12');
                else if (next === 'primary_period') setGridInput('10, 15, 20, 30');
                else setGridInput('60, 80, 95');
              }}
              className={`${selectClass} w-full`}
            >
              <option value="stop_loss">Stop-Loss (%)</option>
              <option value="primary_period">Primary Indicator Period</option>
              <option value="position_size">Position Size (%)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Candidate Grid (CSV)</label>
            <input
              value={gridInput}
              onChange={(e) => setGridInput(e.target.value)}
              className={`${inputClass} font-mono`}
            />
          </div>
        </div>
        {error && <p className="text-xs text-rose-400 mt-3">{error}</p>}
      </Panel>

      {!result ? (
        <EmptyState
          icon={<GitBranch className="w-5 h-5" />}
          title="No Walk-Forward Validation Run Yet"
          description="Configure rolling or expanding training/testing windows above and run validation to compare in-sample vs out-of-sample fold stability."
          action={
            <button type="button" onClick={handleRun} className={primaryBtnClass}>
              <Play className="w-3.5 h-3.5" />
              <span>Run Validation</span>
            </button>
          }
        />
      ) : (
        <>
          <WarningNotice messages={result.warnings} />

          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <MetricCell
              label="Stitched OOS Return"
              value={formatPct(result.aggregateOosReturnPct)}
              tone={result.aggregateOosReturnPct >= 0 ? 'positive' : 'negative'}
              sublabel={`${result.folds.length} out-of-sample folds`}
            />
            <MetricCell
              label="Aggregate OOS Sharpe"
              value={result.aggregateOosSharpe.toFixed(2)}
              tone={result.aggregateOosSharpe >= 0.8 ? 'positive' : 'neutral'}
              sublabel="Stitched OOS daily returns"
            />
            <MetricCell
              label="Stitched OOS Max DD"
              value={`-${result.aggregateOosMaxDDPct.toFixed(2)}%`}
              tone="negative"
            />
            <MetricCell
              label="Avg In-Sample Sharpe"
              value={result.avgInSampleSharpe.toFixed(2)}
              sublabel="Mean training fold Sharpe"
            />
            <MetricCell
              label="Avg Out-of-Sample Sharpe"
              value={result.avgOutOfSampleSharpe.toFixed(2)}
              sublabel="Mean testing fold Sharpe"
            />
            <MetricCell
              label="Walk-Forward Efficiency"
              value={`${(result.efficiencyRatio * 100).toFixed(0)}%`}
              tone={
                result.efficiencyRatio >= 0.6
                  ? 'positive'
                  : result.efficiencyRatio < 0.35
                  ? 'warning'
                  : 'neutral'
              }
              sublabel="OOS Sharpe / IS Sharpe"
              tooltip="Ratio of average out-of-sample Sharpe to in-sample Sharpe. Values well below 50% indicate sensitivity to overfitting."
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <Panel
              title="Stitched Out-of-Sample Equity Curve"
              subtitle="Compounded strictly from unseen testing periods using parameters frozen at each training cutoff."
              className="xl:col-span-7"
            >
              <div className="h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={result.stitchedOosEquity} margin={{ top: 8, right: 12, left: 6, bottom: 4 }}>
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
                      tickFormatter={(v) => `$${(Number(v) / 1000).toFixed(0)}k`}
                      width={54}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141B26',
                        borderColor: '#2D3B52',
                        borderRadius: 6,
                        fontSize: 12,
                        fontFamily: 'IBM Plex Mono',
                      }}
                      formatter={(val) => [formatCurrency(Number(val), 2), 'OOS Equity']}
                    />
                    <Area
                      type="monotone"
                      dataKey="equity"
                      stroke="#3B82F6"
                      fill="#3B82F6"
                      fillOpacity={0.14}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel
              title="In-Sample vs Out-of-Sample Sharpe by Fold"
              subtitle="Direct comparison of training fit vs unseen testing generalization."
              className="xl:col-span-5"
            >
              <div className="h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={result.folds.map((f) => ({
                      fold: `Fold ${f.foldIndex}`,
                      inSample: f.inSampleSharpe,
                      outOfSample: f.outOfSampleSharpe,
                    }))}
                    margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="fold"
                      tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                      tickLine={false}
                      axisLine={false}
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
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="inSample" name="In-Sample Sharpe" fill="#475569" radius={[2, 2, 0, 0]} />
                    <Bar
                      dataKey="outOfSample"
                      name="Out-of-Sample Sharpe"
                      fill="#3B82F6"
                      radius={[2, 2, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          <Panel title="Per-Fold Walk-Forward Stability Breakdown" noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-[#1E293B] bg-[#0C1018] text-slate-400 font-sans">
                    <th className="text-left font-medium px-4 py-2.5">Fold</th>
                    <th className="text-left font-medium px-4 py-2.5">Training Window</th>
                    <th className="text-left font-medium px-4 py-2.5">Testing Window</th>
                    <th className="text-right font-medium px-4 py-2.5">Selected Param</th>
                    <th className="text-right font-medium px-4 py-2.5">IS Return</th>
                    <th className="text-right font-medium px-4 py-2.5">IS Sharpe</th>
                    <th className="text-right font-medium px-4 py-2.5">OOS Return</th>
                    <th className="text-right font-medium px-4 py-2.5">OOS Sharpe</th>
                    <th className="text-right font-medium px-4 py-2.5">OOS Max DD</th>
                    <th className="text-right font-medium px-4 py-2.5">OOS Trades</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/60">
                  {result.folds.map((f) => (
                    <tr key={f.foldIndex} className="hover:bg-[#141B26]">
                      <td className="px-4 py-2.5 text-slate-200 font-medium">#{f.foldIndex}</td>
                      <td className="px-4 py-2.5 text-slate-400 whitespace-nowrap">
                        {f.trainStart} → {f.trainEnd} ({f.trainBars}d)
                      </td>
                      <td className="px-4 py-2.5 text-slate-300 whitespace-nowrap">
                        {f.testStart} → {f.testEnd} ({f.testBars}d)
                      </td>
                      <td className="px-4 py-2.5 text-right text-blue-400">{f.selectedParamValue}</td>
                      <td className="px-4 py-2.5 text-right text-slate-300">
                        {formatPct(f.inSampleReturnPct)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-300">
                        {f.inSampleSharpe.toFixed(2)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-medium ${
                          f.outOfSampleReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatPct(f.outOfSampleReturnPct)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-200">
                        {f.outOfSampleSharpe.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-rose-400">
                        -{f.outOfSampleMaxDDPct.toFixed(2)}%
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-400">{f.outOfSampleTrades}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}

      <ResearchDisclaimer compact />
    </div>
  );
}
