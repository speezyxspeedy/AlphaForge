import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Download, ListOrdered, Play, Search, X } from 'lucide-react';
import { CandlestickChart } from '../components/charts/CandlestickChart';
import {
  EmptyState,
  formatCurrency,
  formatNumber,
  formatPct,
  inputClass,
  MetricCell,
  PageHeader,
  Panel,
  primaryBtnClass,
  ResearchDisclaimer,
  secondaryBtnClass,
  selectClass,
} from '../components/ui/Primitives';
import { downloadTextFile } from '../quant/csvParser';
import { Trade } from '../quant/types';
import { getActiveBacktest, useAlphaForgeStore } from '../store/useAlphaForgeStore';

type SortKey = 'id' | 'entryDate' | 'netPnL' | 'returnPct' | 'holdingBars';

export function TradeExplorerPage() {
  const state = useAlphaForgeStore();
  const activeBacktest = getActiveBacktest(state);

  const [query, setQuery] = useState('');
  const [sideFilter, setSideFilter] = useState<'ALL' | 'LONG' | 'SHORT'>('ALL');
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | 'WIN' | 'LOSS'>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('entryDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [selectedTrade, setSelectedTrade] = useState<Trade | null>(null);
  const pageSize = 20;

  const matchingDataset = useMemo(
    () => state.datasets.find((d) => d.id === activeBacktest?.datasetId) ?? null,
    [state.datasets, activeBacktest]
  );

  const filteredTrades = useMemo(() => {
    if (!activeBacktest) return [];
    const q = query.trim().toLowerCase();
    const list = activeBacktest.trades.filter((t) => {
      if (sideFilter !== 'ALL' && t.side !== sideFilter) return false;
      if (outcomeFilter === 'WIN' && t.netPnL <= 0) return false;
      if (outcomeFilter === 'LOSS' && t.netPnL > 0) return false;
      if (
        q &&
        !(
          t.id.toLowerCase().includes(q) ||
          t.entryDate.includes(q) ||
          t.exitDate.includes(q) ||
          t.exitReason.toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      if (sortKey === 'id') return a.id.localeCompare(b.id) * mul;
      if (sortKey === 'entryDate') return a.entryDate.localeCompare(b.entryDate) * mul;
      return (a[sortKey] - b[sortKey]) * mul;
    });
    return list;
  }, [activeBacktest, query, sideFilter, outcomeFilter, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredTrades.length / pageSize));
  const pagedTrades = filteredTrades.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const handleExportCsv = () => {
    if (!activeBacktest) return;
    const header =
      'trade_id,side,signal_date,entry_date,exit_date,entry_price,exit_price,quantity,gross_pnl,fees,slippage,net_pnl,return_pct,holding_bars,exit_reason';
    const rows = filteredTrades.map((t) =>
      [
        t.id,
        t.side,
        t.signalDate,
        t.entryDate,
        t.exitDate,
        t.entryPrice,
        t.exitPrice,
        t.quantity,
        t.grossPnL,
        t.fees,
        t.slippageCost,
        t.netPnL,
        t.returnPct,
        t.holdingBars,
        t.exitReason,
      ].join(',')
    );
    downloadTextFile(
      `alphaforge_trades_${activeBacktest.strategyName.toLowerCase().replace(/\s+/g, '_')}.csv`,
      [header, ...rows].join('\n')
    );
  };

  // Zoomed bars around selected trade for detail drawer chart
  const tradeContextBars = useMemo(() => {
    if (!selectedTrade || !matchingDataset) return [];
    const start = Math.max(0, selectedTrade.entryBarIndex - 20);
    const end = Math.min(matchingDataset.bars.length, selectedTrade.exitBarIndex + 20);
    return matchingDataset.bars.slice(start, end);
  }, [selectedTrade, matchingDataset]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Trade Explorer"
        subtitle="Audit every simulated execution, transaction fee, slippage deduction, and entry/exit bar context."
        meta={
          activeBacktest
            ? [
                activeBacktest.strategyName,
                activeBacktest.datasetName,
                `${activeBacktest.trades.length} Realized Trades`,
              ]
            : ['No Backtest Loaded']
        }
        actions={
          activeBacktest && (
            <>
              {state.backtests.length > 1 && (
                <select
                  value={activeBacktest.id}
                  onChange={(e) => {
                    state.setActiveBacktestId(e.target.value);
                    setSelectedTrade(null);
                    setPage(1);
                  }}
                  className={selectClass}
                >
                  {state.backtests.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.strategyName} ({b.datasetName.split(' ')[0]})
                    </option>
                  ))}
                </select>
              )}
              <button type="button" onClick={handleExportCsv} className={secondaryBtnClass}>
                <Download className="w-3.5 h-3.5" />
                <span>Export Trades CSV</span>
              </button>
            </>
          )
        }
      />

      {!activeBacktest ? (
        <EmptyState
          icon={<ListOrdered className="w-5 h-5" />}
          title="No Simulated Trades to Inspect"
          description="Run a historical backtest first to generate chronological trade records with realized P&L, fees, and holding durations."
          action={
            <button
              type="button"
              onClick={() => {
                state.executeBacktest();
              }}
              className={primaryBtnClass}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run Backtest Now</span>
            </button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <MetricCell
              label="Total Trades"
              value={String(activeBacktest.metrics.totalTrades)}
              sublabel={`${activeBacktest.metrics.winningTrades} Winners · ${activeBacktest.metrics.losingTrades} Losers`}
            />
            <MetricCell
              label="Win Rate"
              value={`${activeBacktest.metrics.winRatePct.toFixed(1)}%`}
              tone={activeBacktest.metrics.winRatePct >= 50 ? 'positive' : 'neutral'}
              sublabel={`Profit Factor ${activeBacktest.metrics.profitFactor.toFixed(2)}`}
            />
            <MetricCell
              label="Average Winner"
              value={formatCurrency(activeBacktest.metrics.avgWin, 0)}
              tone="positive"
              sublabel={formatPct(activeBacktest.metrics.avgWinPct)}
            />
            <MetricCell
              label="Average Loser"
              value={formatCurrency(activeBacktest.metrics.avgLoss, 0)}
              tone="negative"
              sublabel={formatPct(activeBacktest.metrics.avgLossPct, false)}
            />
            <MetricCell
              label="Total Transaction Drag"
              value={formatCurrency(
                activeBacktest.metrics.totalFeesPaid + activeBacktest.metrics.totalSlippagePaid,
                2
              )}
              sublabel={`Fees ${formatCurrency(activeBacktest.metrics.totalFeesPaid, 0)} · Slip ${formatCurrency(activeBacktest.metrics.totalSlippagePaid, 0)}`}
            />
          </div>

          <Panel
            title="Simulated Trade Ledger"
            subtitle="Click any trade row to open execution diagnostics and local candlestick chart context."
            noPadding
            right={
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-44">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
                  <input
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search ID, date, reason..."
                    className={`${inputClass} pl-8 py-1.5`}
                  />
                </div>
                <div className="flex items-center gap-0.5 bg-[#090C11] border border-[#1E293B] rounded-md p-0.5 text-[11px]">
                  {(['ALL', 'WIN', 'LOSS'] as const).map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => {
                        setOutcomeFilter(o);
                        setPage(1);
                      }}
                      className={`px-2 py-1 rounded cursor-pointer ${
                        outcomeFilter === o
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {o === 'ALL' ? 'All' : o === 'WIN' ? 'Winners' : 'Losers'}
                    </button>
                  ))}
                </div>
                <select
                  value={sideFilter}
                  onChange={(e) => {
                    setSideFilter(e.target.value as 'ALL' | 'LONG' | 'SHORT');
                    setPage(1);
                  }}
                  className={`${selectClass} py-1.5`}
                >
                  <option value="ALL">All Sides</option>
                  <option value="LONG">Long Only</option>
                  <option value="SHORT">Short Only</option>
                </select>
              </div>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-[#1E293B] bg-[#0C1018] text-slate-400 font-sans">
                    <th className="text-left font-medium px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('id')}
                        className="inline-flex items-center gap-1 hover:text-slate-200 cursor-pointer"
                      >
                        <span>Trade ID</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="text-left font-medium px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('entryDate')}
                        className="inline-flex items-center gap-1 hover:text-slate-200 cursor-pointer"
                      >
                        <span>Entry</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="text-left font-medium px-3.5 py-2.5">Exit</th>
                    <th className="text-left font-medium px-3.5 py-2.5">Side</th>
                    <th className="text-right font-medium px-3.5 py-2.5">Entry Px</th>
                    <th className="text-right font-medium px-3.5 py-2.5">Exit Px</th>
                    <th className="text-right font-medium px-3.5 py-2.5">Qty</th>
                    <th className="text-right font-medium px-3.5 py-2.5">Gross P&amp;L</th>
                    <th className="text-right font-medium px-3.5 py-2.5">Fees</th>
                    <th className="text-right font-medium px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('netPnL')}
                        className="inline-flex items-center gap-1 hover:text-slate-200 cursor-pointer"
                      >
                        <span>Net P&amp;L</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="text-right font-medium px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('returnPct')}
                        className="inline-flex items-center gap-1 hover:text-slate-200 cursor-pointer"
                      >
                        <span>Return %</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="text-right font-medium px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('holdingBars')}
                        className="inline-flex items-center gap-1 hover:text-slate-200 cursor-pointer"
                      >
                        <span>Duration</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/60">
                  {pagedTrades.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-4 py-8 text-center font-sans text-slate-500">
                        No trades match the active filters.
                      </td>
                    </tr>
                  ) : (
                    pagedTrades.map((t) => {
                      const active = selectedTrade?.id === t.id;
                      return (
                        <tr
                          key={t.id}
                          onClick={() => setSelectedTrade(t)}
                          className={`cursor-pointer transition-colors ${
                            active ? 'bg-blue-600/10' : 'hover:bg-[#141B26]'
                          }`}
                        >
                          <td className="px-3.5 py-2.5 text-slate-200 font-medium">{t.id}</td>
                          <td className="px-3.5 py-2.5 text-slate-300 whitespace-nowrap">
                            {t.entryDate}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-300 whitespace-nowrap">
                            {t.exitDate}
                          </td>
                          <td
                            className={`px-3.5 py-2.5 font-medium ${
                              t.side === 'LONG' ? 'text-emerald-400' : 'text-amber-400'
                            }`}
                          >
                            {t.side}
                          </td>
                          <td className="px-3.5 py-2.5 text-right text-slate-300">
                            {formatNumber(t.entryPrice, 2)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right text-slate-300">
                            {formatNumber(t.exitPrice, 2)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right text-slate-400">
                            {formatNumber(t.quantity, 2)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right text-slate-300">
                            {formatCurrency(t.grossPnL, 2)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right text-slate-400">
                            {formatCurrency(t.fees, 2)}
                          </td>
                          <td
                            className={`px-3.5 py-2.5 text-right font-medium ${
                              t.netPnL >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {formatCurrency(t.netPnL, 2)}
                          </td>
                          <td
                            className={`px-3.5 py-2.5 text-right ${
                              t.returnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {formatPct(t.returnPct)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right text-slate-400 whitespace-nowrap">
                            {t.holdingBars}d ({t.exitReason})
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between px-4 py-2.5 border-t border-[#1E293B] text-xs text-slate-400">
              <span>
                Showing {filteredTrades.length === 0 ? 0 : (page - 1) * pageSize + 1}–
                {Math.min(page * pageSize, filteredTrades.length)} of {filteredTrades.length} trades
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className={`${secondaryBtnClass} py-1 px-2.5`}
                >
                  Prev
                </button>
                <span className="font-mono">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className={`${secondaryBtnClass} py-1 px-2.5`}
                >
                  Next
                </button>
              </div>
            </div>
          </Panel>

          {/* Trade Detail Drawer */}
          {selectedTrade && (
            <Panel
              title={`Trade Inspection: ${selectedTrade.id} (${selectedTrade.side})`}
              subtitle={`Signal observed ${selectedTrade.signalDate} · Filled ${selectedTrade.entryDate} → Exited ${selectedTrade.exitDate} (${selectedTrade.exitReason})`}
              right={
                <button
                  type="button"
                  onClick={() => setSelectedTrade(null)}
                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              }
            >
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <div className="xl:col-span-4 space-y-2.5 text-xs font-mono tabular-nums bg-[#090C11] border border-[#1E293B] rounded-md p-4">
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Signal Bar Close</span>
                    <span className="text-slate-200">{selectedTrade.signalDate}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Entry Execution Date</span>
                    <span className="text-slate-200">{selectedTrade.entryDate}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Exit Execution Date</span>
                    <span className="text-slate-200">{selectedTrade.exitDate}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Exit Trigger</span>
                    <span className="text-blue-400">{selectedTrade.exitReason}</span>
                  </div>
                  <div className="border-t border-[#1E293B] my-2" />
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Entry Fill Price</span>
                    <span className="text-slate-200">{formatNumber(selectedTrade.entryPrice, 4)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Exit Fill Price</span>
                    <span className="text-slate-200">{formatNumber(selectedTrade.exitPrice, 4)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Position Quantity</span>
                    <span className="text-slate-200">{formatNumber(selectedTrade.quantity, 4)}</span>
                  </div>
                  <div className="border-t border-[#1E293B] my-2" />
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Gross P&amp;L</span>
                    <span className="text-slate-200">{formatCurrency(selectedTrade.grossPnL, 2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Commission Fees</span>
                    <span className="text-amber-400">-{formatCurrency(selectedTrade.fees, 2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Adverse Slippage</span>
                    <span className="text-amber-400">
                      -{formatCurrency(selectedTrade.slippageCost, 2)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-[#1E293B] font-semibold">
                    <span className="text-slate-200 font-sans">Realized Net P&amp;L</span>
                    <span
                      className={selectedTrade.netPnL >= 0 ? 'text-emerald-400' : 'text-rose-400'}
                    >
                      {formatCurrency(selectedTrade.netPnL, 2)} ({formatPct(selectedTrade.returnPct)})
                    </span>
                  </div>
                </div>

                <div className="xl:col-span-8">
                  {tradeContextBars.length > 0 && (
                    <CandlestickChart
                      bars={tradeContextBars}
                      trades={[selectedTrade]}
                      highlightTradeId={selectedTrade.id}
                      showSMA
                      height={300}
                    />
                  )}
                </div>
              </div>
            </Panel>
          )}
        </>
      )}

      <ResearchDisclaimer compact />
    </div>
  );
}
