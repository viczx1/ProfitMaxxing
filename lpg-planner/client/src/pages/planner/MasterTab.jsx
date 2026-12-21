import { useState } from 'react';
import { usePlanner, uid } from '../../context/PlannerContext';
import { Plus, Trash2 } from 'lucide-react';

export default function MasterTab() {
  const { wb, updateMaster } = usePlanner();
  const [newVia, setNewVia] = useState('');
  if (!wb) return null;

  const setSetting = (key, val) => {
    updateMaster({ settings: { ...wb.settings, [key]: val === '' ? 0 : Number(val) } });
  };

  const updateTruck = (id, patch) => {
    updateMaster({
      truckTypes: wb.truckTypes.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    });
  };

  const addTruck = () => {
    const maxCap = wb.truckTypes.reduce((m, t) => Math.max(m, Number(t.capacity || 0)), 18);
    updateMaster({
      truckTypes: [
        ...wb.truckTypes,
        { id: uid(), capacity: maxCap + 2, loadedMileage: 3.0, emptyMileage: 4.0 },
      ],
    });
  };

  const removeTruck = (id) => {
    if (wb.truckTypes.length <= 1) return;
    updateMaster({ truckTypes: wb.truckTypes.filter((t) => t.id !== id) });
  };

  const updatePoint = (id, patch) => {
    updateMaster({
      points: wb.points.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    });
  };

  const addPoint = () => {
    updateMaster({
      points: [...wb.points, { id: uid(), name: '', type: 'Both', note: '' }],
    });
  };

  const removePoint = (id) => {
    updateMaster({ points: wb.points.filter((p) => p.id !== id) });
  };

  const addVia = (e) => {
    e.preventDefault();
    const trimmed = newVia.trim();
    if (!trimmed) return;
    if (wb.viaNames.some((v) => v.toLowerCase() === trimmed.toLowerCase())) {
      setNewVia('');
      return;
    }
    updateMaster({ viaNames: [...wb.viaNames, trimmed] });
    setNewVia('');
  };

  const removeVia = (name) => {
    updateMaster({ viaNames: wb.viaNames.filter((v) => v !== name) });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* GENERAL INPUTS */}
        <div className="sheet-card overflow-hidden">
          <div className="sheet-title-bar">General Inputs (Feed All Plans Unless Overridden)</div>
          <table className="sheet-table">
            <thead>
              <tr>
                <th>Parameter</th>
                <th className="num w-32">Value</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Diesel price (₹ / litre)</td>
                <td className="p-0.5">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    className="cell-input font-mono text-right"
                    value={wb.settings.dieselPrice}
                    onChange={(e) => setSetting('dieselPrice', e.target.value)}
                  />
                </td>
                <td className="text-[11px] text-slate-500">Approx. average diesel price</td>
              </tr>
              <tr>
                <td>Driver monthly salary (₹)</td>
                <td className="p-0.5">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    className="cell-input font-mono text-right"
                    value={wb.settings.monthlySalary}
                    onChange={(e) => setSetting('monthlySalary', e.target.value)}
                  />
                </td>
                <td className="text-[11px] text-slate-500">Fixed pay; overridable per plan</td>
              </tr>
              <tr>
                <td>Salary days per month</td>
                <td className="p-0.5">
                  <input
                    type="number"
                    step="any"
                    min="1"
                    className="cell-input font-mono text-right"
                    value={wb.settings.salaryDivisor}
                    onChange={(e) => setSetting('salaryDivisor', e.target.value === '' ? 30 : Math.max(1, Number(e.target.value)))}
                  />
                </td>
                <td className="text-[11px] text-slate-500">Divisor to prorate salary by days</td>
              </tr>
              <tr>
                <td>Driver bonus (₹ / billed km)</td>
                <td className="p-0.5">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    className="cell-input font-mono text-right"
                    value={wb.settings.bonusRate}
                    onChange={(e) => setSetting('bonusRate', e.target.value)}
                  />
                </td>
                <td className="text-[11px] text-slate-500">Paid on loaded billed km only</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* TRUCK TYPES */}
        <div className="sheet-card overflow-hidden">
          <div className="sheet-title-bar flex items-center justify-between">
            <span>Truck Types (Capacity, Loaded & Empty Mileage)</span>
            <button type="button" onClick={addTruck} className="btn-sheet-primary py-0.5 text-[11px] no-print">
              <Plus className="w-3 h-3" /> Add Truck
            </button>
          </div>
          <table className="sheet-table">
            <thead>
              <tr>
                <th className="num">Capacity (MT)</th>
                <th className="num">Loaded km/L</th>
                <th className="num">Empty km/L</th>
                <th className="w-10 text-center no-print">Del</th>
              </tr>
            </thead>
            <tbody>
              {wb.truckTypes.map((t) => (
                <tr key={t.id}>
                  <td className="p-0.5">
                    <input
                      type="number"
                      step="any"
                      min="0.1"
                      className="cell-input font-mono text-right font-semibold"
                      value={t.capacity}
                      onChange={(e) => updateTruck(t.id, { capacity: e.target.value === '' ? 18 : Number(e.target.value) })}
                    />
                  </td>
                  <td className="p-0.5">
                    <input
                      type="number"
                      step="any"
                      min="0.1"
                      className="cell-input font-mono text-right"
                      value={t.loadedMileage}
                      onChange={(e) => updateTruck(t.id, { loadedMileage: e.target.value === '' ? 0.1 : Number(e.target.value) })}
                    />
                  </td>
                  <td className="p-0.5">
                    <input
                      type="number"
                      step="any"
                      min="0.1"
                      className="cell-input font-mono text-right"
                      value={t.emptyMileage}
                      onChange={(e) => updateTruck(t.id, { emptyMileage: e.target.value === '' ? 0.1 : Number(e.target.value) })}
                    />
                  </td>
                  <td className="text-center no-print">
                    <button
                      type="button"
                      disabled={wb.truckTypes.length <= 1}
                      onClick={() => removeTruck(t.id)}
                      className="btn-sheet-danger p-1 disabled:opacity-30"
                      title="Delete truck type"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-3 py-1.5 text-[10px] text-slate-500">
            Adding a capacity automatically adds a Toll column on the <strong>Routes</strong> sheet and a dropdown option on Plans A/B/C.
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* POINTS */}
        <div className="sheet-card overflow-hidden lg:col-span-2">
          <div className="sheet-title-bar flex items-center justify-between">
            <span>Points (Loading & Unloading Locations)</span>
            <button type="button" onClick={addPoint} className="btn-sheet-primary py-0.5 text-[11px] no-print">
              <Plus className="w-3 h-3" /> Add Point
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="sheet-table">
              <thead>
                <tr>
                  <th className="w-8 text-center">#</th>
                  <th>Point Name</th>
                  <th className="w-32">Type</th>
                  <th>Client / Note (optional)</th>
                  <th className="w-10 text-center no-print">Del</th>
                </tr>
              </thead>
              <tbody>
                {wb.points.map((p, idx) => (
                  <tr key={p.id}>
                    <td className="text-center font-mono text-slate-500">{idx + 1}</td>
                    <td className="p-0.5">
                      <input
                        type="text"
                        className="cell-input font-medium"
                        value={p.name}
                        placeholder="e.g. Mangaluru Terminal"
                        onChange={(e) => updatePoint(p.id, { name: e.target.value })}
                      />
                    </td>
                    <td className="p-0.5">
                      <select
                        className="cell-input"
                        value={p.type}
                        onChange={(e) => updatePoint(p.id, { type: e.target.value })}
                      >
                        <option value="Loading">Loading</option>
                        <option value="Unloading">Unloading</option>
                        <option value="Both">Both</option>
                      </select>
                    </td>
                    <td className="p-0.5">
                      <input
                        type="text"
                        className="cell-input"
                        value={p.note || ''}
                        placeholder="Optional client or city"
                        onChange={(e) => updatePoint(p.id, { note: e.target.value })}
                      />
                    </td>
                    <td className="text-center no-print">
                      <button type="button" onClick={() => removePoint(p.id)} className="btn-sheet-danger p-1" title="Delete point">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* VIA NAMES */}
        <div className="sheet-card overflow-hidden flex flex-col">
          <div className="sheet-title-bar">Via Names (Quick Suggestions)</div>
          <div className="p-3 space-y-3 flex-1">
            <p className="text-[11px] text-slate-500">
              Routes allow any free-text Via name. This list provides quick dropdown suggestions.
            </p>
            <form onSubmit={addVia} className="flex gap-1.5 no-print">
              <input
                type="text"
                className="cell-input border border-slate-300 dark:border-slate-700"
                placeholder="e.g. Via Bengaluru"
                value={newVia}
                onChange={(e) => setNewVia(e.target.value)}
              />
              <button type="submit" className="btn-sheet-primary">Add</button>
            </form>
            <div className="space-y-1">
              {wb.viaNames.map((v) => (
                <div key={v} className="flex items-center justify-between px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs">
                  <span>{v}</span>
                  <button type="button" onClick={() => removeVia(v)} className="text-red-500 hover:underline text-[11px] no-print">
                    remove
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
