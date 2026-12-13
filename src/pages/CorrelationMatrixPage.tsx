import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  PageHeader,
  Panel,
  ResearchDisclaimer,
  selectClass,
  WarningNotice,
} from '../components/ui/Primitives';
import { computeCorrelationMatrix, computeRollingPairCorrelation } from '../quant/correlation';
import { ReturnSeriesInput } from '../quant/types';
import { useAlphaForgeStore } from '../store/useAlphaForgeStore';

function corrCellBg(r: number, isDiagonal: boolean): string {
  if (isDiagonal) return 'rgba(30, 41, 59, 0.7)';
  const intensity = Math.min(1, Math.abs(r));
  if (r >= 0) return `rgba(59, 130, 246, ${(intensity * 0.55).toFixed(2)})`;
  return `rgba(239, 68, 68, ${(intensity * 0.55).toFixed(2)})`;
}

export function CorrelationMatrixPage() {
  const state = useAlphaForgeStore();

  const [scope, setScope] = useState<'all' | 'assets' | 'strategies'>('all');
  const [lookback, setLookback] = useState<number | 'all'>(252);
  const [threshold, setThreshold] = useState(0.65);

  const seriesList: ReturnSeriesInput[] = useMemo(() => {
    const assets: ReturnSeriesInput[] = state.datasets.map((ds) => ({
      id: `asset:${ds.id}`,
      name: ds.symbol,
      type: 'asset',
      points: ds.bars.slice(1).map((b, i) => ({
        date: b.date,
        ret: ds.bars[i].close > 0 ? (b.close - ds.bars[i].close) / ds.bars[i].close : 0,
      })),
    }));
    const strategies: ReturnSeriesInput[] = state.backtests.slice(0, 6).map((bt) => ({
      id: `strat:${bt.id}`,
      name: `STRAT: ${bt.strategyName.slice(0, 18)}`,
      type: 'strategy',
      points: bt.equityCurve.slice(1).map((p) => ({
        date: p.date,
        ret: p.dailyReturn,
      })),
    }));

    if (scope === 'assets') return assets;
    if (scope === 'strategies') return strategies;
    return [...assets, ...strategies];
  }, [state.datasets, state.backtests, scope]);

  const [pairAId, setPairAId] = useState<string>(seriesList[0]?.id ?? '');
  const [pairBId, setPairBId] = useState<string>(seriesList[1]?.id ?? seriesList[0]?.id ?? '');

  const effectiveA = seriesList.find((s) => s.id === pairAId) ?? seriesList[0];
  const effectiveB = seriesList.find((s) => s.id === pairBId) ?? seriesList[1] ?? seriesList[0];

  const corrResult = useMemo(
    () => computeCorrelationMatrix(seriesList, lookback, threshold),
    [seriesList, lookback, threshold]
  );

  const rollingPair = useMemo(() => {
    if (!effectiveA || !effectiveB || effectiveA.id === effectiveB.id) return [];
    const raw = computeRollingPairCorrelation(effectiveA, effectiveB, 30);
    return lookback === 'all' ? raw : raw.slice(-lookback);
  }, [effectiveA, effectiveB, lookback]);

  const scatterSample = useMemo(() => {
    const step = rollingPair.length > 220 ? Math.ceil(rollingPair.length / 220) : 1;
    return rollingPair.filter((_, i) => i % step === 0);
  }, [rollingPair]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Correlation Matrix"
        subtitle="Pairwise Pearson return correlation heatmap across imported/sample assets and simulated strategies with rolling dependency inspection."
        meta={[
          `${seriesList.length} Series Included`,
          corrResult.lookbackLabel,
          `High-Corr Flag: |r| ≥ ${threshold.toFixed(2)}`,
        ]}
        actions={
          <>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as 'all' | 'assets' | 'strategies')}
              className={selectClass}
            >
              <option value="all">Assets + Strategies</option>
              <option value="assets">Assets Only</option>
              <option value="strategies">Strategies Only</option>
            </select>
            <select
              value={String(lookback)}
              onChange={(e) =>
                setLookback(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className={selectClass}
            >
              <option value="30">Lookback: 30 Trading Days</option>
              <option value="60">Lookback: 60 Trading Days</option>
              <option value="120">Lookback: 120 Trading Days</option>
              <option value="252">Lookback: 252 Trading Days (1Y)</option>
              <option value="all">Lookback: Full History</option>
            </select>
            <select
              value={String(threshold)}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className={selectClass}
            >
              <option value="0.5">Alert |r| ≥ 0.50</option>
              <option value="0.65">Alert |r| ≥ 0.65</option>
              <option value="0.8">Alert |r| ≥ 0.80</option>
            </select>
          </>
        }
      />

      <WarningNotice messages={corrResult.warnings} />

      {seriesList.length < 2 ? (
        <Panel title="Insufficient Series">
          <p className="text-xs text-slate-400">
            At least 2 return series are required to compute a correlation matrix. Switch scope to
            Assets + Strategies or run multiple backtests first.
          </p>
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Heatmap Matrix */}
            <Panel
              title="Pearson Return Correlation Heatmap"
              subtitle="Click any off-diagonal cell to inspect that pair's 30-day rolling correlation and return scatter below."
              className="xl:col-span-8"
              noPadding
            >
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-[#1E293B] bg-[#0C1018] text-slate-400">
                      <th className="text-left font-sans font-medium px-3 py-2.5">Series</th>
                      {corrResult.seriesNames.map((name, idx) => (
                        <th key={idx} className="text-center font-medium px-2.5 py-2.5 whitespace-nowrap">
                          {name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B]/60">
                    {corrResult.seriesNames.map((rowName, i) => (
                      <tr key={corrResult.seriesIds[i]}>
                        <td className="px-3 py-2.5 font-sans font-medium text-slate-200 whitespace-nowrap bg-[#0C1018]">
                          {rowName}
                        </td>
                        {corrResult.matrix[i].map((val, j) => {
                          const isDiag = i === j;
                          return (
                            <td
                              key={j}
                              onClick={() => {
                                if (!isDiag) {
                                  setPairAId(corrResult.seriesIds[i]);
                                  setPairBId(corrResult.seriesIds[j]);
                                }
                              }}
                              title={`${rowName} vs ${corrResult.seriesNames[j]}: r = ${val.toFixed(3)} (${corrResult.overlapCounts[i][j]} overlapping days)`}
                              style={{ backgroundColor: corrCellBg(val, isDiag) }}
                              className={`px-2.5 py-3 text-center transition-opacity ${
                                isDiag
                                  ? 'text-slate-500'
                                  : 'text-slate-100 cursor-pointer hover:opacity-80 font-medium'
                              }`}
                            >
                              {val.toFixed(2)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>

            {/* High Correlation Detector */}
            <Panel
              title={`High-Correlation Pairs (|r| ≥ ${threshold.toFixed(2)})`}
              subtitle="Highlights concentration overlap or strong inverse hedging relationships."
              className="xl:col-span-4"
            >
              {corrResult.highCorrelationPairs.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">
                  No series pairs exceed |r| ≥ {threshold.toFixed(2)} over {corrResult.lookbackLabel}.
                </p>
              ) : (
                <div className="space-y-2">
                  {corrResult.highCorrelationPairs.map((pair, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setPairAId(pair.idA);
                        setPairBId(pair.idB);
                      }}
                      className="w-full text-left px-3 py-2.5 bg-[#090C11] hover:bg-[#141B26] border border-[#1E293B] rounded-md transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-200 truncate">
                          {pair.nameA} ↔ {pair.nameB}
                        </span>
                        <span
                          className={`font-mono font-semibold ${
                            pair.correlation >= 0 ? 'text-blue-400' : 'text-rose-400'
                          }`}
                        >
                          {pair.correlation >= 0 ? '+' : ''}
                          {pair.correlation.toFixed(3)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {pair.overlapDays} aligned trading days
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          {/* Pair Relationship Explorer */}
          {effectiveA && effectiveB && effectiveA.id !== effectiveB.id && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <Panel
                title={`30-Day Rolling Correlation: ${effectiveA.name} vs ${effectiveB.name}`}
                subtitle="Evaluates whether correlation remains stable or spikes during volatility regimes."
                className="xl:col-span-7"
                right={
                  <div className="flex items-center gap-2">
                    <select
                      value={effectiveA.id}
                      onChange={(e) => setPairAId(e.target.value)}
                      className={`${selectClass} py-1`}
                    >
                      {seriesList.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={effectiveB.id}
                      onChange={(e) => setPairBId(e.target.value)}
                      className={`${selectClass} py-1`}
                    >
                      {seriesList.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                }
              >
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={rollingPair} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                      <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                        minTickGap={45}
                      />
                      <YAxis
                        domain={[-1, 1]}
                        tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                        width={40}
                      />
                      <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#141B26',
                          borderColor: '#2D3B52',
                          borderRadius: 6,
                          fontSize: 12,
                          fontFamily: 'IBM Plex Mono',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="correlation"
                        name="30D Pearson r"
                        stroke="#3B82F6"
                        strokeWidth={1.75}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Panel>

              <Panel
                title={`Daily Return Scatter (${effectiveA.name} vs ${effectiveB.name})`}
                subtitle="Daily return co-movement (%) across aligned dates."
                className="xl:col-span-5"
              >
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                      <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                      <XAxis
                        type="number"
                        dataKey="retA"
                        name={effectiveA.name}
                        unit="%"
                        tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                      />
                      <YAxis
                        type="number"
                        dataKey="retB"
                        name={effectiveB.name}
                        unit="%"
                        tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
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
                      <Scatter data={scatterSample} fill="#3B82F6" fillOpacity={0.65} />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </Panel>
            </div>
          )}
        </>
      )}

      <ResearchDisclaimer compact />
    </div>
  );
}
