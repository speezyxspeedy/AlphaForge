import React, { useMemo } from 'react';
import {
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
  PageHeader,
  Panel,
  ResearchDisclaimer,
  WarningNotice,
} from '../components/ui/Primitives';
import { PROXY_FACTOR_META, runFactorResearch } from '../quant/factorResearch';
import { ProxyFactorId } from '../quant/types';
import { useAlphaForgeStore } from '../store/useAlphaForgeStore';

const FACTOR_COLORS: Record<ProxyFactorId, string> = {
  momentum: '#3B82F6',
  low_volatility: '#10B981',
  trend_strength: '#F59E0B',
  volume_strength: '#A855F7',
  mean_reversion: '#EC4899',
};

function heatColorForZ(z: number): string {
  const clamped = Math.max(-2, Math.min(2, z));
  if (clamped >= 0) {
    const alpha = Math.min(0.45, (clamped / 2) * 0.42);
    return `rgba(16, 185, 129, ${alpha.toFixed(2)})`;
  }
  const alpha = Math.min(0.45, (Math.abs(clamped) / 2) * 0.42);
  return `rgba(239, 68, 68, ${alpha.toFixed(2)})`;
}

function heatColorForCorr(r: number): string {
  const abs = Math.min(1, Math.abs(r));
  if (r >= 0) return `rgba(59, 130, 246, ${(abs * 0.45).toFixed(2)})`;
  return `rgba(239, 68, 68, ${(abs * 0.45).toFixed(2)})`;
}

export function FactorResearchPage() {
  const state = useAlphaForgeStore();

  const { result, error } = useMemo(() => {
    try {
      const r = runFactorResearch(state.datasets, state.settings.defaultRiskFreeRatePct);
      return { result: r, error: null };
    } catch (err) {
      return {
        result: null,
        error: err instanceof Error ? err.message : 'Unable to compute factor research.',
      };
    }
  }, [state.datasets, state.settings.defaultRiskFreeRatePct]);

  const downsampledCurves = useMemo(() => {
    if (!result) return [];
    const c = result.rollingFactorCurves;
    const step = c.length > 260 ? Math.ceil(c.length / 260) : 1;
    return c.filter((_, i) => i % step === 0 || i === c.length - 1);
  }, [result]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Factor Research Lab"
        subtitle="Cross-sectional scoring, ranking, exposure heatmaps, and monthly-rebalanced top-quantile portfolios for custom OHLCV proxy factors."
        meta={
          result
            ? [
                `${state.datasets.length} Assets in Universe`,
                `${result.overlappingDays} Aligned Days`,
                `As of ${result.asOfDate}`,
              ]
            : ['Insufficient Universe']
        }
      />

      {/* Methodological Distinction Banner */}
      <div className="bg-[#0F141D] border border-[#1E293B] rounded-lg px-4 py-3 text-xs text-slate-300 leading-relaxed">
        <span className="font-semibold text-blue-400">Custom Price/Volume Proxy Factors: </span>
        These signals (Momentum 63D, Low Volatility 21D, Trend Strength SMA50/ATR, Volume
        Participation, and Mean Reversion RSI-14) are technical OHLCV proxy factors derived solely
        from market price and volume histories. They are distinct from established fundamental
        academic factor models (such as Fama-French HML Value, SMB Size, RMW Profitability, or CMA
        Investment) which require audited balance-sheet accounting data.
      </div>

      {error && (
        <div className="bg-rose-950/25 border border-rose-500/35 rounded-lg p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {result && (
        <>
          <WarningNotice messages={result.warnings} />

          {/* Factor Performance Comparison Table */}
          <Panel
            title="Proxy Factor Portfolio Performance (Top-Half Ranked, 21-Day Rebalance)"
            subtitle="Strictly causal: rebalance selections use prior close t-1 factor ranks to avoid look-ahead bias."
            noPadding
          >
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#1E293B] bg-[#0C1018] text-slate-400">
                    <th className="text-left font-medium px-4 py-2.5">Proxy Factor</th>
                    <th className="text-left font-medium px-4 py-2.5">Definition</th>
                    <th className="text-right font-medium px-4 py-2.5">Ann. Return</th>
                    <th className="text-right font-medium px-4 py-2.5">Ann. Volatility</th>
                    <th className="text-right font-medium px-4 py-2.5">Sharpe Ratio</th>
                    <th className="text-right font-medium px-4 py-2.5">Max Drawdown</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/60">
                  {result.factorPerformance.map((fp) => (
                    <tr key={fp.factorId} className="hover:bg-[#141B26]">
                      <td className="px-4 py-2.5 font-medium text-slate-200 whitespace-nowrap">
                        <span
                          className="inline-block w-2 h-2 rounded-sm mr-2"
                          style={{ backgroundColor: FACTOR_COLORS[fp.factorId] }}
                        />
                        {fp.label}
                      </td>
                      <td className="px-4 py-2.5 text-slate-400">{fp.description}</td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums font-medium ${
                          fp.annualizedReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatPct(fp.annualizedReturnPct)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-300">
                        {fp.annualizedVolPct.toFixed(2)}%
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                        {fp.sharpeRatio.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-400">
                        -{fp.maxDrawdownPct.toFixed(2)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          {/* Cumulative Rolling Factor Curves */}
          <Panel
            title="Cumulative Proxy Factor Performance Index (Base = 100)"
            subtitle="Tracks relative compounding of top-ranked factor baskets across the aligned historical window."
          >
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={downsampledCurves} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    minTickGap={45}
                  />
                  <YAxis
                    tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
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
                  {(Object.keys(FACTOR_COLORS) as ProxyFactorId[]).map((fId) => (
                    <Line
                      key={fId}
                      type="monotone"
                      dataKey={fId}
                      name={PROXY_FACTOR_META[fId].shortLabel}
                      stroke={FACTOR_COLORS[fId]}
                      strokeWidth={1.75}
                      dot={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          {/* Exposure Heatmap + Factor Correlation Matrix */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <Panel
              title={`Cross-Sectional Factor Exposure Heatmap & Ranking (${result.asOfDate})`}
              subtitle="Standardized z-scores across universe assets (green = positive exposure, crimson = negative)."
              className="xl:col-span-7"
              noPadding
            >
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-[#1E293B] bg-[#0C1018] text-slate-400 font-sans">
                      <th className="text-left font-medium px-3.5 py-2.5">Rank</th>
                      <th className="text-left font-medium px-3.5 py-2.5">Asset</th>
                      {result.factorCorrelationMatrix.factors.map((f) => (
                        <th key={f} className="text-right font-medium px-3 py-2.5">
                          {PROXY_FACTOR_META[f].shortLabel}
                        </th>
                      ))}
                      <th className="text-right font-medium px-3.5 py-2.5">Composite</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B]/60">
                    {result.assetScores.map((row) => (
                      <tr key={row.datasetId}>
                        <td className="px-3.5 py-2.5 text-slate-400">#{row.rank}</td>
                        <td className="px-3.5 py-2.5 text-slate-100 font-semibold">{row.symbol}</td>
                        {result.factorCorrelationMatrix.factors.map((f) => (
                          <td
                            key={f}
                            className="px-3 py-2.5 text-right text-slate-100"
                            style={{ backgroundColor: heatColorForZ(row.scores[f]) }}
                          >
                            {row.scores[f] >= 0 ? '+' : ''}
                            {row.scores[f].toFixed(2)}
                          </td>
                        ))}
                        <td className="px-3.5 py-2.5 text-right font-semibold text-blue-400">
                          {row.compositeScore >= 0 ? '+' : ''}
                          {row.compositeScore.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>

            <Panel
              title="Factor-to-Factor Return Correlation"
              subtitle="Pairwise Pearson correlation of daily proxy factor portfolio returns."
              className="xl:col-span-5"
              noPadding
            >
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-[#1E293B] bg-[#0C1018] text-slate-400 font-sans">
                      <th className="text-left font-medium px-3 py-2.5">Factor</th>
                      {result.factorCorrelationMatrix.factors.map((f) => (
                        <th key={f} className="text-center font-medium px-2 py-2.5">
                          {PROXY_FACTOR_META[f].shortLabel}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B]/60">
                    {result.factorCorrelationMatrix.factors.map((fRow, i) => (
                      <tr key={fRow}>
                        <td className="px-3 py-2.5 font-sans text-slate-300 whitespace-nowrap">
                          {PROXY_FACTOR_META[fRow].shortLabel}
                        </td>
                        {result.factorCorrelationMatrix.matrix[i].map((val, j) => (
                          <td
                            key={j}
                            className="px-2 py-2.5 text-center text-slate-100"
                            style={{ backgroundColor: heatColorForCorr(val) }}
                          >
                            {val.toFixed(2)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </>
      )}

      <ResearchDisclaimer compact />
    </div>
  );
}
