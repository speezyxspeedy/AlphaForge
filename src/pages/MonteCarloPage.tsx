import React, { useMemo, useState } from 'react';
import { Dices, RefreshCw } from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatCurrency,
  inputClass,
  MetricCell,
  PageHeader,
  Panel,
  primaryBtnClass,
  ResearchDisclaimer,
  selectClass,
  WarningNotice,
} from '../components/ui/Primitives';
import { calculateSimpleReturns } from '../quant/metrics';
import { runMonteCarloSimulation } from '../quant/monteCarlo';
import {
  getActiveBacktest,
  getActiveDataset,
  useAlphaForgeStore,
} from '../store/useAlphaForgeStore';

export function MonteCarloPage() {
  const state = useAlphaForgeStore();
  const activeBacktest = getActiveBacktest(state);
  const activeDataset = getActiveDataset(state);

  const [sourceChoice, setSourceChoice] = useState<'backtest' | 'dataset'>(
    activeBacktest ? 'backtest' : 'dataset'
  );
  const [simulations, setSimulations] = useState(500);
  const [horizonDays, setHorizonDays] = useState(252);
  const [method, setMethod] = useState<'iid_bootstrap' | 'block_bootstrap'>('block_bootstrap');
  const [blockSize, setBlockSize] = useState(5);
  const [initialCapital, setInitialCapital] = useState(state.settings.defaultInitialCapital);
  const [seed, setSeed] = useState(2026);

  const effectiveSource = sourceChoice === 'backtest' && activeBacktest ? 'backtest' : 'dataset';

  const { returns, sourceName } = useMemo(() => {
    if (effectiveSource === 'backtest' && activeBacktest) {
      return {
        returns: activeBacktest.equityCurve.slice(1).map((p) => p.dailyReturn),
        sourceName: `Strategy Backtest: ${activeBacktest.strategyName}`,
      };
    }
    return {
      returns: calculateSimpleReturns(activeDataset.bars.map((b) => b.close)),
      sourceName: `Historical Dataset: ${activeDataset.name}`,
    };
  }, [effectiveSource, activeBacktest, activeDataset]);

  const result = useMemo(
    () =>
      runMonteCarloSimulation(returns, sourceName, {
        simulations,
        horizonDays,
        method,
        blockSize,
        initialCapital,
        drawdownThresholds: [10, 20, 30],
        seed,
      }),
    [returns, sourceName, simulations, horizonDays, method, blockSize, initialCapital, seed]
  );

  // Downsample fan series for responsive chart rendering
  const fanChartData = useMemo(() => {
    const f = result.fanSeries;
    const step = f.length > 140 ? Math.ceil(f.length / 140) : 1;
    return f.filter((_, i) => i % step === 0 || i === f.length - 1);
  }, [result.fanSeries]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Monte Carlo Simulation Lab"
        subtitle="Non-parametric IID and Block Bootstrap resampling over historical return distributions to inspect path dispersion and tail drawdown risk."
        meta={[
          result.sourceName,
          `${result.historicalReturnCount} Source Daily Returns`,
          'Simulated Scenarios — Not Predictions',
        ]}
        actions={
          <button
            type="button"
            onClick={() => setSeed((s) => s + 137)}
            className={primaryBtnClass}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Resample Paths (New Seed)</span>
          </button>
        }
      />

      <div className="bg-[#0F141D] border border-[#1E293B] rounded-lg px-4 py-3 text-xs text-slate-300 leading-relaxed">
        <span className="font-semibold text-blue-400">Simulated Scenario Disclosure: </span>
        Monte Carlo outputs represent hypothetical bootstrap paths resampled strictly from the
        historical return distribution above. They are statistical stress scenarios, not forecasts
        of future market returns.
      </div>

      {/* Controls */}
      <Panel title="Bootstrap Simulation Parameters">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Return Series Source</label>
            <select
              value={effectiveSource}
              onChange={(e) => setSourceChoice(e.target.value as 'backtest' | 'dataset')}
              className={`${selectClass} w-full`}
            >
              <option value="dataset">Dataset ({activeDataset.symbol})</option>
              <option value="backtest" disabled={!activeBacktest}>
                {activeBacktest
                  ? `Backtest (${activeBacktest.strategyName.slice(0, 18)})`
                  : 'Backtest (Run one first)'}
              </option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Resampling Method</label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as 'iid_bootstrap' | 'block_bootstrap')}
              className={`${selectClass} w-full`}
            >
              <option value="block_bootstrap">Block Bootstrap (Vol Clustering)</option>
              <option value="iid_bootstrap">IID Daily Bootstrap</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Simulation Paths</label>
            <input
              type="number"
              min={100}
              max={2000}
              step={100}
              value={simulations}
              onChange={(e) =>
                setSimulations(Math.max(100, Math.min(2000, Number(e.target.value))))
              }
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Horizon (Trading Days)</label>
            <input
              type="number"
              min={30}
              max={756}
              step={21}
              value={horizonDays}
              onChange={(e) =>
                setHorizonDays(Math.max(30, Math.min(756, Number(e.target.value))))
              }
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              {method === 'block_bootstrap' ? 'Block Length (Days)' : 'Starting Capital ($)'}
            </label>
            {method === 'block_bootstrap' ? (
              <input
                type="number"
                min={2}
                max={25}
                value={blockSize}
                onChange={(e) => setBlockSize(Math.max(2, Math.min(25, Number(e.target.value))))}
                className={`${inputClass} font-mono`}
              />
            ) : (
              <input
                type="number"
                min={1000}
                step={10000}
                value={initialCapital}
                onChange={(e) => setInitialCapital(Math.max(1000, Number(e.target.value)))}
                className={`${inputClass} font-mono`}
              />
            )}
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">PRNG Seed</label>
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value) || 1)}
              className={`${inputClass} font-mono`}
            />
          </div>
        </div>
      </Panel>

      <WarningNotice messages={result.warnings} />

      {/* Percentile & Tail KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <MetricCell
          label="Median Terminal Equity"
          value={formatCurrency(result.finalEquityStats.median)}
          tone={result.finalEquityStats.median >= initialCapital ? 'positive' : 'negative'}
          sublabel={`Mean: ${formatCurrency(result.finalEquityStats.mean)}`}
        />
        <MetricCell
          label="5th Percentile (Adverse)"
          value={formatCurrency(result.finalEquityStats.p5)}
          tone="negative"
          sublabel={`Worst path: ${formatCurrency(result.finalEquityStats.worst)}`}
        />
        <MetricCell
          label="95th Percentile (Upside)"
          value={formatCurrency(result.finalEquityStats.p95)}
          tone="positive"
          sublabel={`Best path: ${formatCurrency(result.finalEquityStats.best)}`}
        />
        <MetricCell
          label="Prob. of Positive Return"
          value={`${result.finalEquityStats.probProfitPct.toFixed(1)}%`}
          sublabel={`Above ${formatCurrency(initialCapital)}`}
        />
        <MetricCell
          label="Median Max Drawdown"
          value={`-${result.drawdownStats.medianMaxDDPct.toFixed(1)}%`}
          tone="warning"
          sublabel={`95th pct DD: -${result.drawdownStats.p95MaxDDPct.toFixed(1)}%`}
        />
        <MetricCell
          label="P(Drawdown ≥ 20%)"
          value={`${
            result.drawdownStats.thresholdBreachProbabilities.find((t) => t.thresholdPct === 20)
              ?.probabilityPct ?? 0
          }%`}
          tone="negative"
          sublabel={`P(≥10%): ${
            result.drawdownStats.thresholdBreachProbabilities[0]?.probabilityPct ?? 0
          }% · P(≥30%): ${
            result.drawdownStats.thresholdBreachProbabilities[2]?.probabilityPct ?? 0
          }%`}
        />
      </div>

      {/* Percentile Fan Chart */}
      <Panel
        title={`Simulated Equity Percentile Fan (${result.config.simulations} Paths × ${result.config.horizonDays} Trading Days)`}
        subtitle="Bands display 5th, 25th, 50th (median), 75th, and 95th percentile terminal trajectories."
      >
        <div className="h-[320px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={fanChartData} margin={{ top: 10, right: 16, left: 6, bottom: 4 }}>
              <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="day"
                tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                tickLine={false}
                tickFormatter={(d) => `D${d}`}
              />
              <YAxis
                tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `$${(Number(v) / 1000).toFixed(0)}k`}
                width={58}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#141B26',
                  borderColor: '#2D3B52',
                  borderRadius: 6,
                  fontSize: 12,
                  fontFamily: 'IBM Plex Mono',
                }}
                formatter={(val, name) => [formatCurrency(Number(val), 0), String(name).toUpperCase()]}
                labelFormatter={(d) => `Trading Day ${d}`}
              />
              <Area type="monotone" dataKey="p95" stroke="#10B981" strokeWidth={1} fill="#10B981" fillOpacity={0.07} />
              <Area type="monotone" dataKey="p75" stroke="#3B82F6" strokeWidth={1} fill="#3B82F6" fillOpacity={0.12} />
              <Line type="monotone" dataKey="p50" stroke="#60A5FA" strokeWidth={2.5} dot={false} />
              <Line type="monotone" dataKey="p25" stroke="#F59E0B" strokeWidth={1.25} strokeDasharray="4 4" dot={false} />
              <Line type="monotone" dataKey="p5" stroke="#EF4444" strokeWidth={1.5} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      {/* Terminal Equity Distribution & Max Drawdown Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Panel
          title="Simulated Final Equity Distribution"
          subtitle="Frequency count of ending capital across all resampled paths."
        >
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={result.finalEquityHistogram} margin={{ top: 8, right: 10, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="binLabel"
                  tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                  interval={2}
                />
                <YAxis
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  width={38}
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
                <Bar dataKey="count" name="Paths" fill="#3B82F6" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Simulated Maximum Drawdown Distribution"
          subtitle="Peak-to-trough maximum decline observed within each simulated horizon."
        >
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={result.maxDrawdownHistogram} margin={{ top: 8, right: 10, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="binLabel"
                  tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                  interval={2}
                />
                <YAxis
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  width={38}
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
                <Bar dataKey="count" name="Paths" fill="#EF4444" fillOpacity={0.85} radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Drawdown Threshold Table */}
      <Panel title="Simulated Outcome Summary & Drawdown Breach Probabilities" noPadding>
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#1E293B] text-xs font-mono tabular-nums">
          <div className="p-4 space-y-2">
            <div className="font-sans font-semibold text-slate-200 mb-2">
              Terminal Equity Percentiles
            </div>
            {[
              ['Worst Simulated Path', result.finalEquityStats.worst],
              ['5th Percentile', result.finalEquityStats.p5],
              ['25th Percentile', result.finalEquityStats.p25],
              ['50th Percentile (Median)', result.finalEquityStats.median],
              ['75th Percentile', result.finalEquityStats.p75],
              ['95th Percentile', result.finalEquityStats.p95],
              ['Best Simulated Path', result.finalEquityStats.best],
            ].map(([lbl, val]) => (
              <div key={String(lbl)} className="flex justify-between">
                <span className="font-sans text-slate-400">{lbl}</span>
                <span className="text-slate-200">{formatCurrency(Number(val), 2)}</span>
              </div>
            ))}
          </div>
          <div className="p-4 space-y-2">
            <div className="font-sans font-semibold text-slate-200 mb-2">
              Drawdown Risk Thresholds
            </div>
            {result.drawdownStats.thresholdBreachProbabilities.map((t) => (
              <div key={t.thresholdPct} className="flex justify-between items-center">
                <span className="font-sans text-slate-400">
                  Probability of Peak-to-Trough Drawdown ≥ {t.thresholdPct}%
                </span>
                <span className="text-rose-400 font-medium">{t.probabilityPct.toFixed(1)}%</span>
              </div>
            ))}
            <div className="border-t border-[#1E293B] pt-2 mt-2 flex justify-between">
              <span className="font-sans text-slate-400">Worst Simulated Drawdown</span>
              <span className="text-rose-400">-{result.drawdownStats.worstMaxDDPct.toFixed(2)}%</span>
            </div>
            <div className="flex justify-between">
              <span className="font-sans text-slate-400">Resampling Engine</span>
              <span className="text-slate-300">
                {result.config.method === 'block_bootstrap'
                  ? `Block (${result.config.blockSize}d)`
                  : 'IID Daily'}
              </span>
            </div>
          </div>
        </div>
      </Panel>

      <ResearchDisclaimer compact />
    </div>
  );
}
