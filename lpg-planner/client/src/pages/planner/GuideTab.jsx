export default function GuideTab() {
  const steps = [
    ['01', 'Master', 'Set diesel price, driver monthly salary, salary days, bonus rate, truck capacities (with loaded & empty km/L), points, and via suggestions.'],
    ['02', 'Lanes', 'Add each paid loading → unloading lane once (points come from Master dropdowns). Pick billing mode per lane: One-way × 2, Direct KM, or Flat rate. A linked Loaded route is added automatically.'],
    ['03', 'Routes', 'Maintain actual physical KM, per-capacity toll, misc expense, and days (incl. halt). Tick 2-way so reverse direction works automatically (as Empty unless a reverse lane exists).'],
    ['04', 'Plan A / B / C', 'Select a truck capacity, click + Add Leg, pick routes in sequence, and optionally override days/toll/misc or driver/diesel settings for that scenario only. Watch for red GAP badges.'],
    ['05', 'Compare & Details', 'Compare Plan A, B, and C side-by-side on Net Contribution, Contribution/day, Empty KM %, and Billing Efficiency — then inspect every formula line-by-line on Details.'],
  ];

  const rules = [
    ['Freight revenue', 'One-way × 2: (Input KM × 2) × Rate × Capacity. Direct KM: Billed KM × Rate × Capacity. Flat rate: Fixed ₹ amount. Empty legs: ₹0.'],
    ['Diesel expense', 'Actual route KM ÷ applicable mileage (loaded or empty for that truck capacity) × diesel price. Billing KM is never used for diesel.'],
    ['Driver bonus', 'Loaded billed KM × bonus rate. Empty repositioning legs generate ₹0 bonus.'],
    ['Driver salary', 'Monthly salary ÷ salary days × SUM(leg days). Applied once per scenario, never per leg.'],
    ['Net contribution', 'Total revenue (Freight + Halting) − (Diesel + Toll + Misc + Driver Salary + Driver Bonus).'],
    ['Continuity check', 'Flags a red GAP warning whenever Leg N starts at a different point than Leg N−1 ended.'],
  ];

  return (
    <div className="space-y-4">
      <div className="sheet-card overflow-hidden">
        <div className="sheet-title-bar">Welcome to Your LPG Trip Planner</div>
        <div className="p-4 text-sm text-slate-600 dark:text-slate-300 space-y-2">
          <p>
            A focused, planning-only workbook for building and comparing <strong>three hypothetical trip sequences</strong> (Plan A, Plan B, Plan C) — no login, no ERP clutter, no invoice history.
          </p>
          <div className="flex flex-wrap gap-3 pt-2 text-xs">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-sm inline-block border border-amber-400" style={{ backgroundColor: 'var(--input-bg)' }} />
              <strong>Yellow cell</strong> = edit or select
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-sm inline-block border border-blue-200" style={{ backgroundColor: 'var(--calc-bg)' }} />
              <strong>Blue tint</strong> = auto-calculated / linked
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-sm inline-block border border-emerald-300" style={{ backgroundColor: 'var(--result-bg)' }} />
              <strong>Green cell</strong> = key result
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-sm inline-block border border-red-300" style={{ backgroundColor: 'var(--warn-bg)' }} />
              <strong>Red badge</strong> = route gap or negative result
            </span>
          </div>
        </div>
      </div>

      <div className="sheet-card overflow-hidden">
        <div className="sheet-title-bar">How to Use (5 Steps)</div>
        <table className="sheet-table">
          <thead>
            <tr>
              <th className="w-14 text-center">Step</th>
              <th className="w-36">Tab</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {steps.map(([num, tab, desc]) => (
              <tr key={num}>
                <td className="text-center font-mono font-bold cell-calc">{num}</td>
                <td className="font-semibold">{tab}</td>
                <td>{desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="sheet-card overflow-hidden">
        <div className="sheet-title-bar">Core Calculation Rules</div>
        <table className="sheet-table">
          <thead>
            <tr>
              <th className="w-44">Concept</th>
              <th>Formula / Rule</th>
            </tr>
          </thead>
          <tbody>
            {rules.map(([k, v]) => (
              <tr key={k}>
                <td className="font-semibold">{k}</td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
