import { useRef, useState } from 'react';
import { Truck, Download, Upload, RotateCcw, Sun, Moon, Printer, Check, Loader2, AlertTriangle } from 'lucide-react';
import { useTheme } from './context/ThemeContext';
import { PlannerProvider, usePlanner } from './context/PlannerContext';
import { plannerApi } from './lib/plannerApi';
import ErrorBoundary from './components/ErrorBoundary';
import CompareTab from './pages/planner/CompareTab';
import PlanTab from './pages/planner/PlanTab';
import DetailsTab from './pages/planner/DetailsTab';
import LanesTab from './pages/planner/LanesTab';
import RoutesTab from './pages/planner/RoutesTab';
import MasterTab from './pages/planner/MasterTab';
import GuideTab from './pages/planner/GuideTab';

const TABS = [
  { id: 'compare', label: 'Compare' },
  { id: 'plan-A', label: 'Plan A' },
  { id: 'plan-B', label: 'Plan B' },
  { id: 'plan-C', label: 'Plan C' },
  { id: 'details', label: 'Details' },
  { id: 'lanes', label: 'Lanes' },
  { id: 'routes', label: 'Routes' },
  { id: 'master', label: 'Master' },
  { id: 'guide', label: 'Guide' },
];

function WorkbookShell() {
  const { theme, toggle } = useTheme();
  const {
    wb, loading, saveStatus, error, setError,
    activeTab, setActiveTab, resetSample, importBackup, reload,
  } = usePlanner();
  const fileRef = useRef(null);
  const [importing, setImporting] = useState(false);

  const handleReset = async () => {
    if (!window.confirm('Reset all tabs to the sample Excel workbook data? Your current edits will be replaced.')) return;
    await resetSample();
  };

  // Exports what is on screen, so it still works if the browser refuses to save
  const handleBackup = () => {
    const json = JSON.stringify(plannerApi.buildBackup(wb), null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `lpg-trip-planner-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await importBackup(parsed);
    } catch (err) {
      setError(`Import failed: ${err.message}`);
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Compact Workbook Header */}
      <header className="no-print border-b border-slate-300 dark:border-slate-700" style={{ backgroundColor: 'var(--header-bg)', color: 'var(--header-text)' }}>
        <div className="max-w-[1600px] mx-auto px-3 sm:px-4 h-11 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Truck className="w-4 h-4 text-amber-400 flex-shrink-0" />
            <span className="font-bold text-sm tracking-tight truncate">LPG Trip Planner</span>
            <span className="hidden md:inline text-[11px] opacity-65 truncate">
              — Plan A / B / C Contribution Workbook
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-white/10">
              {saveStatus === 'saving' && <><Loader2 className="w-3 h-3 animate-spin" /> Saving…</>}
              {saveStatus === 'saved' && <><Check className="w-3 h-3 text-emerald-400" /> Saved</>}
              {saveStatus === 'error' && <><AlertTriangle className="w-3 h-3 text-red-400" /> Error</>}
            </span>

            <button
              type="button"
              onClick={handleBackup}
              disabled={!wb}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-white/10 hover:bg-white/20"
              title="Export backup JSON"
            >
              <Download className="w-3 h-3" /> <span className="hidden sm:inline">Backup</span>
            </button>

            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={importing}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-white/10 hover:bg-white/20"
              title="Import backup JSON"
            >
              <Upload className="w-3 h-3" /> <span className="hidden sm:inline">Import</span>
            </button>
            <input ref={fileRef} type="file" accept="application/json" onChange={handleImport} className="hidden" />

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-white/10 hover:bg-white/20"
              title="Print active sheet"
            >
              <Printer className="w-3 h-3" />
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-white/10 hover:bg-white/20"
              title="Reset to sample data"
            >
              <RotateCcw className="w-3 h-3" /> <span className="hidden md:inline">Sample</span>
            </button>

            <button
              type="button"
              onClick={toggle}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-white/10 hover:bg-white/20"
              title="Toggle light/dark mode"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Excel-style Sheet Tab Strip */}
        <div className="max-w-[1600px] mx-auto px-2 sm:px-4 flex items-end gap-0.5 overflow-x-auto pt-1">
          {TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-t-md whitespace-nowrap transition-colors border-t border-x ${
                  active
                    ? 'border-slate-300 dark:border-slate-600'
                    : 'border-transparent text-slate-300 hover:text-white hover:bg-white/10'
                }`}
                style={
                  active
                    ? { backgroundColor: 'var(--bg)', color: 'var(--text)' }
                    : undefined
                }
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Sheet Content */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto p-3 sm:p-4">
        {error && (
          <div role="alert" className="mb-3 px-3 py-2 rounded border border-red-300 cell-warn flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" /> {error}
            </span>
            <button type="button" onClick={() => setError(null)} className="underline">Dismiss</button>
          </div>
        )}

        {loading ? (
          <div className="sheet-card p-10 text-center flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin" /> Loading workbook…
          </div>
        ) : (
          <>
            {activeTab === 'compare' && <CompareTab />}
            {activeTab === 'plan-A' && <PlanTab code="A" />}
            {activeTab === 'plan-B' && <PlanTab code="B" />}
            {activeTab === 'plan-C' && <PlanTab code="C" />}
            {activeTab === 'details' && <DetailsTab />}
            {activeTab === 'lanes' && <LanesTab />}
            {activeTab === 'routes' && <RoutesTab />}
            {activeTab === 'master' && <MasterTab />}
            {activeTab === 'guide' && <GuideTab />}
            {!loading && error && (
              <div className="mt-3 text-center">
                <button type="button" onClick={reload} className="btn-sheet-primary">Retry</button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PlannerProvider>
        <WorkbookShell />
      </PlannerProvider>
    </ErrorBoundary>
  );
}
