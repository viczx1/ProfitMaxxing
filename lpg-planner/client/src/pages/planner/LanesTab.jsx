import { usePlanner, uid } from '../../context/PlannerContext';
import { getLaneBilledKm, formatINR, formatNum } from '../../lib/plannerEngine';
import { Plus, Trash2 } from 'lucide-react';

export default function LanesTab() {
  const { wb, updateLanes, setActiveTab } = usePlanner();
  if (!wb) return null;

  const points = wb.points || [];
  const pointNames = points.map((p) => p.name);
  const sampleCap = wb.truckTypes[0]?.capacity || 18;

  const updateRow = (id, patch) => {
    const next = wb.lanes.map((l) => {
      if (l.id !== id) return l;
      const updated = { ...l, ...patch };
      updated.billedKm = getLaneBilledKm(updated);
      return updated;
    });
    updateLanes(next);
  };

  const addLane = () => {
    const loading = points.find((p) => p.type === 'Loading')?.name || pointNames[0] || '';
    const unloading = points.find((p) => p.type === 'Unloading')?.name || pointNames[1] || pointNames[0] || '';
    const newLane = {
      id: uid(),
      loadingPoint: loading,
      unloadingPoint: unloading,
      billingMode: 'one_way_x2',
      inputKm: 0,
      billedKm: 0,
      ratePerMtKm: 2.5,
      flatFreight: 0,
      note: '',
    };
    updateLanes([...wb.lanes, newLane]);
  };

  const removeLane = (id) => {
    updateLanes(wb.lanes.filter((l) => l.id !== id));
  };

  const renderPointOptions = (currentVal) => {
    const exists = pointNames.some((n) => n.trim().toLowerCase() === String(currentVal || '').trim().toLowerCase());
    return (
      <>
        <option value="">— Select point —</option>
        {!exists && currentVal && (
          <option value={currentVal}>{currentVal} (not in Master)</option>
        )}
        {points.map((p) => (
          <option key={p.id} value={p.name}>
            {p.name} ({p.type})
          </option>
        ))}
      </>
    );
  };

  return (
    <div className="space-y-4">
      <div className="sheet-card overflow-hidden">
        <div className="sheet-title-bar flex flex-wrap items-center justify-between gap-2">
          <span>Billing Lanes — Commercial Revenue Rules (Loaded Movements)</span>
          <div className="flex items-center gap-2 no-print">
            <button type="button" onClick={addLane} className="btn-sheet-primary py-1 text-[11px]">
              <Plus className="w-3.5 h-3.5" /> Add Lane
            </button>
          </div>
        </div>

        <div className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span>
            Points come directly from{' '}
            <button type="button" onClick={() => setActiveTab('master')} className="underline font-medium hover:text-blue-600">
              Master
            </button>{' '}
            (renaming a point updates Lanes &amp; Routes automatically). Billing mode:{' '}
            <strong>One-way × 2</strong>, <strong>Direct KM</strong>, or <strong>Flat rate</strong>.
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="sheet-table">
            <thead>
              <tr>
                <th className="w-8 text-center">#</th>
                <th className="min-w-[175px]">Loading Point</th>
                <th className="min-w-[175px]">Unloading Point</th>
                <th className="min-w-[140px]">Billing Mode</th>
                <th className="num w-28">Input KM</th>
                <th className="num w-28">Billed KM (auto)</th>
                <th className="num w-28">Rate (₹/MT-KM)</th>
                <th className="num w-28">Flat Freight (₹)</th>
                <th className="num w-32">Preview @ {sampleCap} MT</th>
                <th className="min-w-[160px]">Client / Note</th>
                <th className="w-10 text-center no-print">Del</th>
              </tr>
            </thead>
            <tbody>
              {wb.lanes.map((lane, idx) => {
                const billedKm = getLaneBilledKm(lane);
                const isFlat = lane.billingMode === 'flat_rate';
                const previewRev = isFlat
                  ? Number(lane.flatFreight || 0)
                  : billedKm * Number(lane.ratePerMtKm || 0) * sampleCap;
                return (
                  <tr key={lane.id}>
                    <td className="text-center font-mono text-slate-500">{idx + 1}</td>
                    <td className="p-0.5">
                      <select
                        className="cell-input"
                        value={lane.loadingPoint}
                        onChange={(e) => updateRow(lane.id, { loadingPoint: e.target.value })}
                        aria-label={`Lane ${idx + 1} loading point`}
                      >
                        {renderPointOptions(lane.loadingPoint)}
                      </select>
                    </td>
                    <td className="p-0.5">
                      <select
                        className="cell-input"
                        value={lane.unloadingPoint}
                        onChange={(e) => updateRow(lane.id, { unloadingPoint: e.target.value })}
                        aria-label={`Lane ${idx + 1} unloading point`}
                      >
                        {renderPointOptions(lane.unloadingPoint)}
                      </select>
                    </td>
                    <td className="p-0.5">
                      <select
                        className="cell-input"
                        value={lane.billingMode}
                        onChange={(e) => updateRow(lane.id, { billingMode: e.target.value })}
                      >
                        <option value="one_way_x2">One-way × 2</option>
                        <option value="direct_km">Direct KM</option>
                        <option value="flat_rate">Flat rate</option>
                      </select>
                    </td>
                    <td className="p-0.5">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        className="cell-input font-mono text-right"
                        value={lane.inputKm}
                        onChange={(e) => updateRow(lane.id, { inputKm: e.target.value === '' ? 0 : Number(e.target.value) })}
                      />
                    </td>
                    <td className="num font-mono cell-calc font-semibold">
                      {formatNum(billedKm, 0)}
                    </td>
                    <td className="p-0.5">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        disabled={isFlat}
                        className="cell-input font-mono text-right"
                        value={lane.ratePerMtKm}
                        onChange={(e) => updateRow(lane.id, { ratePerMtKm: e.target.value === '' ? 0 : Number(e.target.value) })}
                      />
                    </td>
                    <td className="p-0.5">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        disabled={!isFlat}
                        className="cell-input font-mono text-right"
                        value={lane.flatFreight}
                        onChange={(e) => updateRow(lane.id, { flatFreight: e.target.value === '' ? 0 : Number(e.target.value) })}
                      />
                    </td>
                    <td className="num font-mono cell-result">{formatINR(previewRev)}</td>
                    <td className="p-0.5">
                      <input
                        type="text"
                        className="cell-input"
                        value={lane.note || ''}
                        onChange={(e) => updateRow(lane.id, { note: e.target.value })}
                        placeholder="Optional client / ref"
                      />
                    </td>
                    <td className="text-center no-print">
                      <button type="button" onClick={() => removeLane(lane.id)} className="btn-sheet-danger p-1" title="Delete lane">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {wb.lanes.length === 0 && (
                <tr>
                  <td colSpan={11} className="text-center py-6 text-slate-500">
                    No billing lanes yet. Click <strong>+ Add Lane</strong> to add your first paid movement.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
