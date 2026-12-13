import { create } from 'zustand';
import { runBacktest } from '../quant/backtestEngine';
import { createSampleDatasets } from '../quant/sampleData';
import {
  clearWorkspaceSnapshot,
  loadWorkspaceSnapshot,
  saveWorkspaceSnapshot,
} from '../quant/storage';
import { createDefaultStrategyTemplates } from '../quant/strategyTemplates';
import {
  ActivityLogItem,
  AppSettings,
  BacktestResult,
  Dataset,
  PageId,
  ResearchProject,
  StrategyConfig,
  WalkForwardResult,
} from '../quant/types';

const DEFAULT_SETTINGS: AppSettings = {
  researcherName: 'Quantitative Research Desk',
  researcherRole: 'Portfolio Intelligence',
  defaultAnnualizationDays: 252,
  defaultRiskFreeRatePct: 4.0,
  defaultFeeBps: 5,
  defaultSlippageBps: 5,
  defaultInitialCapital: 100_000,
  confirmBeforeDelete: true,
};

function createInitialProjects(datasets: Dataset[], strategies: StrategyConfig[]): ResearchProject[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'proj-core-alpha',
      name: 'Multi-Regime Equity Research',
      description:
        'Primary institutional research project evaluating systematic trend, reversion, and breakout models across sample and imported daily histories.',
      createdAt: now,
      updatedAt: now,
      activeDatasetId: datasets[0]?.id ?? '',
      activeStrategyId: strategies[0]?.id ?? '',
      benchmarkDatasetId: datasets[0]?.id ?? '',
    },
    {
      id: 'proj-cross-asset',
      name: 'Cross-Asset Allocation & Risk',
      description:
        'Multi-asset diversification, factor rotation, and minimum-variance portfolio study.',
      createdAt: now,
      updatedAt: now,
      activeDatasetId: datasets[1]?.id ?? datasets[0]?.id ?? '',
      activeStrategyId: strategies[1]?.id ?? strategies[0]?.id ?? '',
      benchmarkDatasetId: datasets[0]?.id ?? '',
    },
  ];
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;

interface AlphaForgeState {
  initialized: boolean;
  activePage: PageId;
  sidebarCollapsed: boolean;
  commandPaletteOpen: boolean;

  datasets: Dataset[];
  strategies: StrategyConfig[];
  projects: ResearchProject[];
  activeProjectId: string;
  backtests: BacktestResult[];
  activeBacktestId: string | null;
  lastWalkForward: WalkForwardResult | null;
  activities: ActivityLogItem[];
  unreadNotifications: number;
  settings: AppSettings;

  // Navigation & UI
  setActivePage: (page: PageId) => void;
  toggleSidebar: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  markNotificationsRead: () => void;

  // Hydration & Persistence
  hydrate: () => Promise<void>;
  resetWorkspace: () => Promise<void>;
  exportWorkspaceJson: () => string;

  // Projects
  selectProject: (projectId: string) => void;
  createProject: (name: string, description: string) => void;
  setActiveDataset: (datasetId: string) => void;
  setActiveStrategy: (strategyId: string) => void;
  setBenchmarkDataset: (datasetId: string) => void;

  // Datasets
  addDataset: (dataset: Dataset) => void;
  deleteDataset: (datasetId: string) => void;

  // Strategies
  saveStrategy: (strategy: StrategyConfig) => void;
  duplicateStrategy: (strategyId: string) => StrategyConfig | null;
  deleteStrategy: (strategyId: string) => void;

  // Backtesting & Research
  executeBacktest: (strategyId?: string, datasetId?: string) => BacktestResult | null;
  executeBatchBacktest: (datasetId?: string) => BacktestResult[];
  setActiveBacktestId: (id: string | null) => void;
  setLastWalkForward: (wf: WalkForwardResult | null) => void;
  logActivity: (item: Omit<ActivityLogItem, 'id' | 'timestamp'>) => void;

  // Settings
  updateSettings: (patch: Partial<AppSettings>) => void;
}

function schedulePersist(state: AlphaForgeState) {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    saveWorkspaceSnapshot({
      datasets: state.datasets,
      strategies: state.strategies,
      projects: state.projects,
      activeProjectId: state.activeProjectId,
      backtests: state.backtests.slice(0, 20),
      activities: state.activities.slice(0, 50),
      settings: state.settings,
      savedAt: new Date().toISOString(),
    });
  }, 250);
}

const seedDatasets = createSampleDatasets();
const seedStrategies = createDefaultStrategyTemplates();
const seedProjects = createInitialProjects(seedDatasets, seedStrategies);

export const useAlphaForgeStore = create<AlphaForgeState>((set, get) => ({
  initialized: false,
  activePage: 'overview',
  sidebarCollapsed: false,
  commandPaletteOpen: false,

  datasets: seedDatasets,
  strategies: seedStrategies,
  projects: seedProjects,
  activeProjectId: seedProjects[0].id,
  backtests: [],
  activeBacktestId: null,
  lastWalkForward: null,
  activities: [
    {
      id: 'act-init',
      timestamp: new Date().toISOString(),
      category: 'dataset',
      title: 'Sample historical datasets loaded',
      detail: '5 deterministic multi-asset sample series (756 trading days each) ready for simulation.',
      severity: 'info',
    },
  ],
  unreadNotifications: 1,
  settings: DEFAULT_SETTINGS,

  setActivePage: (page) => set({ activePage: page }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  markNotificationsRead: () => set({ unreadNotifications: 0 }),

  hydrate: async () => {
    if (get().initialized) return;
    const saved = await loadWorkspaceSnapshot();
    if (saved && saved.datasets?.length > 0 && saved.strategies?.length > 0) {
      set({
        datasets: saved.datasets,
        strategies: saved.strategies,
        projects: saved.projects?.length ? saved.projects : seedProjects,
        activeProjectId: saved.activeProjectId || saved.projects?.[0]?.id || seedProjects[0].id,
        backtests: saved.backtests ?? [],
        activeBacktestId: saved.backtests?.[0]?.id ?? null,
        activities: saved.activities?.length ? saved.activities : get().activities,
        settings: { ...DEFAULT_SETTINGS, ...(saved.settings ?? {}) },
        initialized: true,
      });
    } else {
      set({ initialized: true });
    }
  },

  resetWorkspace: async () => {
    await clearWorkspaceSnapshot();
    const freshDatasets = createSampleDatasets();
    const freshStrategies = createDefaultStrategyTemplates();
    const freshProjects = createInitialProjects(freshDatasets, freshStrategies);
    set({
      datasets: freshDatasets,
      strategies: freshStrategies,
      projects: freshProjects,
      activeProjectId: freshProjects[0].id,
      backtests: [],
      activeBacktestId: null,
      lastWalkForward: null,
      settings: DEFAULT_SETTINGS,
      activities: [
        {
          id: `act-${Date.now()}`,
          timestamp: new Date().toISOString(),
          category: 'project',
          title: 'Workspace reset to clean defaults',
          detail: 'Restored 5 sample datasets and 6 institutional strategy templates.',
          severity: 'info',
        },
      ],
      unreadNotifications: 1,
    });
  },

  exportWorkspaceJson: () => {
    const s = get();
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        platform: 'AlphaForge Quantitative Research',
        projects: s.projects,
        strategies: s.strategies,
        settings: s.settings,
        datasetsMetadata: s.datasets.map((d) => ({
          id: d.id,
          name: d.name,
          symbol: d.symbol,
          source: d.source,
          startDate: d.startDate,
          endDate: d.endDate,
          barCount: d.barCount,
        })),
        backtestSummaries: s.backtests.map((b) => ({
          id: b.id,
          strategyName: b.strategyName,
          datasetName: b.datasetName,
          runAt: b.runAt,
          metrics: b.metrics,
        })),
      },
      null,
      2
    );
  },

  selectProject: (projectId) => {
    set({ activeProjectId: projectId });
    schedulePersist(get());
  },

  createProject: (name, description) => {
    const s = get();
    const currentProj = s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0];
    const now = new Date().toISOString();
    const newProj: ResearchProject = {
      id: `proj-${Date.now()}`,
      name: name.trim() || 'Untitled Research Project',
      description: description.trim() || 'Custom quantitative research workspace.',
      createdAt: now,
      updatedAt: now,
      activeDatasetId: currentProj?.activeDatasetId ?? s.datasets[0]?.id ?? '',
      activeStrategyId: currentProj?.activeStrategyId ?? s.strategies[0]?.id ?? '',
      benchmarkDatasetId: currentProj?.benchmarkDatasetId ?? s.datasets[0]?.id ?? '',
    };
    set({
      projects: [newProj, ...s.projects],
      activeProjectId: newProj.id,
    });
    get().logActivity({
      category: 'project',
      title: `Created project "${newProj.name}"`,
      detail: newProj.description,
      severity: 'info',
    });
    schedulePersist(get());
  },

  setActiveDataset: (datasetId) => {
    const s = get();
    set({
      projects: s.projects.map((p) =>
        p.id === s.activeProjectId
          ? { ...p, activeDatasetId: datasetId, updatedAt: new Date().toISOString() }
          : p
      ),
    });
    schedulePersist(get());
  },

  setActiveStrategy: (strategyId) => {
    const s = get();
    set({
      projects: s.projects.map((p) =>
        p.id === s.activeProjectId
          ? { ...p, activeStrategyId: strategyId, updatedAt: new Date().toISOString() }
          : p
      ),
    });
    schedulePersist(get());
  },

  setBenchmarkDataset: (datasetId) => {
    const s = get();
    set({
      projects: s.projects.map((p) =>
        p.id === s.activeProjectId
          ? { ...p, benchmarkDatasetId: datasetId, updatedAt: new Date().toISOString() }
          : p
      ),
    });
    schedulePersist(get());
  },

  addDataset: (dataset) => {
    set((s) => ({
      datasets: [dataset, ...s.datasets],
      projects: s.projects.map((p) =>
        p.id === s.activeProjectId
          ? { ...p, activeDatasetId: dataset.id, updatedAt: new Date().toISOString() }
          : p
      ),
    }));
    get().logActivity({
      category: 'dataset',
      title: `Imported dataset ${dataset.symbol}`,
      detail: `${dataset.barCount} normalized bars (${dataset.startDate} to ${dataset.endDate}). Completeness: ${dataset.quality.completenessPct}%.`,
      severity: dataset.quality.droppedRows > 0 ? 'warning' : 'success',
    });
    schedulePersist(get());
  },

  deleteDataset: (datasetId) => {
    const s = get();
    if (s.datasets.length <= 1) return;
    const remaining = s.datasets.filter((d) => d.id !== datasetId);
    const fallbackId = remaining[0].id;
    set({
      datasets: remaining,
      projects: s.projects.map((p) => ({
        ...p,
        activeDatasetId: p.activeDatasetId === datasetId ? fallbackId : p.activeDatasetId,
        benchmarkDatasetId: p.benchmarkDatasetId === datasetId ? fallbackId : p.benchmarkDatasetId,
      })),
    });
    schedulePersist(get());
  },

  saveStrategy: (strategy) => {
    const s = get();
    const exists = s.strategies.some((st) => st.id === strategy.id);
    const updated = { ...strategy, updatedAt: new Date().toISOString() };
    set({
      strategies: exists
        ? s.strategies.map((st) => (st.id === strategy.id ? updated : st))
        : [updated, ...s.strategies],
      projects: s.projects.map((p) =>
        p.id === s.activeProjectId ? { ...p, activeStrategyId: updated.id } : p
      ),
    });
    get().logActivity({
      category: 'strategy',
      title: exists ? `Updated strategy "${updated.name}"` : `Created strategy "${updated.name}"`,
      detail: `${updated.direction === 'long_short' ? 'Long/Short' : 'Long-Only'} · Fees ${updated.feeBps} bps · Slippage ${updated.slippageBps} bps`,
      severity: 'info',
    });
    schedulePersist(get());
  },

  duplicateStrategy: (strategyId) => {
    const s = get();
    const orig = s.strategies.find((st) => st.id === strategyId);
    if (!orig) return null;
    const now = new Date().toISOString();
    const copy: StrategyConfig = {
      ...JSON.parse(JSON.stringify(orig)),
      id: `strat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${orig.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    set({
      strategies: [copy, ...s.strategies],
      projects: s.projects.map((p) =>
        p.id === s.activeProjectId ? { ...p, activeStrategyId: copy.id } : p
      ),
    });
    get().logActivity({
      category: 'strategy',
      title: `Duplicated strategy "${orig.name}"`,
      detail: `Saved new copy as "${copy.name}".`,
      severity: 'info',
    });
    schedulePersist(get());
    return copy;
  },

  deleteStrategy: (strategyId) => {
    const s = get();
    if (s.strategies.length <= 1) return;
    const remaining = s.strategies.filter((st) => st.id !== strategyId);
    set({
      strategies: remaining,
      projects: s.projects.map((p) =>
        p.activeStrategyId === strategyId ? { ...p, activeStrategyId: remaining[0].id } : p
      ),
    });
    schedulePersist(get());
  },

  executeBacktest: (strategyId, datasetId) => {
    const s = get();
    const activeProj = s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0];
    const targetStrat =
      s.strategies.find((st) => st.id === (strategyId ?? activeProj?.activeStrategyId)) ??
      s.strategies[0];
    const targetDs =
      s.datasets.find((d) => d.id === (datasetId ?? activeProj?.activeDatasetId)) ?? s.datasets[0];
    if (!targetStrat || !targetDs) return null;

    const result = runBacktest(targetDs, targetStrat, {
      annualizationDays: s.settings.defaultAnnualizationDays,
      riskFreeRatePct: s.settings.defaultRiskFreeRatePct,
    });

    // Replace previous result for the exact same (strategyId, datasetId) or prepend
    const filtered = s.backtests.filter(
      (b) => !(b.strategyId === result.strategyId && b.datasetId === result.datasetId)
    );
    set({
      backtests: [result, ...filtered].slice(0, 24),
      activeBacktestId: result.id,
    });

    get().logActivity({
      category: 'backtest',
      title: `Backtest complete: ${targetStrat.name}`,
      detail: `${targetDs.symbol} · Return ${result.metrics.totalReturnPct >= 0 ? '+' : ''}${result.metrics.totalReturnPct}% · Sharpe ${result.metrics.sharpeRatio} · Max DD -${result.metrics.maxDrawdownPct}% (${result.metrics.totalTrades} trades)`,
      severity: result.warnings.length > 0 ? 'warning' : 'success',
    });
    schedulePersist(get());
    return result;
  },

  executeBatchBacktest: (datasetId) => {
    const s = get();
    const activeProj = s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0];
    const targetDs =
      s.datasets.find((d) => d.id === (datasetId ?? activeProj?.activeDatasetId)) ?? s.datasets[0];
    if (!targetDs) return [];

    const results: BacktestResult[] = [];
    for (const strat of s.strategies) {
      const res = runBacktest(targetDs, strat, {
        annualizationDays: s.settings.defaultAnnualizationDays,
        riskFreeRatePct: s.settings.defaultRiskFreeRatePct,
      });
      results.push(res);
    }

    const existingOther = s.backtests.filter((b) => b.datasetId !== targetDs.id);
    const merged = [...results, ...existingOther].slice(0, 24);
    const preferred =
      results.find((r) => r.strategyId === activeProj?.activeStrategyId) ?? results[0] ?? null;

    set({
      backtests: merged,
      activeBacktestId: preferred?.id ?? null,
    });

    get().logActivity({
      category: 'backtest',
      title: `Benchmarked ${results.length} strategies on ${targetDs.symbol}`,
      detail: `All strategies simulated chronologically with ${targetDs.barCount} historical bars.`,
      severity: 'success',
    });
    schedulePersist(get());
    return results;
  },

  setActiveBacktestId: (id) => set({ activeBacktestId: id }),
  setLastWalkForward: (wf) => set({ lastWalkForward: wf }),

  logActivity: (item) => {
    const entry: ActivityLogItem = {
      ...item,
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: new Date().toISOString(),
    };
    set((s) => ({
      activities: [entry, ...s.activities].slice(0, 60),
      unreadNotifications: s.unreadNotifications + 1,
    }));
  },

  updateSettings: (patch) => {
    set((s) => ({ settings: { ...s.settings, ...patch } }));
    schedulePersist(get());
  },
}));

/** Selector helpers */
export function getActiveProject(state: AlphaForgeState): ResearchProject {
  return state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];
}

export function getActiveDataset(state: AlphaForgeState): Dataset {
  const proj = getActiveProject(state);
  return state.datasets.find((d) => d.id === proj?.activeDatasetId) ?? state.datasets[0];
}

export function getActiveStrategy(state: AlphaForgeState): StrategyConfig {
  const proj = getActiveProject(state);
  return state.strategies.find((s) => s.id === proj?.activeStrategyId) ?? state.strategies[0];
}

export function getActiveBacktest(state: AlphaForgeState): BacktestResult | null {
  if (state.activeBacktestId) {
    const found = state.backtests.find((b) => b.id === state.activeBacktestId);
    if (found) return found;
  }
  return state.backtests[0] ?? null;
}
