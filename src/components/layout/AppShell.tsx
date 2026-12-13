import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Database,
  Dices,
  FileText,
  FolderPlus,
  GitBranch,
  Grid3X3,
  Layers,
  LayoutDashboard,
  ListOrdered,
  PieChart,
  Play,
  Search,
  Settings,
  ShieldAlert,
  Sliders,
  User,
  X,
} from 'lucide-react';
import { PageId } from '../../quant/types';
import {
  getActiveDataset,
  getActiveProject,
  getActiveStrategy,
  useAlphaForgeStore,
} from '../../store/useAlphaForgeStore';
import { inputClass, primaryBtnClass, secondaryBtnClass } from '../ui/Primitives';

interface NavGroup {
  label: string;
  items: { id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { id: 'overview', label: 'Research Overview', icon: LayoutDashboard },
      { id: 'datasets', label: 'Dataset Manager', icon: Database },
    ],
  },
  {
    label: 'Strategy & Execution',
    items: [
      { id: 'strategy-lab', label: 'Strategy Lab', icon: Sliders },
      { id: 'backtest', label: 'Backtesting Engine', icon: Play },
      { id: 'walk-forward', label: 'Walk-Forward Analysis', icon: GitBranch },
      { id: 'trade-explorer', label: 'Trade Explorer', icon: ListOrdered },
    ],
  },
  {
    label: 'Portfolio & Risk',
    items: [
      { id: 'portfolio-optimizer', label: 'Portfolio Optimizer', icon: PieChart },
      { id: 'risk-analytics', label: 'Risk Analytics', icon: ShieldAlert },
      { id: 'monte-carlo', label: 'Monte Carlo Lab', icon: Dices },
    ],
  },
  {
    label: 'Market Structure',
    items: [
      { id: 'factor-research', label: 'Factor Research', icon: Layers },
      { id: 'regime-explorer', label: 'Market Regime Explorer', icon: Compass },
      { id: 'correlation-matrix', label: 'Correlation Matrix', icon: Grid3X3 },
    ],
  },
  {
    label: 'Reporting & System',
    items: [
      { id: 'reports', label: 'Research Reports', icon: FileText },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const state = useAlphaForgeStore();
  const activeProject = getActiveProject(state);
  const activeDataset = getActiveDataset(state);
  const activeStrategy = getActiveStrategy(state);

  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjDesc, setNewProjDesc] = useState('');

  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const cmdInputRef = useRef<HTMLInputElement | null>(null);

  // Global Cmd+K / Ctrl+K command palette shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        state.setCommandPaletteOpen(!state.commandPaletteOpen);
      } else if (e.key === 'Escape') {
        state.setCommandPaletteOpen(false);
        setProjectMenuOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.commandPaletteOpen]);

  useEffect(() => {
    if (state.commandPaletteOpen) {
      setCmdQuery('');
      setTimeout(() => cmdInputRef.current?.focus(), 20);
    }
  }, [state.commandPaletteOpen]);

  const commandItems = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    const list: {
      id: string;
      category: string;
      label: string;
      sub: string;
      run: () => void;
    }[] = [];

    for (const grp of NAV_GROUPS) {
      for (const item of grp.items) {
        list.push({
          id: `nav-${item.id}`,
          category: 'Navigate',
          label: item.label,
          sub: grp.label,
          run: () => {
            state.setActivePage(item.id);
            state.setCommandPaletteOpen(false);
          },
        });
      }
    }

    list.push({
      id: 'act-run-bt',
      category: 'Action',
      label: `Run Backtest: ${activeStrategy?.name ?? 'Active Strategy'}`,
      sub: `on ${activeDataset?.symbol ?? 'Active Dataset'}`,
      run: () => {
        state.executeBacktest();
        state.setActivePage('backtest');
        state.setCommandPaletteOpen(false);
      },
    });

    list.push({
      id: 'act-run-batch',
      category: 'Action',
      label: `Benchmark All ${state.strategies.length} Strategies`,
      sub: `on ${activeDataset?.symbol ?? 'Active Dataset'}`,
      run: () => {
        state.executeBatchBacktest();
        state.setActivePage('overview');
        state.setCommandPaletteOpen(false);
      },
    });

    for (const ds of state.datasets) {
      list.push({
        id: `ds-${ds.id}`,
        category: 'Dataset',
        label: `Switch Dataset: ${ds.symbol}`,
        sub: `${ds.name} (${ds.barCount} bars · ${ds.source})`,
        run: () => {
          state.setActiveDataset(ds.id);
          state.setCommandPaletteOpen(false);
        },
      });
    }

    for (const st of state.strategies) {
      list.push({
        id: `st-${st.id}`,
        category: 'Strategy',
        label: `Select Strategy: ${st.name}`,
        sub: st.direction === 'long_short' ? 'Long/Short' : 'Long-Only',
        run: () => {
          state.setActiveStrategy(st.id);
          state.setCommandPaletteOpen(false);
        },
      });
    }

    if (!q) return list.slice(0, 14);
    return list
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.sub.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [cmdQuery, state.datasets, state.strategies, activeDataset, activeStrategy]);

  return (
    <div className="min-h-screen flex bg-[#090C11] text-slate-200">
      {/* Left Collapsible Navigation Sidebar */}
      <aside
        className={`no-print shrink-0 bg-[#0C1018] border-r border-[#1E293B] flex flex-col transition-all duration-200 ${
          state.sidebarCollapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="h-14 px-4 border-b border-[#1E293B] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => state.setActivePage('overview')}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer focus:outline-none"
          >
            <div className="w-7 h-7 rounded bg-blue-600 flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4 text-white" />
            </div>
            {!state.sidebarCollapsed && (
              <span className="font-display font-bold text-sm tracking-tight text-slate-100 whitespace-nowrap">
                AlphaForge
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={state.toggleSidebar}
            className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-[#141B26] transition-colors cursor-pointer"
            title={state.sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
            aria-label={state.sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
          >
            {state.sidebarCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              {!state.sidebarCollapsed && (
                <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-500">
                  {group.label}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = state.activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => state.setActivePage(item.id)}
                      title={state.sidebarCollapsed ? item.label : undefined}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-blue-600/15 text-blue-400 border border-blue-500/25'
                          : 'text-slate-400 hover:text-slate-100 hover:bg-[#141B26] border border-transparent'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {!state.sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {!state.sidebarCollapsed && (
          <div className="p-3 border-t border-[#1E293B] text-[11px] text-slate-500 leading-relaxed">
            Browser-native TypeScript quant engine · Local IndexedDB storage
          </div>
        )}
      </aside>

      {/* Right Main Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Institutional Header */}
        <header className="no-print h-14 bg-[#0C1018] border-b border-[#1E293B] px-5 flex items-center justify-between gap-4 sticky top-0 z-20">
          {/* Left: Project Selector & Dataset Status */}
          <div className="flex items-center gap-4 min-w-0">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProjectMenuOpen((v) => !v);
                  setNotifOpen(false);
                  setProfileOpen(false);
                }}
                className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#141B26] hover:bg-[#1A2332] border border-[#1E293B] text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="max-w-[190px] truncate">{activeProject?.name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {projectMenuOpen && (
                <div className="absolute left-0 mt-1.5 w-72 bg-[#141B26] border border-[#2D3B52] rounded-lg shadow-2xl py-1.5 z-40">
                  <div className="px-3 py-1.5 text-[11px] font-medium text-slate-500 border-b border-[#1E293B]">
                    Research Projects
                  </div>
                  <div className="max-h-56 overflow-y-auto py-1">
                    {state.projects.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          state.selectProject(p.id);
                          setProjectMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 text-xs hover:bg-[#1A2332] transition-colors cursor-pointer ${
                          p.id === state.activeProjectId ? 'text-blue-400 font-medium' : 'text-slate-300'
                        }`}
                      >
                        <div className="truncate">{p.name}</div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {p.description}
                        </div>
                      </button>
                    ))}
                  </div>
                  <div className="border-t border-[#1E293B] pt-1 px-2">
                    <button
                      type="button"
                      onClick={() => {
                        setProjectMenuOpen(false);
                        setNewProjectModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-slate-300 hover:text-white hover:bg-[#1A2332] rounded cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span>New Research Project</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Active Dataset Context (clean unboxed metadata) */}
            <button
              type="button"
              onClick={() => state.setActivePage('datasets')}
              className="hidden xl:flex items-center gap-2 text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer min-w-0"
              title="Manage active dataset"
            >
              <span className="font-mono text-slate-200 font-medium">{activeDataset?.symbol}</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="whitespace-nowrap">
                {activeDataset?.source === 'sample' ? 'Sample Data' : 'Imported CSV'}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="font-mono tabular-nums whitespace-nowrap">
                {activeDataset?.barCount.toLocaleString()} bars
              </span>
            </button>
          </div>

          {/* Right: Command Search, Notifications, Profile */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => state.setCommandPaletteOpen(true)}
              className="flex items-center gap-2.5 px-3 py-1.5 rounded-md bg-[#090C11] hover:bg-[#141B26] border border-[#1E293B] text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer w-52 sm:w-64 justify-between"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Search modules, datasets...</span>
              </span>
              <kbd className="text-[10px] font-mono text-slate-500 border border-[#1E293B] px-1.5 py-0.5 rounded">
                ⌘K
              </kbd>
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  setProfileOpen(false);
                  setProjectMenuOpen(false);
                  if (next) state.markNotificationsRead();
                }}
                className="relative p-2 rounded-md text-slate-400 hover:text-slate-100 hover:bg-[#141B26] border border-transparent hover:border-[#1E293B] transition-colors cursor-pointer"
                aria-label="Research activity notifications"
              >
                <Bell className="w-4 h-4" />
                {state.unreadNotifications > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded bg-blue-600 text-[10px] font-mono text-white flex items-center justify-center">
                    {state.unreadNotifications}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-1.5 w-80 bg-[#141B26] border border-[#2D3B52] rounded-lg shadow-2xl z-40">
                  <div className="px-3.5 py-2.5 border-b border-[#1E293B] flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-200">Research Activity</span>
                    <span className="text-[11px] text-slate-500 font-mono">
                      {state.activities.length} events
                    </span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#1E293B]">
                    {state.activities.slice(0, 10).map((act) => (
                      <div key={act.id} className="px-3.5 py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-200 truncate">{act.title}</span>
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">
                            {new Date(act.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                          {act.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Profile */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                  setProjectMenuOpen(false);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[#141B26] border border-transparent hover:border-[#1E293B] text-xs text-slate-300 transition-colors cursor-pointer"
                aria-label="Researcher profile"
              >
                <div className="w-6 h-6 rounded bg-[#1A2332] border border-[#2D3B52] flex items-center justify-center text-slate-300">
                  <User className="w-3.5 h-3.5" />
                </div>
                <span className="hidden md:inline max-w-[130px] truncate">
                  {state.settings.researcherName}
                </span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-1.5 w-60 bg-[#141B26] border border-[#2D3B52] rounded-lg shadow-2xl p-3 z-40 text-xs">
                  <div className="font-medium text-slate-100">{state.settings.researcherName}</div>
                  <div className="text-slate-400 mt-0.5">{state.settings.researcherRole}</div>
                  <div className="my-2.5 border-t border-[#1E293B]" />
                  <div className="space-y-1 text-slate-400 font-mono text-[11px]">
                    <div>Risk-Free Rate: {state.settings.defaultRiskFreeRatePct}%</div>
                    <div>Annualization: {state.settings.defaultAnnualizationDays}d</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      state.setActivePage('settings');
                    }}
                    className={`${secondaryBtnClass} w-full mt-3`}
                  >
                    Open Workspace Settings
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-5 lg:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>

      {/* Command Palette Modal */}
      {state.commandPaletteOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-start justify-center pt-20 px-4"
          onClick={() => state.setCommandPaletteOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-[#0F141D] border border-[#2D3B52] rounded-lg shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-[#1E293B]">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                ref={cmdInputRef}
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Jump to module, switch dataset, select strategy, or run backtest..."
                className="flex-1 bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => state.setCommandPaletteOpen(false)}
                className="text-slate-500 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-[#1E293B]/60">
              {commandItems.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-500">
                  No matching commands or datasets.
                </div>
              ) : (
                commandItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.run}
                    className="w-full px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-[#141B26] text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-200 truncate">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{item.sub}</div>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 shrink-0">
                      {item.category}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* New Project Modal */}
      {newProjectModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center px-4"
          onClick={() => setNewProjectModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#0F141D] border border-[#2D3B52] rounded-lg shadow-2xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-slate-100">Create Research Project</h3>
              <button
                type="button"
                onClick={() => setNewProjectModalOpen(false)}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Project Name</label>
                <input
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  placeholder="e.g. Momentum & Volatility Regime Study"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Research Objective</label>
                <textarea
                  rows={3}
                  value={newProjDesc}
                  onChange={(e) => setNewProjDesc(e.target.value)}
                  placeholder="Describe hypothesis, universe, and validation criteria..."
                  className={inputClass}
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setNewProjectModalOpen(false)}
                className={secondaryBtnClass}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  state.createProject(newProjName, newProjDesc);
                  setNewProjName('');
                  setNewProjDesc('');
                  setNewProjectModalOpen(false);
                }}
                className={primaryBtnClass}
              >
                Create Project
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
