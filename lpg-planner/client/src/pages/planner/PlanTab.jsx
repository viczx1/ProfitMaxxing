import { useMemo } from 'react';
import { usePlanner, uid } from '../../context/PlannerContext';
import { buildRouteChoices, formatINR, formatNum } from '../../lib/plannerEngine';
import { Plus, Trash2, Copy, ArrowUp, ArrowDown, RotateCcw, AlertTriangle } from 'lucide-react';

export default function PlanTab({ code }) {
  const { wb, computed, updateScenario, copyScenario, setActiveTab } = usePlanner();
  if (!wb || !computed) return null;

  const scenario = wb.scenarios[code];
  const calc = computed[code];
  const { params, summary, legs } = calc;
  const routeChoices = useMemo(() => buildRouteChoices(wb.routes, wb.lanes), [wb.routes, wb.lanes]);
  const otherCodes = ['A', 'B', 'C'].filter((c) => c !== code);

  const patchScenario = (patch) => {
    updateScenario(code, (prev) => ({ ...prev, ...patch }));
  };

  const addLeg = () => {
    const lastLeg = legs[legs.length - 1];
    // Smart default: pick a route starting where the previous leg ended!
    let suggested = null;
    if (lastLeg?.toPoint) {
      suggested = routeChoices.find(
        (c) => c.fromPoint.trim().toLowerCase() === lastLeg.toPoint.trim().toLowerCase()
      );
    }
    if (!suggested) suggested = routeChoices[0] || null;
    updateScenario(code, (prev) => ({
      ...prev,
      legs: [
        ...prev.legs,
        {
          id: uid(),
          routeId: suggested?.routeId || null,
          direction: suggested?.direction || 'fwd',
          overrideDays: null,
          overrideToll: null,
          overrideMisc: null,
        },
      ],
    }));
  };

  const updateLeg = (legId, patch) => {
    updateScenario(code, (prev) => ({
      ...prev,
      legs: prev.legs.map((l) => (l.id === legId ? { ...l, ...patch } : l)),
    }));
  };

  const selectRoute = (legId, key) => {
    if (!key) {
      updateLeg(legId, { routeId: null, direction: 'fwd', overrideDays: null, overrideToll: null, overrideMisc: null });
      return;
    }
    const [routeId, direction] = key.split('|');
    updateLeg(legId, { routeId, direction: direction || 'fwd', overrideDays: null, overrideToll: null, overrideMisc: null });
  };

  const moveLeg = (idx, delta) => {
    const nextIdx = idx + delta;
    updateScenario(code, (prev) => {
      if (nextIdx < 0 || nextIdx >= prev.legs.length) return prev;
      const arr = [...prev.legs];
      const [item] = arr.splice(idx, 1);
      arr.splice(nextIdx, 0, item);
      return { ...prev, legs: arr };
    });
  };

  const duplicateLeg = (idx) => {
    updateScenario(code, (prev) => {
      const arr = [...prev.legs];
      arr.splice(idx + 1, 0, { ...arr[idx], id: uid() });
      return { ...prev, legs: arr };
    });
  };

  const removeLeg = (legId) => {
    updateScenario(code, (prev) => ({
      ...prev,
      legs: prev.legs.filter((l) => l.id !== legId),
    }));
  };

  const clearLegs = () => {
    if (!window.confirm(`Clear all legs from Plan ${code}?`)) return;
    patchScenario({ legs: [] });
  };

  const resetOverrides = () => {
    patchScenario({
      overrideLoadedMileage: null,
      overrideEmptyMileage: null,
      overrideDieselPrice: null,
      overrideMonthlySalary: null,
      overrideSalaryDivisor: null,
      overrideBonusRate: null,
    });
  };

  const hasAnyOverride =
    scenario.overrideLoadedMileage !== null ||
    scenario.overrideEmptyMileage !== null ||
    scenario.overrideDieselPrice !== null ||
    scenario.overrideMonthlySalary !== null ||
    scenario.overrideSalaryDivisor !== null ||
    scenario.overrideBonusRate !== null;

  const numOrNull = (v) => (v === '' ? null : Number(v));

  return (
    <div className="space-y-4">
      {/* Plan Header Bar */}
      <div className="sheet-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap flex-1 min-w-[260px]">
          <span className="px-2.5 py-1 rounded bg-slate-900 text-white font-bold text-xs tracking-wider">
            PLAN {code}
          </span>
          <input
            type="text"
            value={scenario.name}
            onChange={(e) => patchScenario({ name: e.target.value })}
            className="cell-input font-semibold text-sm max-w-xs border border-slate-300 dark:border-slate-700"
            aria-label={`Plan ${code} name`}
            placeholder={`Plan ${code} name`}
          />
          {summary.gapCount > 0 && (
            <span className="pill-warn inline-flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> {summary.gapCount} route gap{summary.gapCount === 1 ? '' : 's'}
            </span>
          )}
          {summary.missingRouteCount > 0 && (
            <span className="pill-warn">
              {summary.missingRouteCount} missing route{summary.missingRouteCount === 1 ? '' : 's'}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 no-print">
          {otherCodes.map((from) => (
            <button
              key={from}
              type="button"
              onClick={() => copyScenario(from, code)}
              className="btn-sheet text-[11px]"
              title={`Overwrite Plan ${code} with a copy of Plan ${from}`}
            >
              <Copy className="w-3 h-3" /> Copy from {from}
            </button>
          ))}
          <button type="button" onClick={clearLegs} className="btn-sheet-danger">
            Clear legs
          </button>
        </div>
      </div>

      {/* 3-Column Excel Summary Header: PLAN INPUTS | FINANCIALS (₹) | OPERATIONS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* PLAN INPUTS */}
        <div className="sheet-card overflow-hidden">
          <div className="sheet-title-bar flex items-center justify-between">
            <span>Plan Inputs</span>
            {hasAnyOverride && (
              <button
                type="button"
                onClick={resetOverrides}
                className="font-normal normal-case text-[10px] underline hover:text-amber-300 inline-flex items-center gap-1"
              >
                <RotateCcw className="w-2.5 h-2.5" /> Reset to Master
              </button>
            )}
          </div>
          <table className="sheet-table">
            <tbody>
              <tr>
                <td>Truck capacity (MT)</td>
                <td className="w-28 p-0">
                  <select
                    className="cell-input font-mono font-bold text-right"
                    value={scenario.truckCapacity}
                    onChange={(e) => patchScenario({ truckCapacity: Number(e.target.value) })}
                    aria-label="Truck capacity"
                  >
                    {wb.truckTypes.map((t) => (
                      <option key={t.id} value={t.capacity}>{t.capacity} MT</option>
                    ))}
                    {!wb.truckTypes.some((t) => Number(t.capacity) === Number(scenario.truckCapacity)) && (
                      <option value={scenario.truckCapacity}>{scenario.truckCapacity} MT</option>
                    )}
                  </select>
                </td>
              </tr>
              <OverrideRow
                label="Loaded mileage (km/L)"
                value={scenario.overrideLoadedMileage}
                masterDefault={params.defaults.loadedMileage}
                onChange={(v) => patchScenario({ overrideLoadedMileage: numOrNull(v) })}
              />
              <OverrideRow
                label="Empty mileage (km/L)"
                value={scenario.overrideEmptyMileage}
                masterDefault={params.defaults.emptyMileage}
                onChange={(v) => patchScenario({ overrideEmptyMileage: numOrNull(v) })}
              />
              <OverrideRow
                label="Diesel price (₹/L)"
                value={scenario.overrideDieselPrice}
                masterDefault={params.defaults.dieselPrice}
                onChange={(v) => patchScenario({ overrideDieselPrice: numOrNull(v) })}
              />
              <OverrideRow
                label="Driver monthly salary (₹)"
                value={scenario.overrideMonthlySalary}
                masterDefault={params.defaults.monthlySalary}
                onChange={(v) => patchScenario({ overrideMonthlySalary: numOrNull(v) })}
              />
              <OverrideRow
                label="Salary days per month"
                value={scenario.overrideSalaryDivisor}
                masterDefault={params.defaults.salaryDivisor}
                onChange={(v) => patchScenario({ overrideSalaryDivisor: numOrNull(v) })}
              />
              <OverrideRow
                label="Bonus (₹ / billed km)"
                value={scenario.overrideBonusRate}
                masterDefault={params.defaults.bonusRate}
                onChange={(v) => patchScenario({ overrideBonusRate: numOrNull(v) })}
              />
              <tr>
                <td>Halting revenue — manual (₹)</td>
                <td className="w-28 p-0">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    className="cell-input font-mono text-right"
                    value={scenario.haltingRevenue}
                    onChange={(e) => patchScenario({ haltingRevenue: e.target.value === '' ? 0 : Number(e.target.value) })}
                  />
                </td>
              </tr>
            </tbody>
          </table>
          <div className="px-2.5 py-1.5 text-[10px] text-slate-500 dark:text-slate-400">
            Blank/faded values inherit from <strong>Master</strong>. Type to override for Plan {code} only.
          </div>
        </div>

        {/* FINANCIALS (₹) */}
        <div className="sheet-card overflow-hidden">
          <div className="sheet-title-bar">Financials (₹)</div>
          <table className="sheet-table">
            <tbody>
              <tr><td>Freight revenue</td><td className="num font-mono cell-calc">{formatINR(summary.freightRevenue)}</td></tr>
              <tr><td>Halting revenue</td><td className="num font-mono cell-calc">{formatINR(summary.haltingRevenue)}</td></tr>
              <tr><td className="font-bold">Total revenue</td><td className="num font-mono font-bold cell-calc">{formatINR(summary.totalRevenue)}</td></tr>
              <tr><td>Diesel</td><td className="num font-mono cell-calc">{formatINR(summary.dieselExpense)}</td></tr>
              <tr><td>Toll</td><td className="num font-mono cell-calc">{formatINR(summary.tollExpense)}</td></tr>
              <tr><td>Misc expense</td><td className="num font-mono cell-calc">{formatINR(summary.miscExpense)}</td></tr>
              <tr><td>Driver salary (time-based)</td><td className="num font-mono cell-calc">{formatINR(summary.salaryAllocation)}</td></tr>
              <tr><td>Driver bonus (billed KM)</td><td className="num font-mono cell-calc">{formatINR(summary.driverBonus)}</td></tr>
              <tr><td className="font-bold">Total expenses</td><td className="num font-mono font-bold cell-calc">{formatINR(summary.totalExpenses)}</td></tr>
              <tr>
                <td className={summary.netContribution < 0 ? 'cell-warn' : 'cell-result'}>NET CONTRIBUTION</td>
                <td className={`num font-mono ${summary.netContribution < 0 ? 'cell-warn' : 'cell-result'}`}>
                  {formatINR(summary.netContribution)}
                </td>
              </tr>
              <tr>
                <td className="font-semibold">Contribution per day</td>
                <td className="num font-mono font-semibold cell-calc">{formatINR(summary.contributionPerDay)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* OPERATIONS */}
        <div className="sheet-card overflow-hidden">
          <div className="sheet-title-bar">Operations</div>
          <table className="sheet-table">
            <tbody>
              <tr><td>Total days (sum of legs)</td><td className="num font-mono cell-calc font-bold">{formatNum(summary.totalDays, 1)}</td></tr>
              <tr><td>Loaded / empty legs</td><td className="num font-mono cell-calc">{summary.loadedLegsCount} / {summary.emptyLegsCount}</td></tr>
              <tr><td>Billed km (loaded)</td><td className="num font-mono cell-calc">{formatNum(summary.billedKm, 0)}</td></tr>
              <tr><td>Running km (actual)</td><td className="num font-mono cell-calc font-bold">{formatNum(summary.totalActualKm, 0)}</td></tr>
              <tr><td>Empty running km</td><td className="num font-mono cell-calc">{formatNum(summary.emptyKm, 0)}</td></tr>
              <tr><td>Empty km %</td><td className="num font-mono cell-calc">{formatNum(summary.emptyKmPct, 1)}%</td></tr>
              <tr><td>Billing efficiency (billed/run)</td><td className="num font-mono cell-calc">{formatNum(summary.billingEfficiencyPct, 1)}%</td></tr>
              <tr><td>Diesel (litres)</td><td className="num font-mono cell-calc">{formatNum(summary.dieselLitres, 1)} L</td></tr>
              <tr><td>Average mileage (km/L)</td><td className="num font-mono cell-calc">{formatNum(summary.avgMileage, 2)}</td></tr>
              <tr><td>Driver earning / running km</td><td className="num font-mono cell-calc">{formatINR(summary.driverEarningPerActualKm, 2)}</td></tr>
              <tr><td>Revenue / running km</td><td className="num font-mono cell-calc">{formatINR(summary.revenuePerActualKm, 2)}</td></tr>
              <tr><td>Contribution / running km</td><td className="num font-mono cell-calc font-bold">{formatINR(summary.contributionPerActualKm, 2)}</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Trip Legs Spreadsheet Grid */}
      <div className="sheet-card overflow-hidden">
        <div className="sheet-title-bar flex flex-wrap items-center justify-between gap-2">
          <span>Trip Legs — Pick Route & Direction (everything else auto-fills)</span>
          <div className="flex items-center gap-2 no-print">
            {routeChoices.length === 0 && (
              <button type="button" onClick={() => setActiveTab('routes')} className="btn-sheet text-[11px] py-0.5">
                Add routes first →
              </button>
            )}
            <button type="button" onClick={addLeg} className="btn-sheet-primary py-1 text-[11px]">
              <Plus className="w-3.5 h-3.5" /> Add Leg
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="sheet-table">
            <thead>
              <tr>
                <th className="w-8 text-center">#</th>
                <th className="min-w-[270px]">Route (From → To / Via)</th>
                <th className="text-center">Check</th>
                <th className="text-center">Type</th>
                <th className="num">Actual KM</th>
                <th className="num">Billed KM</th>
                <th className="num">Revenue ₹</th>
                <th className="num">Diesel (L)</th>
                <th className="num">Diesel ₹</th>
                <th className="num w-20">Toll ₹</th>
                <th className="num w-20">Misc ₹</th>
                <th className="num w-16">Days</th>
                <th className="num">Bonus ₹</th>
                <th className="w-24 text-center no-print">Row</th>
              </tr>
            </thead>
            <tbody>
              {scenario.legs.map((rawLeg, idx) => {
                const l = legs.find((x) => x.id === rawLeg.id) || {};
                const selectedKey = rawLeg.routeId ? `${rawLeg.routeId}|${rawLeg.direction || 'fwd'}` : '';
                const hasGap = l.continuityStatus === 'GAP';
                const missing = l.routeStatus === 'NOT FOUND';
                const oneWay = l.routeStatus === 'ONE-WAY';
                return (
                  <tr key={rawLeg.id} className={hasGap || missing || oneWay ? 'bg-red-50/40 dark:bg-red-950/20' : ''}>
                    <td className="text-center font-mono text-slate-500">{idx + 1}</td>
                    <td className="p-0.5">
                      <select
                        className="cell-input"
                        value={selectedKey}
                        onChange={(e) => selectRoute(rawLeg.id, e.target.value)}
                        aria-label={`Leg ${idx + 1} route`}
                      >
                        <option value="">— Select route —</option>
                        {routeChoices.map((rc) => (
                          <option key={rc.key} value={rc.key}>{rc.label}</option>
                        ))}
                        {missing && (
                          <option value={selectedKey}>[Missing route]</option>
                        )}
                        {oneWay && (
                          <option value={selectedKey}>{l.fromPoint} → {l.toPoint} [2-way disabled]</option>
                        )}
                      </select>
                    </td>
                    <td className="text-center whitespace-nowrap" title={l.continuityNote || ''}>
                      {missing ? (
                        <span className="pill-warn">MISSING</span>
                      ) : oneWay ? (
                        <span className="pill-warn">ONE-WAY</span>
                      ) : hasGap ? (
                        <span className="pill-warn">GAP: {l.continuityNote?.replace('Expected start at ', '≠ ')}</span>
                      ) : rawLeg.routeId ? (
                        <span className="pill-ok">OK</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="text-center">
                      {rawLeg.routeId ? (
                        <span className={l.movementType === 'Loaded' ? 'pill-loaded' : 'pill-empty'}>
                          {l.movementType}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="num font-mono cell-calc">{rawLeg.routeId ? formatNum(l.actualKm, 0) : '—'}</td>
                    <td className="num font-mono cell-calc">{rawLeg.routeId ? formatNum(l.billedKm, 0) : '—'}</td>
                    <td className={`num font-mono ${l.revenue > 0 ? 'cell-result' : 'cell-calc'}`}>
                      {rawLeg.routeId ? formatINR(l.revenue) : '—'}
                    </td>
                    <td className="num font-mono cell-calc">{rawLeg.routeId ? formatNum(l.dieselLitres, 1) : '—'}</td>
                    <td className="num font-mono cell-calc">{rawLeg.routeId ? formatINR(l.dieselCost) : '—'}</td>
                    <td className="p-0.5">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        className="cell-input font-mono text-right"
                        placeholder={rawLeg.routeId ? String(l.defaults?.toll ?? 0) : '0'}
                        value={rawLeg.overrideToll ?? ''}
                        title={l.isTollOverridden ? 'Overridden for this leg (clear to use route toll)' : 'From route (type to override)'}
                        onChange={(e) => updateLeg(rawLeg.id, { overrideToll: numOrNull(e.target.value) })}
                      />
                    </td>
                    <td className="p-0.5">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        className="cell-input font-mono text-right"
                        placeholder={rawLeg.routeId ? String(l.defaults?.misc ?? 0) : '0'}
                        value={rawLeg.overrideMisc ?? ''}
                        title={l.isMiscOverridden ? 'Overridden for this leg (clear to use route misc)' : 'From route (type to override)'}
                        onChange={(e) => updateLeg(rawLeg.id, { overrideMisc: numOrNull(e.target.value) })}
                      />
                    </td>
                    <td className="p-0.5">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        className="cell-input font-mono text-right"
                        placeholder={rawLeg.routeId ? String(l.defaults?.days ?? 0) : '0'}
                        value={rawLeg.overrideDays ?? ''}
                        title={l.isDaysOverridden ? 'Overridden for this leg (clear to use route days)' : 'From route (type to override)'}
                        onChange={(e) => updateLeg(rawLeg.id, { overrideDays: numOrNull(e.target.value) })}
                      />
                    </td>
                    <td className="num font-mono cell-calc">{rawLeg.routeId ? formatINR(l.driverBonus) : '—'}</td>
                    <td className="text-center no-print">
                      <div className="inline-flex items-center gap-0.5">
                        <button type="button" onClick={() => moveLeg(idx, -1)} disabled={idx === 0} className="btn-sheet p-1" title="Move up">
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button type="button" onClick={() => moveLeg(idx, 1)} disabled={idx === scenario.legs.length - 1} className="btn-sheet p-1" title="Move down">
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button type="button" onClick={() => duplicateLeg(idx)} className="btn-sheet p-1" title="Duplicate leg">
                          <Copy className="w-3 h-3" />
                        </button>
                        <button type="button" onClick={() => removeLeg(rawLeg.id)} className="btn-sheet-danger p-1" title="Remove leg">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {scenario.legs.length === 0 && (
                <tr>
                  <td colSpan={14} className="text-center py-6 text-slate-500">
                    No trip legs yet. Click <strong>+ Add Leg</strong> to start building Plan {code}.
                  </td>
                </tr>
              )}
            </tbody>
            {legs.length > 0 && (
              <tfoot>
                <tr className="font-bold">
                  <td colSpan={4} className="cell-calc text-right">TOTALS (before time-based salary)</td>
                  <td className="num font-mono cell-calc">{formatNum(summary.totalActualKm, 0)}</td>
                  <td className="num font-mono cell-calc">{formatNum(summary.billedKm, 0)}</td>
                  <td className="num font-mono cell-result">{formatINR(summary.freightRevenue)}</td>
                  <td className="num font-mono cell-calc">{formatNum(summary.dieselLitres, 1)}</td>
                  <td className="num font-mono cell-calc">{formatINR(summary.dieselExpense)}</td>
                  <td className="num font-mono cell-calc">{formatINR(summary.tollExpense)}</td>
                  <td className="num font-mono cell-calc">{formatINR(summary.miscExpense)}</td>
                  <td className="num font-mono cell-calc">{formatNum(summary.totalDays, 1)}</td>
                  <td className="num font-mono cell-calc">{formatINR(summary.driverBonus)}</td>
                  <td className="no-print" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <div className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap justify-between gap-2">
          <span>Yellow cells (Toll / Misc / Days) show the route default as placeholder — leave blank to inherit, or type a number to override for just this leg.</span>
          <span>Salary allocation ({formatINR(summary.salaryAllocation)}) is applied <strong>once per plan</strong> using Total Days ({formatNum(summary.totalDays, 1)}).</span>
        </div>
      </div>
    </div>
  );
}

function OverrideRow({ label, value, masterDefault, onChange }) {
  return (
    <tr>
      <td>{label}</td>
      <td className="w-28 p-0">
        <input
          type="number"
          step="any"
          min="0"
          className="cell-input font-mono text-right"
          placeholder={String(masterDefault)}
          value={value ?? ''}
          title={value !== null && value !== undefined ? `Overridden (Master default: ${masterDefault})` : `Using Master default: ${masterDefault}`}
          onChange={(e) => onChange(e.target.value)}
        />
      </td>
    </tr>
  );
}
