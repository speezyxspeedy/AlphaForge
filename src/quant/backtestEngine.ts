import { calculateATR, resolveOperandSeries } from './indicators';
import {
  calculateCAGR,
  calculateDrawdowns,
  calculateSharpeRatio,
  calculateSortinoRatio,
  mean,
  sampleStdDev,
} from './metrics';
import {
  BacktestAssumptions,
  BacktestResult,
  ConditionGroup,
  ConditionRule,
  Dataset,
  EquityPoint,
  OHLCVBar,
  PerformanceMetrics,
  StrategyConfig,
  Trade,
} from './types';

function evaluateRuleAtBar(
  rule: ConditionRule,
  i: number,
  bars: OHLCVBar[],
  cache: Map<string, number[]>
): boolean {
  const left = resolveOperandSeries(bars, rule.left, cache);
  const right = resolveOperandSeries(bars, rule.right, cache);
  const lNow = left[i];
  const rNow = right[i];
  if (Number.isNaN(lNow) || Number.isNaN(rNow)) return false;

  switch (rule.operator) {
    case '>':
      return lNow > rNow;
    case '<':
      return lNow < rNow;
    case '>=':
      return lNow >= rNow;
    case '<=':
      return lNow <= rNow;
    case 'crosses_above': {
      if (i < 1) return false;
      const lPrev = left[i - 1];
      const rPrev = right[i - 1];
      if (Number.isNaN(lPrev) || Number.isNaN(rPrev)) return false;
      return lPrev <= rPrev && lNow > rNow;
    }
    case 'crosses_below': {
      if (i < 1) return false;
      const lPrev = left[i - 1];
      const rPrev = right[i - 1];
      if (Number.isNaN(lPrev) || Number.isNaN(rPrev)) return false;
      return lPrev >= rPrev && lNow < rNow;
    }
    default:
      return false;
  }
}

function evaluateGroupAtBar(
  group: ConditionGroup,
  i: number,
  bars: OHLCVBar[],
  cache: Map<string, number[]>
): boolean {
  if (group.rules.length === 0) return false;
  if (group.logic === 'AND') {
    return group.rules.every((r) => evaluateRuleAtBar(r, i, bars, cache));
  }
  return group.rules.some((r) => evaluateRuleAtBar(r, i, bars, cache));
}

function evaluateConditionGroups(
  groups: ConditionGroup[],
  combinator: 'AND' | 'OR',
  i: number,
  bars: OHLCVBar[],
  cache: Map<string, number[]>
): boolean {
  const activeGroups = groups.filter((g) => g.rules.length > 0);
  if (activeGroups.length === 0) return false;
  if (combinator === 'AND') {
    return activeGroups.every((g) => evaluateGroupAtBar(g, i, bars, cache));
  }
  return activeGroups.some((g) => evaluateGroupAtBar(g, i, bars, cache));
}

function computeWarmupBars(strategy: StrategyConfig, bars: OHLCVBar[], cache: Map<string, number[]>): number {
  const allRules = [
    ...strategy.entryGroups.flatMap((g) => g.rules),
    ...strategy.exitGroups.flatMap((g) => g.rules),
  ];
  let maxWarmup = 0;
  for (const r of allRules) {
    for (const op of [r.left, r.right]) {
      const s = resolveOperandSeries(bars, op, cache);
      let firstValid = s.findIndex((v) => !Number.isNaN(v));
      if (firstValid === -1) firstValid = bars.length;
      if (firstValid > maxWarmup) maxWarmup = firstValid;
    }
  }
  return maxWarmup;
}

interface OpenPosition {
  side: 'LONG' | 'SHORT';
  entryDate: string;
  signalDate: string;
  entryBarIndex: number;
  entryPrice: number;
  rawEntryFill: number;
  quantity: number;
  entryFee: number;
  entrySlippage: number;
  stopLossPrice: number | null;
  takeProfitPrice: number | null;
}

interface PendingOrder {
  action: 'ENTER_LONG' | 'ENTER_SHORT' | 'EXIT';
  signalDate: string;
  reason: Trade['exitReason'];
}

export interface BacktestOptions {
  annualizationDays?: number;
  riskFreeRatePct?: number;
}

/**
 * Chronological historical backtesting engine.
 * Strict look-ahead prevention:
 * - Indicator values at bar `i` depend only on bars[0..i].
 * - Under default `next_open` execution model, a signal detected at bar `i` close
 *   queues an order that executes at bar `i+1` open (with adverse slippage + fees).
 */
export function runBacktest(
  dataset: Dataset,
  strategy: StrategyConfig,
  options: BacktestOptions = {}
): BacktestResult {
  const annualizationDays = options.annualizationDays ?? 252;
  const riskFreeRatePct = options.riskFreeRatePct ?? 4.0;
  const bars = dataset.bars;
  const warnings: string[] = [];

  if (bars.length < 2) {
    throw new Error('Dataset must contain at least 2 historical bars to run a backtest.');
  }

  if (bars.length < 60) {
    warnings.push(
      `Short dataset (${bars.length} bars): annualized statistics and drawdown metrics have low statistical reliability.`
    );
  }
  if (strategy.executionModel === 'same_close') {
    warnings.push(
      'Same-bar close execution selected: assumes signals computed at the close can be filled instantaneously at that exact closing price. Switch to Next-Bar Open for conservative zero-look-ahead simulation.'
    );
  }

  const indicatorCache = new Map<string, number[]>();
  const atrSeries = calculateATR(bars, 14);
  const warmupBars = computeWarmupBars(strategy, bars, indicatorCache);

  if (warmupBars >= bars.length - 5) {
    warnings.push(
      `Indicator warmup (${warmupBars} bars) consumes nearly the entire dataset (${bars.length} bars). Reduce indicator periods or import a longer history.`
    );
  } else if (warmupBars > bars.length * 0.3) {
    warnings.push(
      `Indicator warmup (${warmupBars} bars) accounts for ${((warmupBars / bars.length) * 100).toFixed(0)}% of the dataset.`
    );
  }

  const feeRate = Math.max(0, strategy.feeBps) / 10_000;
  const slipRate = Math.max(0, strategy.slippageBps) / 10_000;

  let cash = strategy.initialCapital;
  const posRef: { current: OpenPosition | null } = { current: null };
  let pendingOrder: PendingOrder | null = null;
  const trades: Trade[] = [];
  const equityCurve: EquityPoint[] = [];

  let totalFeesPaid = 0;
  let totalSlippagePaid = 0;
  let exposedBars = 0;

  const benchmarkStartPrice = bars[0].close;

  const computeEquityAtPrice = (price: number): { equity: number; posVal: number } => {
    const pos = posRef.current;
    if (!pos) return { equity: cash, posVal: 0 };
    if (pos.side === 'LONG') {
      const posVal = pos.quantity * price;
      return { equity: cash + posVal, posVal };
    }
    // SHORT position: cash holds initial cash + short proceeds; liability is qty * price
    const unrealized = (pos.entryPrice - price) * pos.quantity;
    const posVal = pos.quantity * price;
    return { equity: cash + unrealized, posVal };
  };

  const closePosition = (
    barIndex: number,
    rawFillPrice: number,
    reason: Trade['exitReason']
  ) => {
    const pos = posRef.current;
    if (!pos) return;
    const bar = bars[barIndex];
    const execPrice =
      pos.side === 'LONG'
        ? rawFillPrice * (1 - slipRate)
        : rawFillPrice * (1 + slipRate);
    const exitSlippage = Math.abs(rawFillPrice - execPrice) * pos.quantity;
    const notional = execPrice * pos.quantity;
    const exitFee = notional * feeRate;

    const grossPnL =
      pos.side === 'LONG'
        ? (rawFillPrice - pos.rawEntryFill) * pos.quantity
        : (pos.rawEntryFill - rawFillPrice) * pos.quantity;

    const totalTradeFees = pos.entryFee + exitFee;
    const totalTradeSlippage = pos.entrySlippage + exitSlippage;
    const netPnL =
      (pos.side === 'LONG'
        ? (execPrice - pos.entryPrice) * pos.quantity
        : (pos.entryPrice - execPrice) * pos.quantity) -
      pos.entryFee -
      exitFee;

    if (pos.side === 'LONG') {
      cash += notional - exitFee;
    } else {
      // Cash was reduced only by entryFee when opening short; settle realized PnL minus exitFee
      cash += (pos.entryPrice - execPrice) * pos.quantity - exitFee;
    }

    totalFeesPaid += exitFee;
    totalSlippagePaid += exitSlippage;

    const entryCostBasis = pos.entryPrice * pos.quantity;
    const returnPct = entryCostBasis > 0 ? (netPnL / entryCostBasis) * 100 : 0;
    const holdingDays = Math.max(
      1,
      Math.round((bar.timestamp - bars[pos.entryBarIndex].timestamp) / (1000 * 60 * 60 * 24))
    );

    trades.push({
      id: `T-${String(trades.length + 1).padStart(4, '0')}`,
      side: pos.side,
      entryDate: pos.entryDate,
      exitDate: bar.date,
      entryBarIndex: pos.entryBarIndex,
      exitBarIndex: barIndex,
      signalDate: pos.signalDate,
      entryPrice: Number(pos.entryPrice.toFixed(4)),
      exitPrice: Number(execPrice.toFixed(4)),
      quantity: Number(pos.quantity.toFixed(4)),
      grossPnL: Number(grossPnL.toFixed(2)),
      fees: Number(totalTradeFees.toFixed(2)),
      slippageCost: Number(totalTradeSlippage.toFixed(2)),
      netPnL: Number(netPnL.toFixed(2)),
      returnPct: Number(returnPct.toFixed(3)),
      holdingBars: Math.max(1, barIndex - pos.entryBarIndex),
      holdingDays,
      exitReason: reason,
    });

    posRef.current = null;
  };

  const openPosition = (
    side: 'LONG' | 'SHORT',
    barIndex: number,
    rawFillPrice: number,
    signalDate: string
  ) => {
    if (posRef.current || rawFillPrice <= 0) return;
    const bar = bars[barIndex];
    const execPrice =
      side === 'LONG' ? rawFillPrice * (1 + slipRate) : rawFillPrice * (1 - slipRate);
    if (execPrice <= 0) return;

    const currentEquity = cash;
    if (currentEquity <= 0) return;

    let targetNotional = 0;
    if (strategy.positionSizing === 'percent_equity') {
      const pct = Math.max(1, Math.min(100, strategy.positionSizeValue)) / 100;
      targetNotional = currentEquity * pct;
    } else if (strategy.positionSizing === 'fixed_amount') {
      targetNotional = Math.min(currentEquity * 0.99, Math.max(0, strategy.positionSizeValue));
    } else {
      // ATR risk-based sizing: risk X% of equity over (atrRiskMultiplier * ATR)
      const atrVal = atrSeries[Math.max(0, barIndex - 1)];
      const riskDollars = currentEquity * (Math.max(0.1, Math.min(10, strategy.positionSizeValue)) / 100);
      const stopDist =
        Number.isFinite(atrVal) && atrVal > 0
          ? atrVal * (strategy.atrRiskMultiplier ?? 2)
          : execPrice * 0.03;
      const qtyByRisk = riskDollars / stopDist;
      targetNotional = Math.min(currentEquity * 0.98, qtyByRisk * execPrice);
    }

    // Account for entry fee so cash does not go negative on long entry
    const maxAffordableNotional = currentEquity / (1 + feeRate);
    const actualNotional = Math.min(targetNotional, maxAffordableNotional);
    if (actualNotional < 10) return;

    const quantity = actualNotional / execPrice;
    const entryFee = actualNotional * feeRate;
    const entrySlippage = Math.abs(execPrice - rawFillPrice) * quantity;

    if (side === 'LONG') {
      cash -= actualNotional + entryFee;
    } else {
      cash -= entryFee;
    }

    totalFeesPaid += entryFee;
    totalSlippagePaid += entrySlippage;

    const slPct = strategy.stopLossPct && strategy.stopLossPct > 0 ? strategy.stopLossPct / 100 : null;
    const tpPct = strategy.takeProfitPct && strategy.takeProfitPct > 0 ? strategy.takeProfitPct / 100 : null;

    const stopLossPrice =
      slPct !== null
        ? side === 'LONG'
          ? execPrice * (1 - slPct)
          : execPrice * (1 + slPct)
        : null;
    const takeProfitPrice =
      tpPct !== null
        ? side === 'LONG'
          ? execPrice * (1 + tpPct)
          : execPrice * (1 - tpPct)
        : null;

    posRef.current = {
      side,
      entryDate: bar.date,
      signalDate,
      entryBarIndex: barIndex,
      entryPrice: execPrice,
      rawEntryFill: rawFillPrice,
      quantity,
      entryFee,
      entrySlippage,
      stopLossPrice,
      takeProfitPrice,
    };
  };

  let prevEquity = strategy.initialCapital;
  let prevBenchmarkEquity = strategy.initialCapital;

  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];

    // 1. Execute any pending order from prior bar's close signal at THIS bar's open (no look-ahead)
    if (pendingOrder && strategy.executionModel === 'next_open') {
      const order = pendingOrder;
      pendingOrder = null;
      if (order.action === 'EXIT' && posRef.current) {
        closePosition(i, bar.open, order.reason);
      } else if (order.action === 'ENTER_LONG') {
        if (posRef.current && posRef.current.side === 'SHORT') {
          closePosition(i, bar.open, 'Signal');
        }
        if (!posRef.current) {
          openPosition('LONG', i, bar.open, order.signalDate);
        }
      } else if (order.action === 'ENTER_SHORT') {
        if (posRef.current && posRef.current.side === 'LONG') {
          closePosition(i, bar.open, 'Signal');
        }
        if (!posRef.current && strategy.direction === 'long_short') {
          openPosition('SHORT', i, bar.open, order.signalDate);
        }
      }
    }

    // 2. Check intrabar Stop-Loss / Take-Profit on open position
    // Conservatively evaluate Stop-Loss before Take-Profit if both levels fall inside bar [low, high].
    if (posRef.current) {
      const curPos = posRef.current;
      if (curPos.side === 'LONG') {
        if (curPos.stopLossPrice !== null && bar.low <= curPos.stopLossPrice) {
          const fill = Math.min(bar.open, curPos.stopLossPrice);
          closePosition(i, fill, 'Stop-Loss');
        } else if (curPos.takeProfitPrice !== null && bar.high >= curPos.takeProfitPrice) {
          const fill = Math.max(bar.open, curPos.takeProfitPrice);
          closePosition(i, fill, 'Take-Profit');
        }
      } else {
        if (curPos.stopLossPrice !== null && bar.high >= curPos.stopLossPrice) {
          const fill = Math.max(bar.open, curPos.stopLossPrice);
          closePosition(i, fill, 'Stop-Loss');
        } else if (curPos.takeProfitPrice !== null && bar.low <= curPos.takeProfitPrice) {
          const fill = Math.min(bar.open, curPos.takeProfitPrice);
          closePosition(i, fill, 'Take-Profit');
        }
      }
    }

    // 3. Evaluate strategy signals strictly at bar close using indicators up to bar `i`
    const isLastBar = i === bars.length - 1;
    if (i >= warmupBars && !isLastBar) {
      const entrySignal = evaluateConditionGroups(
        strategy.entryGroups,
        strategy.entryGroupCombinator,
        i,
        bars,
        indicatorCache
      );
      const exitSignal = evaluateConditionGroups(
        strategy.exitGroups,
        strategy.exitGroupCombinator,
        i,
        bars,
        indicatorCache
      );

      if (strategy.executionModel === 'same_close') {
        if (posRef.current) {
          if (posRef.current.side === 'LONG' && exitSignal) {
            closePosition(i, bar.close, 'Signal');
            if (strategy.direction === 'long_short') {
              openPosition('SHORT', i, bar.close, bar.date);
            }
          } else if (posRef.current.side === 'SHORT' && entrySignal) {
            closePosition(i, bar.close, 'Signal');
            openPosition('LONG', i, bar.close, bar.date);
          }
        } else {
          if (entrySignal) {
            openPosition('LONG', i, bar.close, bar.date);
          } else if (exitSignal && strategy.direction === 'long_short') {
            openPosition('SHORT', i, bar.close, bar.date);
          }
        }
      } else {
        // Default next_open execution: queue for bar i+1 open
        if (posRef.current) {
          if (posRef.current.side === 'LONG' && exitSignal) {
            pendingOrder =
              strategy.direction === 'long_short'
                ? { action: 'ENTER_SHORT', signalDate: bar.date, reason: 'Signal' }
                : { action: 'EXIT', signalDate: bar.date, reason: 'Signal' };
          } else if (posRef.current.side === 'SHORT' && entrySignal) {
            pendingOrder = { action: 'ENTER_LONG', signalDate: bar.date, reason: 'Signal' };
          }
        } else {
          if (entrySignal) {
            pendingOrder = { action: 'ENTER_LONG', signalDate: bar.date, reason: 'Signal' };
          } else if (exitSignal && strategy.direction === 'long_short') {
            pendingOrder = { action: 'ENTER_SHORT', signalDate: bar.date, reason: 'Signal' };
          }
        }
      }
    }

    // 4. Close any open position on final bar so P&L is fully realized
    if (isLastBar && posRef.current) {
      closePosition(i, bar.close, 'End of Data');
    }

    // 5. Mark-to-market equity at bar close
    const { equity, posVal } = computeEquityAtPrice(bar.close);
    const benchmarkEquity =
      benchmarkStartPrice > 0
        ? strategy.initialCapital * (bar.close / benchmarkStartPrice)
        : strategy.initialCapital;

    const dailyReturn = i === 0 || prevEquity <= 0 ? 0 : (equity - prevEquity) / prevEquity;
    const benchmarkReturn =
      i === 0 || prevBenchmarkEquity <= 0
        ? 0
        : (benchmarkEquity - prevBenchmarkEquity) / prevBenchmarkEquity;

    const exposure = equity > 0 ? posVal / equity : 0;
    if (exposure > 0.001) exposedBars++;

    equityCurve.push({
      date: bar.date,
      timestamp: bar.timestamp,
      equity: Number(equity.toFixed(2)),
      cash: Number(cash.toFixed(2)),
      positionValue: Number(posVal.toFixed(2)),
      drawdown: 0,
      drawdownPct: 0,
      dailyReturn,
      benchmarkEquity: Number(benchmarkEquity.toFixed(2)),
      benchmarkReturn,
      exposure,
    });

    prevEquity = equity;
    prevBenchmarkEquity = benchmarkEquity;
  }

  // Fill drawdown series
  const ddStats = calculateDrawdowns(equityCurve.map((p) => p.equity));
  for (let i = 0; i < equityCurve.length; i++) {
    equityCurve[i].drawdown = Number(ddStats.drawdowns[i].toFixed(2));
    equityCurve[i].drawdownPct = Number(ddStats.drawdownPcts[i].toFixed(3));
  }

  // Performance metrics
  const finalEquity = equityCurve[equityCurve.length - 1]?.equity ?? strategy.initialCapital;
  const totalReturnPct = ((finalEquity - strategy.initialCapital) / strategy.initialCapital) * 100;
  const finalBenchmark =
    equityCurve[equityCurve.length - 1]?.benchmarkEquity ?? strategy.initialCapital;
  const benchmarkTotalReturnPct =
    ((finalBenchmark - strategy.initialCapital) / strategy.initialCapital) * 100;

  const tradingDays = Math.max(1, equityCurve.length - 1);
  const cagrPct = calculateCAGR(strategy.initialCapital, finalEquity, tradingDays, annualizationDays);
  const dailyReturns = equityCurve.slice(1).map((p) => p.dailyReturn);
  const annualizedReturnPct = mean(dailyReturns) * annualizationDays * 100;
  const annualizedVolatilityPct = sampleStdDev(dailyReturns) * Math.sqrt(annualizationDays) * 100;
  const sharpeRatio = calculateSharpeRatio(dailyReturns, riskFreeRatePct, annualizationDays);
  const sortinoRatio = calculateSortinoRatio(dailyReturns, riskFreeRatePct, annualizationDays);
  const calmarRatio =
    ddStats.maxDrawdownPct > 0.01 ? cagrPct / ddStats.maxDrawdownPct : 0;

  const winners = trades.filter((t) => t.netPnL > 0);
  const losers = trades.filter((t) => t.netPnL <= 0);
  const grossProfit = winners.reduce((s, t) => s + t.netPnL, 0);
  const grossLoss = Math.abs(losers.reduce((s, t) => s + t.netPnL, 0));
  const profitFactor =
    grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99.99 : 0;

  const winRatePct = trades.length > 0 ? (winners.length / trades.length) * 100 : 0;
  const avgWin = winners.length > 0 ? grossProfit / winners.length : 0;
  const avgLoss = losers.length > 0 ? -grossLoss / losers.length : 0;
  const avgWinPct =
    winners.length > 0 ? winners.reduce((s, t) => s + t.returnPct, 0) / winners.length : 0;
  const avgLossPct =
    losers.length > 0 ? losers.reduce((s, t) => s + t.returnPct, 0) / losers.length : 0;
  const expectancy =
    trades.length > 0 ? trades.reduce((s, t) => s + t.netPnL, 0) / trades.length : 0;
  const exposurePct = (exposedBars / Math.max(1, equityCurve.length)) * 100;

  if (trades.length === 0) {
    warnings.push(
      'Zero trades were triggered during this period. Inspect entry conditions or indicator warmup periods.'
    );
  } else if (trades.length < 10) {
    warnings.push(
      `Low trade count (${trades.length} trades): win rate, profit factor, and expectancy carry high sampling error.`
    );
  }

  const metrics: PerformanceMetrics = {
    totalReturnPct: Number(totalReturnPct.toFixed(2)),
    annualizedReturnPct: Number(annualizedReturnPct.toFixed(2)),
    cagrPct: Number(cagrPct.toFixed(2)),
    benchmarkTotalReturnPct: Number(benchmarkTotalReturnPct.toFixed(2)),
    excessReturnPct: Number((totalReturnPct - benchmarkTotalReturnPct).toFixed(2)),
    sharpeRatio: Number(sharpeRatio.toFixed(2)),
    sortinoRatio: Number(sortinoRatio.toFixed(2)),
    calmarRatio: Number(calmarRatio.toFixed(2)),
    maxDrawdownPct: Number(ddStats.maxDrawdownPct.toFixed(2)),
    maxDrawdownDurationBars: ddStats.maxDrawdownDurationBars,
    annualizedVolatilityPct: Number(annualizedVolatilityPct.toFixed(2)),
    winRatePct: Number(winRatePct.toFixed(1)),
    profitFactor: Number(profitFactor.toFixed(2)),
    avgWin: Number(avgWin.toFixed(2)),
    avgLoss: Number(avgLoss.toFixed(2)),
    avgWinPct: Number(avgWinPct.toFixed(2)),
    avgLossPct: Number(avgLossPct.toFixed(2)),
    expectancy: Number(expectancy.toFixed(2)),
    totalTrades: trades.length,
    winningTrades: winners.length,
    losingTrades: losers.length,
    exposurePct: Number(exposurePct.toFixed(1)),
    totalFeesPaid: Number(totalFeesPaid.toFixed(2)),
    totalSlippagePaid: Number(totalSlippagePaid.toFixed(2)),
    finalEquity: Number(finalEquity.toFixed(2)),
    initialCapital: strategy.initialCapital,
    tradingDays,
  };

  const assumptions: BacktestAssumptions = {
    executionModel: strategy.executionModel,
    feeBps: strategy.feeBps,
    slippageBps: strategy.slippageBps,
    annualizationDays,
    riskFreeRatePct,
    lookAheadProtection:
      strategy.executionModel === 'next_open'
        ? 'Strictly causal indicators; signals evaluated at bar t close execute at bar t+1 open.'
        : 'Indicators are causal, but same-bar close fill assumes zero latency between close price observation and fill.',
    missingDataPolicy:
      'Irregular calendar gaps (weekends/holidays) are preserved chronologically without synthetic forward-fill interpolation.',
    warmupBars,
  };

  return {
    id: `bt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    strategyId: strategy.id,
    strategyName: strategy.name,
    datasetId: dataset.id,
    datasetName: dataset.name,
    datasetSource: dataset.source,
    runAt: new Date().toISOString(),
    assumptions,
    metrics,
    equityCurve,
    trades,
    warnings,
  };
}
