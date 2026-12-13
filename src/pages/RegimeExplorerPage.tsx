import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  inputClass,
  PageHeader,
  Panel,
  ResearchDisclaimer,
  WarningNotice,
} from '../components/ui/Primitives';
import { analyzeMarketRegimes } from '../quant/regimeExplorer';
import { MarketRegimeLabel } from '../quant/types';
import {
  getActiveBacktest,
  getActiveDataset,
  useAlphaForgeStore,
} from '../store/useAlphaForgeStore';

const REGIME_COLORS: Record<MarketRegimeLabel, string> = {
  Trending: '#3B82F6',
  Sideways: '#64748B',
  'High Volatility': '#EF4444',
  'Low Volatility': '#10B981',
};

export function RegimeExplorerPage() {
  const state = useAlphaForgeStore();
  const activeDataset = getActiveDataset(state);
  const activeBacktest = getActiveBacktest(state);

  const [volWindow, setVolWindow] = useState(21);
  const [trendWindow, setTrendWindow] = useState(50);
  const [trendThresholdPct, setTrendThresholdPct] = useState(3.0);

  const { analysis, error } = useMemo(() => {
    try {
      const res = analyzeMarketRegimes(activeDataset, activeBacktest, {
        volWindow,
        trendWindow,
        highVolPercentile: 0.75,
        lowVolPercentile: 0.25,
        trendThresholdPct,
      });
      return { analysis: res, error: null };
    } catch (err) {
      return {
        analysis: null,
        error: err instanceof Error ? err.message : 'Unable to classify regimes.',
      };
    }
  }, [activeDataset, activeBacktest, volWindow, trendWindow, trendThresholdPct]);

  const downsampledPoints = useMemo(() => {
    if (!analysis) return [];
    const pts = analysis.points;
    const step = pts.length > 260 ? Math.ceil(pts.length / 260) : 1;
    return pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  }, [analysis]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Market Regime Explorer"
        subtitle="Transparent deterministic rule-based segmentation of historical price action into Trending, Sideways, High Volatility, and Low Volatility states."
        meta={[
          `Dataset: ${activeDataset.symbol}`,
          analysis?.strategyName
            ? `Strategy Attribution: ${analysis.strategyName}`
            : 'No Matching Strategy Backtest Loaded',
        ]}
      />

      {/* Rule Configuration & Explicit Non-ML Disclosure */}
      <Panel
        title="Rule-Based Regime Classification Parameters"
        subtitle="Explicit deterministic thresholds — no opaque machine learning or black-box hidden Markov model claims."
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Realized Volatility Window (bars)
            </label>
            <input
              type="number"
              min={10}
              max={63}
              value={volWindow}
              onChange={(e) => setVolWindow(Math.max(10, Math.min(63, Number(e.target.value))))}
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Trend SMA Window (bars)</label>
            <input
              type="number"
              min={20}
              max={150}
              value={trendWindow}
              onChange={(e) =>
                setTrendWindow(Math.max(20, Math.min(150, Number(e.target.value))))
              }
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Trending Deviation Threshold (% vs SMA)
            </label>
            <input
              type="number"
              step="0.5"
              min={1}
              max={15}
              value={trendThresholdPct}
              onChange={(e) =>
                setTrendThresholdPct(Math.max(0.5, Math.min(15, Number(e.target.value))))
              }
              className={`${inputClass} font-mono`}
            />
          </div>
        </div>
        {analysis && (
          <p className="text-xs text-slate-400 leading-relaxed pt-2 border-t border-[#1E293B]">
            {analysis.rulesDescription}
          </p>
        )}
      </Panel>

      {error && (
        <div className="bg-rose-950/25 border border-rose-500/35 rounded-lg p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {analysis && (
        <>
          <WarningNotice messages={analysis.warnings} />

          {/* Historical Regime Timeline Bar + Price Overlay */}
          <Panel
            title="Historical Regime Timeline & Price Trajectory"
            subtitle="Color-coded horizontal bar displays classified regime at every trading bar alongside underlying close price."
          >
            {/* Compact visual legend */}
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 mb-3">
              {(['Trending', 'Sideways', 'High Volatility', 'Low Volatility'] as const).map((r) => (
                <div key={r} className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-sm"
                    style={{ backgroundColor: REGIME_COLORS[r] }}
                  />
                  <span>{r}</span>
                </div>
              ))}
            </div>

            {/* Regime segmented timeline strip */}
            <div className="w-full h-5 rounded overflow-hidden flex border border-[#1E293B] mb-4">
              {downsampledPoints.map((pt, idx) => (
                <div
                  key={idx}
                  title={`${pt.date}: ${pt.regime} (Vol ${pt.annualizedVolPct}%, Trend ${pt.trendScore}%)`}
                  style={{
                    flex: 1,
                    backgroundColor: REGIME_COLORS[pt.regime],
                    opacity: 0.85,
                  }}
                />
              ))}
            </div>

            <div className="h-[250px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={downsampledPoints} margin={{ top: 6, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    minTickGap={45}
                  />
                  <YAxis
                    tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    domain={['auto', 'auto']}
                    width={52}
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
                      name === 'close' ? Number(val).toFixed(2) : `${Number(val).toFixed(1)}%`,
                      name === 'close' ? 'Close' : '21D Vol',
                    ]}
                  />
                  <Line type="monotone" dataKey="close" stroke="#E2E8F0" strokeWidth={1.75} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          {/* Return & Volatility by Regime Bar Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Panel
              title="Annualized Return by Regime (%)"
              subtitle="Compares underlying buy-and-hold vs active strategy performance in each regime."
            >
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analysis.summaries} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="regime"
                      tick={{ fill: '#94A3B8', fontSize: 11 }}
                      tickLine={false}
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
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="assetAnnualizedReturnPct"
                      name={`${activeDataset.symbol} Ann. Return %`}
                      fill="#64748B"
                      radius={[2, 2, 0, 0]}
                    />
                    {analysis.strategyName && (
                      <Bar
                        dataKey="strategyAnnualizedReturnPct"
                        name="Strategy Ann. Return %"
                        fill="#3B82F6"
                        radius={[2, 2, 0, 0]}
                      />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel
              title="Realized Volatility by Regime (%)"
              subtitle="Annualized daily return standard deviation segmented by classified regime."
            >
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analysis.summaries} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="regime"
                      tick={{ fill: '#94A3B8', fontSize: 11 }}
                      tickLine={false}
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
                    />
                    <Bar dataKey="assetAnnualizedVolPct" name="Annualized Volatility %" radius={[2, 2, 0, 0]}>
                      {analysis.summaries.map((s) => (
                        <Cell key={s.regime} fill={REGIME_COLORS[s.regime]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          {/* Regime Summary Table */}
          <Panel title="Regime Duration & Conditional Performance Matrix" noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-[#1E293B] bg-[#0C1018] text-slate-400 font-sans">
                    <th className="text-left font-medium px-4 py-2.5">Regime</th>
                    <th className="text-right font-medium px-4 py-2.5">Bars</th>
                    <th className="text-right font-medium px-4 py-2.5">Time Share</th>
                    <th className="text-right font-medium px-4 py-2.5">Episodes</th>
                    <th className="text-right font-medium px-4 py-2.5">Avg Duration</th>
                    <th className="text-right font-medium px-4 py-2.5">Asset Ann. Ret</th>
                    <th className="text-right font-medium px-4 py-2.5">Asset Vol</th>
                    <th className="text-right font-medium px-4 py-2.5">Strategy Ann. Ret</th>
                    <th className="text-right font-medium px-4 py-2.5">Strategy Sharpe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/60">
                  {analysis.summaries.map((s) => (
                    <tr key={s.regime} className="hover:bg-[#141B26]">
                      <td className="px-4 py-2.5 font-sans font-medium text-slate-200 whitespace-nowrap">
                        <span
                          className="inline-block w-2 h-2 rounded-sm mr-2"
                          style={{ backgroundColor: REGIME_COLORS[s.regime] }}
                        />
                        {s.regime}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-300">{s.barCount}</td>
                      <td className="px-4 py-2.5 text-right text-slate-300">
                        {s.sharePct.toFixed(1)}%
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-400">{s.episodeCount}</td>
                      <td className="px-4 py-2.5 text-right text-slate-300">
                        {s.avgEpisodeDurationBars.toFixed(1)}d
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right ${
                          s.assetAnnualizedReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatPct(s.assetAnnualizedReturnPct)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-300">
                        {s.assetAnnualizedVolPct.toFixed(1)}%
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right ${
                          s.strategyAnnualizedReturnPct === null
                            ? 'text-slate-500'
                            : s.strategyAnnualizedReturnPct >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {s.strategyAnnualizedReturnPct !== null
                          ? formatPct(s.strategyAnnualizedReturnPct)
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-200">
                        {s.strategySharpe !== null ? s.strategySharpe.toFixed(2) : '—'}
                      </td>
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
