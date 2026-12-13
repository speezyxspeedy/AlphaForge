import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  FileSpreadsheet,
  Search,
  Trash2,
  Upload,
  AlertCircle,
} from 'lucide-react';
import { CandlestickChart } from '../components/charts/CandlestickChart';
import {
  formatNumber,
  inputClass,
  MetricCell,
  PageHeader,
  Panel,
  primaryBtnClass,
  ResearchDisclaimer,
  secondaryBtnClass,
  selectClass,
} from '../components/ui/Primitives';
import {
  buildDatasetFromCsv,
  downloadTextFile,
  exportDatasetToCsv,
  parseOHLCVCsv,
  ParsedCSVOutput,
} from '../quant/csvParser';
import { Dataset } from '../quant/types';
import { getActiveDataset, getActiveProject, useAlphaForgeStore } from '../store/useAlphaForgeStore';

export function DatasetManagerPage() {
  const state = useAlphaForgeStore();
  const activeDataset = getActiveDataset(state);
  const activeProject = getActiveProject(state);

  const [selectedId, setSelectedId] = useState<string>(activeDataset?.id ?? '');
  const inspected = useMemo(
    () => state.datasets.find((d) => d.id === selectedId) ?? activeDataset,
    [state.datasets, selectedId, activeDataset]
  );

  // Import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [csvRawText, setCsvRawText] = useState('');
  const [importName, setImportName] = useState('');
  const [importSymbol, setImportSymbol] = useState('');
  const [importAssetClass, setImportAssetClass] = useState<Dataset['assetClass']>('Custom');
  const [importDesc, setImportDesc] = useState('');
  const [previewParsed, setPreviewParsed] = useState<ParsedCSVOutput | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // Records table pagination & search
  const [barSearch, setBarSearch] = useState('');
  const [barPage, setBarPage] = useState(1);
  const pageSize = 25;

  const handleCsvInput = (text: string, filename?: string) => {
    setCsvRawText(text);
    setImportError(null);
    if (filename && !importSymbol) {
      const base = filename.replace(/\.csv$/i, '').replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase();
      setImportSymbol(base.slice(0, 12) || 'CUSTOM');
      setImportName(filename.replace(/\.csv$/i, ''));
    }
    if (!text.trim()) {
      setPreviewParsed(null);
      return;
    }
    try {
      const parsed = parseOHLCVCsv(text);
      setPreviewParsed(parsed);
    } catch (err) {
      setPreviewParsed(null);
      setImportError(err instanceof Error ? err.message : 'Failed to parse CSV.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      handleCsvInput(String(reader.result ?? ''), file.name);
      setImportOpen(true);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmImport = () => {
    if (!csvRawText.trim()) return;
    try {
      const ds = buildDatasetFromCsv({
        name: importName || `${importSymbol || 'CUSTOM'} Historical CSV`,
        symbol: importSymbol || 'CUSTOM',
        assetClass: importAssetClass,
        description: importDesc,
        csvText: csvRawText,
      });
      state.addDataset(ds);
      setSelectedId(ds.id);
      setImportOpen(false);
      setCsvRawText('');
      setPreviewParsed(null);
      setImportName('');
      setImportSymbol('');
      setImportDesc('');
      setImportError(null);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed.');
    }
  };

  const handleDownloadSampleCsv = () => {
    const sample = state.datasets[0];
    if (!sample) return;
    downloadTextFile(`${sample.symbol.toLowerCase()}_sample_ohlcv.csv`, exportDatasetToCsv(sample));
  };

  const filteredBars = useMemo(() => {
    if (!inspected) return [];
    const q = barSearch.trim().toLowerCase();
    const list = [...inspected.bars].reverse(); // most recent first for inspection
    if (!q) return list;
    return list.filter((b) => b.date.toLowerCase().includes(q));
  }, [inspected, barSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredBars.length / pageSize));
  const pagedBars = filteredBars.slice((barPage - 1) * pageSize, barPage * pageSize);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dataset Manager"
        subtitle="Import, validate, deduplicate, normalize, and inspect historical OHLCV market series stored locally in IndexedDB."
        meta={[
          `${state.datasets.length} Datasets Stored Locally`,
          `Active: ${activeDataset?.symbol ?? 'None'} (${activeDataset?.source === 'sample' ? 'Sample Data' : 'Imported CSV'})`,
        ]}
        actions={
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <button type="button" onClick={handleDownloadSampleCsv} className={secondaryBtnClass}>
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Sample CSV Template</span>
            </button>
            <button
              type="button"
              onClick={() => setImportOpen((v) => !v)}
              className={primaryBtnClass}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import CSV Dataset</span>
            </button>
          </>
        }
      />

      {/* CSV Import Drawer / Panel */}
      {importOpen && (
        <Panel
          title="Import Historical OHLCV CSV"
          subtitle="Auto-detects comma, semicolon, or tab delimiters. Validates OHLC bounds, removes duplicate timestamps, and sorts chronologically."
          right={
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={secondaryBtnClass}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Choose Local CSV File</span>
            </button>
          }
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Ticker / Symbol</label>
                  <input
                    value={importSymbol}
                    onChange={(e) => setImportSymbol(e.target.value)}
                    placeholder="e.g. SPY"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Dataset Name</label>
                  <input
                    value={importName}
                    onChange={(e) => setImportName(e.target.value)}
                    placeholder="e.g. SPY Daily 2020-2025"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Asset Class</label>
                  <select
                    value={importAssetClass}
                    onChange={(e) => setImportAssetClass(e.target.value as Dataset['assetClass'])}
                    className={`${selectClass} w-full`}
                  >
                    <option value="Equity Index">Equity Index</option>
                    <option value="Fixed Income">Fixed Income</option>
                    <option value="Commodity">Commodity</option>
                    <option value="Digital Asset">Digital Asset</option>
                    <option value="Custom">Custom</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Paste CSV Content (or choose a file above) — Required columns: date, close (optional: open, high, low, volume)
                </label>
                <textarea
                  rows={6}
                  value={csvRawText}
                  onChange={(e) => handleCsvInput(e.target.value)}
                  placeholder={'date,open,high,low,close,volume\n2024-01-02,472.16,473.67,470.49,472.65,71654000\n2024-01-03,470.43,471.19,468.17,468.79,84921000'}
                  className={`${inputClass} font-mono text-[11px]`}
                />
              </div>

              {importError && (
                <div className="flex items-start gap-2 text-xs text-rose-300 bg-rose-950/30 border border-rose-500/30 rounded-md px-3 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{importError}</span>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 flex flex-col justify-between bg-[#090C11] border border-[#1E293B] rounded-md p-4">
              <div>
                <h3 className="text-xs font-semibold text-slate-200 mb-3">
                  Validation & Normalization Preview
                </h3>
                {previewParsed ? (
                  <div className="space-y-2.5 text-xs">
                    <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                      <div className="text-slate-400">Valid Normalized Bars</div>
                      <div className="text-right text-emerald-400 font-medium">
                        {previewParsed.quality.validRows.toLocaleString()}
                      </div>
                      <div className="text-slate-400">Date Range</div>
                      <div className="text-right text-slate-200">
                        {previewParsed.bars[0].date} → {previewParsed.bars[previewParsed.bars.length - 1].date}
                      </div>
                      <div className="text-slate-400">Dropped Malformed Rows</div>
                      <div className="text-right text-slate-200">
                        {previewParsed.quality.droppedRows}
                      </div>
                      <div className="text-slate-400">Duplicate Dates Removed</div>
                      <div className="text-right text-slate-200">
                        {previewParsed.quality.duplicateTimestampsRemoved}
                      </div>
                      <div className="text-slate-400">OHLC Bounds Repaired</div>
                      <div className="text-right text-slate-200">
                        {previewParsed.quality.ohclViolationsRepaired}
                      </div>
                      <div className="text-slate-400">Calendar Gaps (&gt;5d)</div>
                      <div className="text-right text-slate-200">
                        {previewParsed.quality.dateGapsDetected}
                      </div>
                    </div>
                    <div className="pt-2 border-t border-[#1E293B] text-[11px] text-slate-400">
                      Mapped columns:{' '}
                      <span className="font-mono text-slate-300">
                        {Object.entries(previewParsed.detectedColumns)
                          .map(([k, v]) => `${k}=${v}`)
                          .join(', ')}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Upload or paste historical OHLCV CSV rows to inspect column detection, duplicate
                    timestamp checks, and OHLC integrity diagnostics before saving to local storage.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-[#1E293B]">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className={secondaryBtnClass}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!previewParsed}
                  onClick={handleConfirmImport}
                  className={primaryBtnClass}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Save Cleaned Dataset</span>
                </button>
              </div>
            </div>
          </div>
        </Panel>
      )}

      {/* Dataset Catalog Table */}
      <Panel
        title="Dataset Library"
        subtitle="Sample datasets are deterministic synthetic histories for educational simulation — never live market feeds."
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#1E293B] text-slate-400 bg-[#0C1018]">
                <th className="text-left font-medium px-4 py-2.5">Symbol & Dataset</th>
                <th className="text-left font-medium px-4 py-2.5">Origin</th>
                <th className="text-left font-medium px-4 py-2.5">Date Range</th>
                <th className="text-right font-medium px-4 py-2.5">Bars</th>
                <th className="text-right font-medium px-4 py-2.5">Completeness</th>
                <th className="text-right font-medium px-4 py-2.5">Last Close</th>
                <th className="text-right font-medium px-4 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]/70">
              {state.datasets.map((ds) => {
                const isActive = ds.id === activeDataset?.id;
                const isBenchmark = ds.id === activeProject?.benchmarkDatasetId;
                const isSelected = ds.id === inspected?.id;
                const lastClose = ds.bars[ds.bars.length - 1]?.close ?? 0;

                return (
                  <tr
                    key={ds.id}
                    onClick={() => {
                      setSelectedId(ds.id);
                      setBarPage(1);
                    }}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-600/10' : 'hover:bg-[#141B26]'
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-slate-100">{ds.symbol}</span>
                        {isActive && (
                          <span className="text-[11px] font-medium text-blue-400">Active</span>
                        )}
                        {isBenchmark && (
                          <span className="text-[11px] font-medium text-slate-400">
                            · Benchmark
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{ds.name}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      <div>{ds.source === 'sample' ? 'Sample Simulation' : 'Imported CSV'}</div>
                      <div className="text-[11px] text-slate-500">{ds.assetClass}</div>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {ds.startDate} → {ds.endDate}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">
                      {ds.barCount.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-400">
                      {ds.quality.completenessPct.toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">
                      {formatNumber(lastClose, 2)}
                    </td>
                    <td
                      className="px-4 py-3 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => state.setActiveDataset(ds.id)}
                            className="px-2.5 py-1 text-[11px] font-medium text-blue-400 hover:bg-blue-500/15 border border-blue-500/30 rounded cursor-pointer"
                          >
                            Set Active
                          </button>
                        )}
                        {!isBenchmark && (
                          <button
                            type="button"
                            onClick={() => state.setBenchmarkDataset(ds.id)}
                            className="px-2 py-1 text-[11px] text-slate-400 hover:text-slate-200 hover:bg-[#1A2332] rounded cursor-pointer"
                          >
                            Benchmark
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            downloadTextFile(
                              `${ds.symbol.toLowerCase()}_cleaned.csv`,
                              exportDatasetToCsv(ds)
                            )
                          }
                          title="Export cleaned CSV"
                          className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-[#1A2332] rounded cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        {state.datasets.length > 1 && ds.source === 'imported' && (
                          <button
                            type="button"
                            onClick={() => state.deleteDataset(ds.id)}
                            title="Delete imported dataset"
                            className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Inspected Dataset Deep Dive */}
      {inspected && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <MetricCell
              label="Total Valid Bars"
              value={inspected.barCount.toLocaleString()}
              sublabel={`${inspected.startDate} to ${inspected.endDate}`}
            />
            <MetricCell
              label="Data Completeness"
              value={`${inspected.quality.completenessPct.toFixed(1)}%`}
              tone={inspected.quality.completenessPct >= 99 ? 'positive' : 'warning'}
              sublabel={`${inspected.quality.droppedRows} dropped rows`}
            />
            <MetricCell
              label="Duplicates Removed"
              value={String(inspected.quality.duplicateTimestampsRemoved)}
              sublabel="Latest bar retained"
            />
            <MetricCell
              label="OHLC Repairs"
              value={String(inspected.quality.ohclViolationsRepaired)}
              sublabel={`${inspected.quality.missingValuesDetected} missing fields`}
            />
            <MetricCell
              label="Calendar Gaps (>5d)"
              value={String(inspected.quality.dateGapsDetected)}
              tone={inspected.quality.dateGapsDetected > 0 ? 'warning' : 'neutral'}
              sublabel="Preserved without forward-fill"
            />
          </div>

          <Panel
            title={`${inspected.symbol} — Historical OHLCV & Volume Preview`}
            subtitle={`${inspected.description} Overlays: SMA(20) blue · SMA(50) amber`}
          >
            <CandlestickChart bars={inspected.bars} showSMA height={340} />
          </Panel>

          {/* Quality Anomalies & Normalized OHLCV Preview */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <Panel
              title="Normalized OHLCV Records"
              subtitle="Sorted chronologically; showing most recent rows first."
              className="xl:col-span-8"
              noPadding
              right={
                <div className="relative w-44">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
                  <input
                    value={barSearch}
                    onChange={(e) => {
                      setBarSearch(e.target.value);
                      setBarPage(1);
                    }}
                    placeholder="Filter date..."
                    className={`${inputClass} pl-8 py-1.5`}
                  />
                </div>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-[#1E293B] text-slate-400 bg-[#0C1018]">
                      <th className="text-left font-medium px-4 py-2">Date</th>
                      <th className="text-right font-medium px-4 py-2">Open</th>
                      <th className="text-right font-medium px-4 py-2">High</th>
                      <th className="text-right font-medium px-4 py-2">Low</th>
                      <th className="text-right font-medium px-4 py-2">Close</th>
                      <th className="text-right font-medium px-4 py-2">Volume</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B]/60">
                    {pagedBars.map((b) => (
                      <tr key={b.date} className="hover:bg-[#141B26]">
                        <td className="px-4 py-2 text-slate-300">{b.date}</td>
                        <td className="px-4 py-2 text-right text-slate-300">{formatNumber(b.open, 2)}</td>
                        <td className="px-4 py-2 text-right text-slate-300">{formatNumber(b.high, 2)}</td>
                        <td className="px-4 py-2 text-right text-slate-300">{formatNumber(b.low, 2)}</td>
                        <td
                          className={`px-4 py-2 text-right font-medium ${
                            b.close >= b.open ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {formatNumber(b.close, 2)}
                        </td>
                        <td className="px-4 py-2 text-right text-slate-400">
                          {b.volume.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between px-4 py-2.5 border-t border-[#1E293B] text-xs text-slate-400">
                <span>
                  Showing {(barPage - 1) * pageSize + 1}–
                  {Math.min(barPage * pageSize, filteredBars.length)} of {filteredBars.length} bars
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={barPage <= 1}
                    onClick={() => setBarPage((p) => p - 1)}
                    className={`${secondaryBtnClass} py-1 px-2.5`}
                  >
                    Prev
                  </button>
                  <span className="font-mono">
                    {barPage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={barPage >= totalPages}
                    onClick={() => setBarPage((p) => p + 1)}
                    className={`${secondaryBtnClass} py-1 px-2.5`}
                  >
                    Next
                  </button>
                </div>
              </div>
            </Panel>

            <Panel
              title="Data Quality & Anomaly Audit"
              subtitle="Logged validation findings from ingestion."
              className="xl:col-span-4"
            >
              {inspected.quality.anomalies.length === 0 ? (
                <div className="text-xs text-slate-400 py-6 text-center space-y-2">
                  <Database className="w-6 h-6 mx-auto text-emerald-400/80" />
                  <p className="text-slate-200 font-medium">Zero Anomalies Detected</p>
                  <p>
                    All {inspected.barCount.toLocaleString()} bars passed strict chronological
                    ordering, positive price, and OHLC envelope verification.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                  {inspected.quality.anomalies.map((an, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 bg-[#090C11] border border-[#1E293B] rounded text-xs"
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                        <span>
                          Row {an.row} · {an.date ?? 'N/A'}
                        </span>
                        <span
                          className={
                            an.action === 'dropped'
                              ? 'text-rose-400'
                              : an.action === 'repaired'
                              ? 'text-amber-400'
                              : 'text-blue-400'
                          }
                        >
                          {an.action}
                        </span>
                      </div>
                      <p className="text-slate-300 mt-1">{an.issue}</p>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </>
      )}

      <ResearchDisclaimer compact />
    </div>
  );
}
