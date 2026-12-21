import { usePlanner, uid } from '../../context/PlannerContext';
import { Plus, Trash2 } from 'lucide-react';

export default function RoutesTab() {
  const { wb, updateRoutes, setActiveTab } = usePlanner();
  if (!wb) return null;

  const points = wb.points || [];
  const pointNames = points.map((p) => p.name);
  const truckTypes = wb.truckTypes || [];

  const updateRow = (id, patch) => {
    updateRoutes(wb.routes.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const updateToll = (id, capacity, value) => {
    updateRoutes(
      wb.routes.map((r) => {
        if (r.id !== id) return r;
        return {
          ...r,
          tolls: {
            ...(r.tolls || {}),
            [String(capacity)]: value === '' ? 0 : Number(value),
          },
        };
      })
    );
  };

  const linkLane = (id, laneId) => {
    const lane = wb.lanes.find((l) => l.id === laneId);
    updateRow(
      id,
      lane
        ? {
            laneId,
            movementType: 'Loaded',
            fromPoint: lane.loadingPoint,
            toPoint: lane.unloadingPoint,
          }
        : { laneId: null }
    );
  };

  const addRoute = (movementType = 'Empty') => {
    const tolls = {};
    truckTypes.forEach((t) => { tolls[String(t.capacity)] = 0; });
    const newRoute = {
      id: uid(),
      movementType,
      laneId: null,
      fromPoint: pointNames[0] || '',
      toPoint: pointNames[1] || pointNames[0] || '',
      via: 'Direct',
      actualKm: 0,
      tolls,
      miscFwd: 0,
      miscRev: 0,
      daysFwd: 1,
      daysRev: 1,
      bidirectional: true,
    };
    updateRoutes([...wb.routes, newRoute]);
  };

  const removeRoute = (id) => {
    updateRoutes(wb.routes.filter((r) => r.id !== id));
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
            {p.name}
          </option>
        ))}
      </>
    );
  };

  return (
    <div className="space-y-4">
      <div className="sheet-card overflow-hidden">
        <div className="sheet-title-bar flex flex-wrap items-center justify-between gap-2">
          <span>Physical Routes — Actual KM, Per-Capacity Toll & Days</span>
          <div className="flex items-center gap-2 no-print">
            <button type="button" onClick={() => addRoute('Loaded')} className="btn-sheet py-1 text-[11px]">
              <Plus className="w-3 h-3" /> Add Loaded / Alt Route
            </button>
            <button type="button" onClick={() => addRoute('Empty')} className="btn-sheet-primary py-1 text-[11px]">
              <Plus className="w-3.5 h-3.5" /> Add Empty Route
            </button>
          </div>
        </div>

        <div className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
          From/To stay synced with{' '}
          <button type="button" onClick={() => setActiveTab('master')} className="underline font-medium hover:text-blue-600">
            Master
          </button>{' '}
          (and linked{' '}
          <button type="button" onClick={() => setActiveTab('lanes')} className="underline font-medium hover:text-blue-600">
            Lanes
          </button>
          ). Toll columns match your Truck Types. Tick <strong>2-way</strong> so reverse trips work automatically (as <em>Empty</em> unless a reverse lane exists).
        </div>

        <div className="overflow-x-auto">
          <table className="sheet-table">
            <thead>
              <tr>
                <th className="w-8 text-center">#</th>
                <th className="w-24">Type</th>
                <th className="min-w-[175px]">Billing Lane (if Loaded)</th>
                <th className="min-w-[140px]">From</th>
                <th className="min-w-[140px]">To</th>
                <th className="min-w-[125px]">Via</th>
                <th className="num w-20">Actual KM</th>
                {truckTypes.map((t) => (
                  <th key={t.id} className="num w-24">Toll {t.capacity} MT</th>
                ))}
                <th className="num w-20">Misc →</th>
                <th className="num w-20">Misc ←</th>
                <th className="num w-16">Days →</th>
                <th className="num w-16">Days ←</th>
                <th className="text-center w-14">2-way</th>
                <th className="w-10 text-center no-print">Del</th>
              </tr>
            </thead>
            <tbody>
              {wb.routes.map((r, idx) => {
                const isLoaded = r.movementType === 'Loaded';
                const linkedLaneObj = isLoaded && r.laneId ? wb.lanes.find((l) => l.id === r.laneId) : null;
                const linkedToLane = Boolean(linkedLaneObj);
                const displayFrom = linkedLaneObj ? linkedLaneObj.loadingPoint : r.fromPoint;
                const displayTo = linkedLaneObj ? linkedLaneObj.unloadingPoint : r.toPoint;
                return (
                  <tr key={r.id}>
                    <td className="text-center font-mono text-slate-500">{idx + 1}</td>
                    <td className="p-0.5">
                      <select
                        className="cell-input"
                        value={r.movementType}
                        onChange={(e) =>
                          updateRow(r.id, {
                            movementType: e.target.value,
                            ...(e.target.value === 'Empty' ? { laneId: null } : {}),
                          })
                        }
                      >
                        <option value="Loaded">Loaded</option>
                        <option value="Empty">Empty</option>
                      </select>
                    </td>
                    <td className="p-0.5">
                      {isLoaded ? (
                        <select
                          className="cell-input"
                          value={r.laneId || ''}
                          onChange={(e) => linkLane(r.id, e.target.value)}
                        >
                          <option value="">Auto-match pair</option>
                          {wb.lanes.map((lane) => (
                            <option key={lane.id} value={lane.id}>
                              {lane.loadingPoint} → {lane.unloadingPoint}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-[11px] text-slate-400 px-1.5">—</span>
                      )}
                    </td>
                    <td className="p-0.5">
                      {linkedToLane ? (
                        <div className="cell-calc px-2 py-1 text-xs rounded-sm truncate" title="Synced from linked Billing Lane">
                          {displayFrom}
                        </div>
                      ) : (
                        <select
                          className="cell-input"
                          value={r.fromPoint}
                          onChange={(e) => updateRow(r.id, { fromPoint: e.target.value })}
                        >
                          {renderPointOptions(r.fromPoint)}
                        </select>
                      )}
                    </td>
                    <td className="p-0.5">
                      {linkedToLane ? (
                        <div className="cell-calc px-2 py-1 text-xs rounded-sm truncate" title="Synced from linked Billing Lane">
                          {displayTo}
                        </div>
                      ) : (
                        <select
                          className="cell-input"
                          value={r.toPoint}
                          onChange={(e) => updateRow(r.id, { toPoint: e.target.value })}
                        >
                          {renderPointOptions(r.toPoint)}
                        </select>
                      )}
                    </td>
                    <td className="p-0.5">
                      <input
                        list="routes-via-list"
                        className="cell-input"
                        value={r.via}
                        placeholder="Direct"
                        onChange={(e) => updateRow(r.id, { via: e.target.value })}
                      />
                    </td>
                    <td className="p-0.5">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        className="cell-input font-mono text-right"
                        value={r.actualKm}
                        onChange={(e) => updateRow(r.id, { actualKm: e.target.value === '' ? 0 : Number(e.target.value) })}
                      />
                    </td>
                    {truckTypes.map((t) => (
                      <td key={t.id} className="p-0.5">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          className="cell-input font-mono text-right"
                          value={r.tolls?.[String(t.capacity)] ?? 0}
                          onChange={(e) => updateToll(r.id, t.capacity, e.target.value)}
                        />
                      </td>
                    ))}
                    <td className="p-0.5">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        className="cell-input font-mono text-right"
                        value={r.miscFwd}
                        onChange={(e) => updateRow(r.id, { miscFwd: e.target.value === '' ? 0 : Number(e.target.value) })}
                      />
                    </td>
                    <td className="p-0.5">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        disabled={!r.bidirectional}
                        className="cell-input font-mono text-right"
                        value={r.miscRev}
                        onChange={(e) => updateRow(r.id, { miscRev: e.target.value === '' ? 0 : Number(e.target.value) })}
                      />
                    </td>
                    <td className="p-0.5">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        className="cell-input font-mono text-right"
                        value={r.daysFwd}
                        onChange={(e) => updateRow(r.id, { daysFwd: e.target.value === '' ? 0 : Number(e.target.value) })}
                      />
                    </td>
                    <td className="p-0.5">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        disabled={!r.bidirectional}
                        className="cell-input font-mono text-right"
                        value={r.daysRev}
                        onChange={(e) => updateRow(r.id, { daysRev: e.target.value === '' ? 0 : Number(e.target.value) })}
                      />
                    </td>
                    <td className="text-center">
                      <input
                        type="checkbox"
                        checked={Boolean(r.bidirectional)}
                        onChange={(e) => updateRow(r.id, { bidirectional: e.target.checked })}
                        aria-label={`Route ${idx + 1} bidirectional`}
                      />
                    </td>
                    <td className="text-center no-print">
                      <button type="button" onClick={() => removeRoute(r.id)} className="btn-sheet-danger p-1" title="Delete route">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {wb.routes.length === 0 && (
                <tr>
                  <td colSpan={13 + truckTypes.length} className="text-center py-6 text-slate-500">
                    No routes yet. Add a Billing Lane or click <strong>+ Add Empty Route</strong>.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <datalist id="routes-via-list">
        {(wb.viaNames || []).map((v) => <option key={v} value={v} />)}
      </datalist>
    </div>
  );
}
