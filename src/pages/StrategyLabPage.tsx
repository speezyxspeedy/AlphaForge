import React, { useEffect, useState } from 'react';
import { Copy, Play, Plus, Save, Trash2 } from 'lucide-react';
import {
  inputClass,
  PageHeader,
  Panel,
  primaryBtnClass,
  ResearchDisclaimer,
  secondaryBtnClass,
  selectClass,
} from '../components/ui/Primitives';
import { formatOperandLabel } from '../quant/indicators';
import { createDefaultStrategyTemplates } from '../quant/strategyTemplates';
import {
  ComparisonOperator,
  ConditionGroup,
  ConditionRule,
  IndicatorType,
  OperandSpec,
  StrategyConfig,
} from '../quant/types';
import { getActiveDataset, getActiveStrategy, useAlphaForgeStore } from '../store/useAlphaForgeStore';

const INDICATOR_OPTIONS: { value: IndicatorType; label: string }[] = [
  { value: 'PRICE', label: 'Price (OHLC)' },
  { value: 'SMA', label: 'SMA (Simple Moving Avg)' },
  { value: 'EMA', label: 'EMA (Exponential Moving Avg)' },
  { value: 'RSI', label: 'RSI (Relative Strength Index)' },
  { value: 'MACD_LINE', label: 'MACD Line' },
  { value: 'MACD_SIGNAL', label: 'MACD Signal' },
  { value: 'MACD_HIST', label: 'MACD Histogram' },
  { value: 'BB_UPPER', label: 'Bollinger Upper Band' },
  { value: 'BB_MIDDLE', label: 'Bollinger Middle Band' },
  { value: 'BB_LOWER', label: 'Bollinger Lower Band' },
  { value: 'ATR', label: 'ATR (Average True Range)' },
  { value: 'MOMENTUM', label: 'Momentum (ROC %)' },
  { value: 'VOLUME', label: 'Volume' },
  { value: 'VOLUME_MA', label: 'Volume Moving Avg' },
  { value: 'HIGHEST_HIGH', label: 'Prior N-Bar Highest High' },
  { value: 'LOWEST_LOW', label: 'Prior N-Bar Lowest Low' },
  { value: 'CONSTANT', label: 'Constant Number' },
];

const OPERATOR_OPTIONS: { value: ComparisonOperator; label: string }[] = [
  { value: '>', label: 'Greater Than (>)' },
  { value: '<', label: 'Less Than (<)' },
  { value: '>=', label: 'Greater or Equal (>=)' },
  { value: '<=', label: 'Less or Equal (<=)' },
  { value: 'crosses_above', label: 'Crosses Above' },
  { value: 'crosses_below', label: 'Crosses Below' },
];

function defaultSpecForType(type: IndicatorType): OperandSpec {
  switch (type) {
    case 'PRICE':
      return { type, priceField: 'close' };
    case 'CONSTANT':
      return { type, value: 50 };
    case 'SMA':
    case 'EMA':
    case 'VOLUME_MA':
    case 'HIGHEST_HIGH':
    case 'LOWEST_LOW':
      return { type, period: 20 };
    case 'RSI':
    case 'ATR':
    case 'MOMENTUM':
      return { type, period: 14 };
    case 'MACD_LINE':
    case 'MACD_SIGNAL':
    case 'MACD_HIST':
      return { type, fastPeriod: 12, slowPeriod: 26, signalPeriod: 9 };
    case 'BB_UPPER':
    case 'BB_MIDDLE':
    case 'BB_LOWER':
      return { type, period: 20, stdDev: 2 };
    default:
      return { type };
  }
}

function OperandEditor({
  spec,
  onChange,
}: {
  spec: OperandSpec;
  onChange: (next: OperandSpec) => void;
}) {
  const needsPeriod = [
    'SMA',
    'EMA',
    'RSI',
    'BB_UPPER',
    'BB_MIDDLE',
    'BB_LOWER',
    'ATR',
    'MOMENTUM',
    'VOLUME_MA',
    'HIGHEST_HIGH',
    'LOWEST_LOW',
  ].includes(spec.type);
  const needsStdDev = ['BB_UPPER', 'BB_LOWER'].includes(spec.type);
  const needsMacd = ['MACD_LINE', 'MACD_SIGNAL', 'MACD_HIST'].includes(spec.type);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <select
        value={spec.type}
        onChange={(e) => onChange(defaultSpecForType(e.target.value as IndicatorType))}
        className={`${selectClass} py-1.5 text-xs`}
      >
        {INDICATOR_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>

      {spec.type === 'PRICE' && (
        <select
          value={spec.priceField ?? 'close'}
          onChange={(e) =>
            onChange({ ...spec, priceField: e.target.value as OperandSpec['priceField'] })
          }
          className={`${selectClass} py-1.5 text-xs w-24`}
        >
          <option value="close">Close</option>
          <option value="open">Open</option>
          <option value="high">High</option>
          <option value="low">Low</option>
        </select>
      )}

      {spec.type === 'CONSTANT' && (
        <input
          type="number"
          step="any"
          value={spec.value ?? 0}
          onChange={(e) => onChange({ ...spec, value: Number(e.target.value) })}
          className={`${inputClass} py-1.5 w-20 font-mono`}
        />
      )}

      {needsPeriod && (
        <div className="flex items-center gap-1">
          <span className="text-[11px] text-slate-500">N=</span>
          <input
            type="number"
            min={2}
            max={250}
            value={spec.period ?? 20}
            onChange={(e) => onChange({ ...spec, period: Math.max(2, Number(e.target.value)) })}
            className={`${inputClass} py-1.5 w-16 font-mono`}
          />
        </div>
      )}

      {needsStdDev && (
        <div className="flex items-center gap-1">
          <span className="text-[11px] text-slate-500">σ=</span>
          <input
            type="number"
            step="0.25"
            min={0.5}
            max={4}
            value={spec.stdDev ?? 2}
            onChange={(e) => onChange({ ...spec, stdDev: Number(e.target.value) })}
            className={`${inputClass} py-1.5 w-16 font-mono`}
          />
        </div>
      )}

      {needsMacd && (
        <div className="flex items-center gap-1 text-[11px] text-slate-500 font-mono">
          <input
            type="number"
            min={2}
            max={100}
            value={spec.fastPeriod ?? 12}
            onChange={(e) => onChange({ ...spec, fastPeriod: Number(e.target.value) })}
            className={`${inputClass} py-1.5 w-14 font-mono`}
            title="Fast EMA"
          />
          <span>/</span>
          <input
            type="number"
            min={4}
            max={200}
            value={spec.slowPeriod ?? 26}
            onChange={(e) => onChange({ ...spec, slowPeriod: Number(e.target.value) })}
            className={`${inputClass} py-1.5 w-14 font-mono`}
            title="Slow EMA"
          />
          <span>/</span>
          <input
            type="number"
            min={2}
            max={60}
            value={spec.signalPeriod ?? 9}
            onChange={(e) => onChange({ ...spec, signalPeriod: Number(e.target.value) })}
            className={`${inputClass} py-1.5 w-14 font-mono`}
            title="Signal EMA"
          />
        </div>
      )}
    </div>
  );
}

function ConditionBuilderSection({
  title,
  groups,
  combinator,
  onChangeGroups,
  onChangeCombinator,
}: {
  title: string;
  groups: ConditionGroup[];
  combinator: 'AND' | 'OR';
  onChangeGroups: (groups: ConditionGroup[]) => void;
  onChangeCombinator: (c: 'AND' | 'OR') => void;
}) {
  const addGroup = () => {
    const newGroup: ConditionGroup = {
      id: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      logic: 'AND',
      rules: [
        {
          id: `rule-${Date.now()}`,
          left: { type: 'SMA', period: 20 },
          operator: '>',
          right: { type: 'SMA', period: 50 },
        },
      ],
    };
    onChangeGroups([...groups, newGroup]);
  };

  const updateGroup = (gIdx: number, patch: Partial<ConditionGroup>) => {
    onChangeGroups(groups.map((g, i) => (i === gIdx ? { ...g, ...patch } : g)));
  };

  const deleteGroup = (gIdx: number) => {
    if (groups.length <= 1) return;
    onChangeGroups(groups.filter((_, i) => i !== gIdx));
  };

  const addRule = (gIdx: number) => {
    const newRule: ConditionRule = {
      id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      left: { type: 'RSI', period: 14 },
      operator: '<',
      right: { type: 'CONSTANT', value: 70 },
    };
    updateGroup(gIdx, { rules: [...groups[gIdx].rules, newRule] });
  };

  const updateRule = (gIdx: number, rIdx: number, patch: Partial<ConditionRule>) => {
    const updatedRules = groups[gIdx].rules.map((r, i) => (i === rIdx ? { ...r, ...patch } : r));
    updateGroup(gIdx, { rules: updatedRules });
  };

  const deleteRule = (gIdx: number, rIdx: number) => {
    if (groups[gIdx].rules.length <= 1) return;
    updateGroup(gIdx, { rules: groups[gIdx].rules.filter((_, i) => i !== rIdx) });
  };

  return (
    <Panel
      title={title}
      subtitle="Combine logical AND/OR rule groups evaluated causally at each bar close."
      right={
        <div className="flex items-center gap-2">
          {groups.length > 1 && (
            <div className="flex items-center gap-1 bg-[#090C11] border border-[#1E293B] rounded-md p-0.5 text-[11px]">
              {(['AND', 'OR'] as const).map((op) => (
                <button
                  key={op}
                  type="button"
                  onClick={() => onChangeCombinator(op)}
                  className={`px-2 py-1 rounded cursor-pointer font-mono ${
                    combinator === op ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Groups: {op}
                </button>
              ))}
            </div>
          )}
          <button type="button" onClick={addGroup} className={`${secondaryBtnClass} py-1.5 px-2.5`}>
            <Plus className="w-3.5 h-3.5" />
            <span>Add Group</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {groups.map((grp, gIdx) => (
          <div
            key={grp.id}
            className="bg-[#090C11] border border-[#1E293B] rounded-md p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1E293B]/70">
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-medium text-slate-300">Group {gIdx + 1}</span>
                <div className="flex items-center gap-0.5 bg-[#0F141D] border border-[#1E293B] rounded p-0.5 text-[11px]">
                  {(['AND', 'OR'] as const).map((logic) => (
                    <button
                      key={logic}
                      type="button"
                      onClick={() => updateGroup(gIdx, { logic })}
                      className={`px-2 py-0.5 rounded font-mono cursor-pointer ${
                        grp.logic === logic
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {logic}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => addRule(gIdx)}
                  className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Rule</span>
                </button>
                {groups.length > 1 && (
                  <button
                    type="button"
                    onClick={() => deleteGroup(gIdx)}
                    className="text-slate-500 hover:text-rose-400 cursor-pointer"
                    title="Delete group"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              {grp.rules.map((rule, rIdx) => (
                <div
                  key={rule.id}
                  className="flex flex-wrap items-center gap-2 p-2.5 bg-[#0F141D] border border-[#1E293B]/80 rounded"
                >
                  {rIdx > 0 && (
                    <span className="text-[11px] font-mono text-blue-400 pr-1">{grp.logic}</span>
                  )}
                  <OperandEditor
                    spec={rule.left}
                    onChange={(left) => updateRule(gIdx, rIdx, { left })}
                  />
                  <select
                    value={rule.operator}
                    onChange={(e) =>
                      updateRule(gIdx, rIdx, {
                        operator: e.target.value as ComparisonOperator,
                      })
                    }
                    className={`${selectClass} py-1.5 text-xs font-mono text-blue-300`}
                  >
                    {OPERATOR_OPTIONS.map((op) => (
                      <option key={op.value} value={op.value}>
                        {op.label}
                      </option>
                    ))}
                  </select>
                  <OperandEditor
                    spec={rule.right}
                    onChange={(right) => updateRule(gIdx, rIdx, { right })}
                  />
                  {grp.rules.length > 1 && (
                    <button
                      type="button"
                      onClick={() => deleteRule(gIdx, rIdx)}
                      className="ml-auto p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                      title="Remove rule"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function StrategyLabPage() {
  const state = useAlphaForgeStore();
  const activeStrategy = getActiveStrategy(state);
  const activeDataset = getActiveDataset(state);

  const [draft, setDraft] = useState<StrategyConfig>(() =>
    JSON.parse(JSON.stringify(activeStrategy))
  );
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    if (activeStrategy && activeStrategy.id !== draft.id) {
      setDraft(JSON.parse(JSON.stringify(activeStrategy)));
    }
  }, [activeStrategy?.id]);

  const templates = createDefaultStrategyTemplates();

  const handleSave = () => {
    state.saveStrategy(draft);
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 1800);
  };

  const handleSaveAndRun = () => {
    state.saveStrategy(draft);
    state.executeBacktest(draft.id, activeDataset.id);
    state.setActivePage('backtest');
  };

  const handleCreateFromTemplate = (tpl: StrategyConfig) => {
    const now = new Date().toISOString();
    const fresh: StrategyConfig = {
      ...JSON.parse(JSON.stringify(tpl)),
      id: `strat-${Date.now()}`,
      name: `${tpl.name} (Custom)`,
      initialCapital: state.settings.defaultInitialCapital,
      feeBps: state.settings.defaultFeeBps,
      slippageBps: state.settings.defaultSlippageBps,
      createdAt: now,
      updatedAt: now,
    };
    state.saveStrategy(fresh);
    setDraft(fresh);
  };

  const formatSummaryExpression = (groups: ConditionGroup[], comb: 'AND' | 'OR') =>
    groups
      .map(
        (g) =>
          `(${g.rules
            .map(
              (r) =>
                `${formatOperandLabel(r.left)} ${r.operator.replace('_', ' ')} ${formatOperandLabel(r.right)}`
            )
            .join(` ${g.logic} `)})`
      )
      .join(` ${comb} `);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Strategy Lab"
        subtitle="Configure systematic indicator conditions, risk controls, position sizing, and execution cost assumptions."
        meta={[
          `Active Dataset: ${activeDataset?.symbol}`,
          `${state.strategies.length} Saved Strategies`,
        ]}
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                const copy = state.duplicateStrategy(draft.id);
                if (copy) setDraft(JSON.parse(JSON.stringify(copy)));
              }}
              className={secondaryBtnClass}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Duplicate</span>
            </button>
            <button type="button" onClick={handleSave} className={secondaryBtnClass}>
              <Save className="w-3.5 h-3.5" />
              <span>{savedFeedback ? 'Saved' : 'Save Strategy'}</span>
            </button>
            <button type="button" onClick={handleSaveAndRun} className={primaryBtnClass}>
              <Play className="w-3.5 h-3.5" />
              <span>Save & Run Backtest</span>
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Rail: Saved Strategies + Templates */}
        <div className="xl:col-span-3 space-y-4">
          <Panel title="Saved Strategies" noPadding>
            <div className="divide-y divide-[#1E293B]/70 max-h-[360px] overflow-y-auto">
              {state.strategies.map((st) => {
                const selected = st.id === draft.id;
                return (
                  <div
                    key={st.id}
                    onClick={() => {
                      state.setActiveStrategy(st.id);
                      setDraft(JSON.parse(JSON.stringify(st)));
                    }}
                    className={`px-4 py-3 cursor-pointer transition-colors flex items-start justify-between gap-2 ${
                      selected ? 'bg-blue-600/10' : 'hover:bg-[#141B26]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-medium truncate ${
                          selected ? 'text-blue-400' : 'text-slate-200'
                        }`}
                      >
                        {st.name}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {st.direction === 'long_short' ? 'Long/Short' : 'Long-Only'} · SL{' '}
                        {st.stopLossPct ? `${st.stopLossPct}%` : 'Off'} · Fee {st.feeBps}bps
                      </div>
                    </div>
                    {state.strategies.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          state.deleteStrategy(st.id);
                        }}
                        className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                        title="Delete strategy"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </Panel>

          <Panel
            title="Strategy Templates"
            subtitle="Clone any institutional baseline into your library."
            noPadding
          >
            <div className="divide-y divide-[#1E293B]/70">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleCreateFromTemplate(tpl)}
                  className="w-full text-left px-4 py-2.5 hover:bg-[#141B26] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-200">{tpl.name}</span>
                    <Plus className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                    {tpl.description}
                  </p>
                </button>
              ))}
            </div>
          </Panel>
        </div>

        {/* Right Main Editor */}
        <div className="xl:col-span-9 space-y-5">
          {/* Strategy Metadata & Readable Logic Preview */}
          <Panel title="Strategy Definition">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Strategy Name</label>
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Trading Direction</label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['long_only', 'Long-Only'],
                      ['long_short', 'Long / Short'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setDraft({ ...draft, direction: val })}
                      className={`py-2 px-3 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
                        draft.direction === val
                          ? 'bg-blue-600/15 text-blue-400 border-blue-500/40'
                          : 'bg-[#090C11] text-slate-400 border-[#1E293B] hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs text-slate-400 mb-1">Research Notes / Hypothesis</label>
                <input
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="mt-4 pt-3.5 border-t border-[#1E293B] grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] font-mono">
              <div className="bg-[#090C11] border border-[#1E293B] rounded px-3 py-2">
                <span className="text-emerald-400">ENTRY: </span>
                <span className="text-slate-300">
                  {formatSummaryExpression(draft.entryGroups, draft.entryGroupCombinator)}
                </span>
              </div>
              <div className="bg-[#090C11] border border-[#1E293B] rounded px-3 py-2">
                <span className="text-rose-400">EXIT: </span>
                <span className="text-slate-300">
                  {formatSummaryExpression(draft.exitGroups, draft.exitGroupCombinator)}
                </span>
              </div>
            </div>
          </Panel>

          {/* Visual Entry & Exit Builders */}
          <ConditionBuilderSection
            title="Entry Conditions (Long Signal)"
            groups={draft.entryGroups}
            combinator={draft.entryGroupCombinator}
            onChangeGroups={(entryGroups) => setDraft({ ...draft, entryGroups })}
            onChangeCombinator={(entryGroupCombinator) =>
              setDraft({ ...draft, entryGroupCombinator })
            }
          />

          <ConditionBuilderSection
            title={
              draft.direction === 'long_short'
                ? 'Exit / Short Reversal Conditions'
                : 'Exit Conditions (Close Long)'
            }
            groups={draft.exitGroups}
            combinator={draft.exitGroupCombinator}
            onChangeGroups={(exitGroups) => setDraft({ ...draft, exitGroups })}
            onChangeCombinator={(exitGroupCombinator) =>
              setDraft({ ...draft, exitGroupCombinator })
            }
          />

          {/* Risk, Position Sizing & Execution Assumptions */}
          <Panel
            title="Risk Controls, Position Sizing & Execution Assumptions"
            subtitle="All fees, adverse slippage, and intrabar stop-loss checks are deducted from realized equity."
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Initial Capital ($)</label>
                <input
                  type="number"
                  min={1000}
                  step={5000}
                  value={draft.initialCapital}
                  onChange={(e) =>
                    setDraft({ ...draft, initialCapital: Math.max(1000, Number(e.target.value)) })
                  }
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Position Sizing Model</label>
                <select
                  value={draft.positionSizing}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      positionSizing: e.target.value as StrategyConfig['positionSizing'],
                      positionSizeValue:
                        e.target.value === 'percent_equity'
                          ? 95
                          : e.target.value === 'fixed_amount'
                          ? 50000
                          : 1.5,
                    })
                  }
                  className={`${selectClass} w-full`}
                >
                  <option value="percent_equity">% of Current Equity</option>
                  <option value="fixed_amount">Fixed Dollar Notional</option>
                  <option value="atr_risk">ATR Volatility Risk (%)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  {draft.positionSizing === 'percent_equity'
                    ? 'Allocation (% Equity)'
                    : draft.positionSizing === 'fixed_amount'
                    ? 'Fixed Trade Amount ($)'
                    : 'Risk per Trade (% Equity)'}
                </label>
                <input
                  type="number"
                  step={draft.positionSizing === 'fixed_amount' ? 1000 : 0.5}
                  min={0.1}
                  value={draft.positionSizeValue}
                  onChange={(e) =>
                    setDraft({ ...draft, positionSizeValue: Math.max(0.1, Number(e.target.value)) })
                  }
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Execution Fill Model</label>
                <select
                  value={draft.executionModel}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      executionModel: e.target.value as StrategyConfig['executionModel'],
                    })
                  }
                  className={`${selectClass} w-full`}
                >
                  <option value="next_open">Next-Bar Open (Zero Look-Ahead)</option>
                  <option value="same_close">Same-Bar Close (Optimistic)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Stop-Loss (%) — blank for none
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={80}
                  value={draft.stopLossPct ?? ''}
                  placeholder="Disabled"
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      stopLossPct: e.target.value === '' ? null : Math.max(0.1, Number(e.target.value)),
                    })
                  }
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Take-Profit (%) — blank for none
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={200}
                  value={draft.takeProfitPct ?? ''}
                  placeholder="Disabled"
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      takeProfitPct:
                        e.target.value === '' ? null : Math.max(0.1, Number(e.target.value)),
                    })
                  }
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Trading Fee (bps / side)
                </label>
                <input
                  type="number"
                  step="1"
                  min={0}
                  max={200}
                  value={draft.feeBps}
                  onChange={(e) => setDraft({ ...draft, feeBps: Math.max(0, Number(e.target.value)) })}
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Adverse Slippage (bps / fill)
                </label>
                <input
                  type="number"
                  step="1"
                  min={0}
                  max={200}
                  value={draft.slippageBps}
                  onChange={(e) =>
                    setDraft({ ...draft, slippageBps: Math.max(0, Number(e.target.value)) })
                  }
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>
          </Panel>
        </div>
      </div>

      <ResearchDisclaimer compact />
    </div>
  );
}
