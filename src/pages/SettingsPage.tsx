import React, { useState } from 'react';
import { Download, RotateCcw, Save } from 'lucide-react';
import {
  inputClass,
  PageHeader,
  Panel,
  primaryBtnClass,
  ResearchDisclaimer,
  secondaryBtnClass,
} from '../components/ui/Primitives';
import { downloadTextFile } from '../quant/csvParser';
import { useAlphaForgeStore } from '../store/useAlphaForgeStore';

export function SettingsPage() {
  const state = useAlphaForgeStore();
  const [draft, setDraft] = useState({ ...state.settings });
  const [saved, setSaved] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSave = () => {
    state.updateSettings(draft);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  const handleExportWorkspace = () => {
    downloadTextFile(
      `alphaforge_workspace_backup_${new Date().toISOString().slice(0, 10)}.json`,
      state.exportWorkspaceJson(),
      'application/json;charset=utf-8;'
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings & Engine Configuration"
        subtitle="Configure researcher profile, default financial annualization/cost parameters, and local IndexedDB workspace storage."
        actions={
          <>
            <button type="button" onClick={handleExportWorkspace} className={secondaryBtnClass}>
              <Download className="w-3.5 h-3.5" />
              <span>Export Workspace JSON</span>
            </button>
            <button type="button" onClick={handleSave} className={primaryBtnClass}>
              <Save className="w-3.5 h-3.5" />
              <span>{saved ? 'Settings Saved' : 'Save Changes'}</span>
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Panel
          title="Researcher Profile & Financial Calculation Defaults"
          subtitle="Applied to new strategies, risk ratios, portfolio optimization, and generated reports."
          className="xl:col-span-7"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Researcher / Desk Name</label>
              <input
                value={draft.researcherName}
                onChange={(e) => setDraft({ ...draft, researcherName: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Role / Team Label</label>
              <input
                value={draft.researcherRole}
                onChange={(e) => setDraft({ ...draft, researcherRole: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Annualization Trading Days / Year
              </label>
              <input
                type="number"
                min={200}
                max={365}
                value={draft.defaultAnnualizationDays}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    defaultAnnualizationDays: Math.max(200, Math.min(365, Number(e.target.value))),
                  })
                }
                className={`${inputClass} font-mono`}
              />
              <p className="text-[11px] text-slate-500 mt-1">
                252 for equities/fixed income; 365 for 24/7 digital asset research.
              </p>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Risk-Free Rate (% Annualized)
              </label>
              <input
                type="number"
                step="0.25"
                min={0}
                max={15}
                value={draft.defaultRiskFreeRatePct}
                onChange={(e) =>
                  setDraft({ ...draft, defaultRiskFreeRatePct: Math.max(0, Number(e.target.value)) })
                }
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Default Commission Fee (bps / side)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={draft.defaultFeeBps}
                onChange={(e) =>
                  setDraft({ ...draft, defaultFeeBps: Math.max(0, Number(e.target.value)) })
                }
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Default Adverse Slippage (bps / fill)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={draft.defaultSlippageBps}
                onChange={(e) =>
                  setDraft({ ...draft, defaultSlippageBps: Math.max(0, Number(e.target.value)) })
                }
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Default Initial Capital ($)
              </label>
              <input
                type="number"
                min={1000}
                step={10000}
                value={draft.defaultInitialCapital}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    defaultInitialCapital: Math.max(1000, Number(e.target.value)),
                  })
                }
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>
        </Panel>

        <div className="xl:col-span-5 space-y-5">
          <Panel
            title="Runtime Architecture & Limitations"
            subtitle="Transparent disclosure of the local browser quantitative engine."
          >
            <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
              <p>
                <span className="font-medium text-slate-100">Calculation Engine: </span>
                All indicators, chronological backtests, walk-forward folds, simplex portfolio
                optimization, bootstrap Monte Carlo simulations, risk metrics, factor rankings, and
                regime classifications execute locally in strict TypeScript modules inside the
                browser rather than an external Python/FastAPI server.
              </p>
              <p>
                <span className="font-medium text-slate-100">Persistence Layer: </span>
                Imported CSV datasets, custom strategies, projects, and recent backtest results are
                persisted locally in your browser&apos;s IndexedDB (`AlphaForgeResearchDB`). No
                external PostgreSQL server is connected in this standalone deployment.
              </p>
              <p>
                <span className="font-medium text-slate-100">Known Limitations: </span>
                Daily/intraday bar-level simulation cannot model Level-2 order book queue priority,
                margin borrowing rates, corporate dividend adjustments, or tax lot accounting unless
                pre-adjusted in your imported CSV data.
              </p>
            </div>
          </Panel>

          <Panel
            title="Local Storage Maintenance"
            subtitle={`Currently storing ${state.datasets.length} datasets, ${state.strategies.length} strategies, and ${state.backtests.length} cached backtests.`}
          >
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-rose-300 bg-rose-950/30 hover:bg-rose-950/50 border border-rose-500/35 rounded-md cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Workspace to Clean Defaults</span>
              </button>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-rose-300">
                  This will clear locally imported CSV datasets, custom strategies, and cached
                  backtests from IndexedDB and restore the 5 sample datasets and 6 templates.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await state.resetWorkspace();
                      setConfirmReset(false);
                    }}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-500 rounded-md cursor-pointer"
                  >
                    Confirm Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className={secondaryBtnClass}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </Panel>
        </div>
      </div>

      <ResearchDisclaimer />
    </div>
  );
}
