import { usePlanner } from '../../context/PlannerContext';
import { formatINR, formatNum } from '../../lib/plannerEngine';
import { AlertTriangle, TrendingUp } from 'lucide-react';

function pickBest(values, mode = 'max') {
  const valid = values
    .map((v) => ({ code: v.code, val: Number(v.val), active: v.active }))
    .filter((x) => x.active && Number.isFinite(x.val));
  if (valid.length === 0) return null;
  let best = valid[0];
  for (const x of valid) {
    if (mode === 'max' ? x.val > best.val : x.val < best.val) best = x;
  }
  return `Plan ${best.code}`;
}

export default function CompareTab() {
  const { computed, setActiveTab } = usePlanner();
  if (!computed) return null;

  const plans = [computed.A, computed.B, computed.C];
  const activeFlags = plans.map((p) => p.summary.totalActualKm > 0 || p.summary.totalLegs > 0);
  const anyActive = activeFlags.some(Boolean);

  const cellVal = (idx, formatted) => (activeFlags[idx] ? formatted : '—');
  const pair = (getter) =>
    plans.map((p, i) => ({ code: p.code, val: getter(p), active: activeFlags[i] }));

  const rows = [
    { label: 'Truck capacity (MT)', vals: plans.map((p) => `${p.params.truckCapacity} MT`), best: null, section: 'setup' },
    { label: 'Loaded / empty legs', vals: plans.map((p, i) => cellVal(i, `${p.summary.loadedLegsCount} / ${p.summary.emptyLegsCount}`)), best: null },
    { label: 'Total days', vals: plans.map((p, i) => cellVal(i, `${formatNum(p.summary.totalDays, 1)} d`)), best: pickBest(pair((p) => p.summary.totalDays), 'min'), note: 'Shorter frees the truck earlier' },

    { label: 'Freight revenue', vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.freightRevenue))), best: null },
    { label: 'Halting revenue (manual)', vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.haltingRevenue))), best: null },
    { label: 'Total revenue', vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.totalRevenue))), best: null, bold: true },
    { label: 'Diesel expense', vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.dieselExpense))), best: null },
    { label: 'Toll expense', vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.tollExpense))), best: null },
    { label: 'Misc expense', vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.miscExpense))), best: null },
    { label: 'Driver salary (time-based)', vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.salaryAllocation))), best: null },
    { label: 'Driver bonus (billed KM)', vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.driverBonus))), best: null },
    { label: 'Total expenses', vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.totalExpenses))), best: null, bold: true },

    {
      label: 'NET CONTRIBUTION (Profit)',
      vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.netContribution))),
      best: pickBest(pair((p) => p.summary.netContribution), 'max'),
      highlight: true,
      note: 'Primary decision metric',
    },
    {
      label: 'Contribution per day',
      vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.contributionPerDay))),
      best: pickBest(pair((p) => p.summary.contributionPerDay), 'max'),
      highlight: true,
      note: 'Key when plan durations differ',
    },

    { label: 'Loaded actual KM', vals: plans.map((p, i) => cellVal(i, formatNum(p.summary.loadedKm, 0))), best: null },
    { label: 'Empty running KM', vals: plans.map((p, i) => cellVal(i, formatNum(p.summary.emptyKm, 0))), best: null },
    { label: 'Total actual KM', vals: plans.map((p, i) => cellVal(i, formatNum(p.summary.totalActualKm, 0))), best: null, bold: true },
    { label: 'Billed KM (loaded)', vals: plans.map((p, i) => cellVal(i, formatNum(p.summary.billedKm, 0))), best: null },
    {
      label: 'Empty KM %',
      vals: plans.map((p, i) => cellVal(i, `${formatNum(p.summary.emptyKmPct, 1)}%`)),
      best: pickBest(pair((p) => p.summary.emptyKmPct), 'min'),
      note: 'Lower is generally better',
    },
    {
      label: 'Billing efficiency (billed / actual)',
      vals: plans.map((p, i) => cellVal(i, `${formatNum(p.summary.billingEfficiencyPct, 1)}%`)),
      best: pickBest(pair((p) => p.summary.billingEfficiencyPct), 'max'),
    },
    { label: 'Diesel consumed (litres)', vals: plans.map((p, i) => cellVal(i, `${formatNum(p.summary.dieselLitres, 1)} L`)), best: null },
    { label: 'Average mileage (km/L)', vals: plans.map((p, i) => cellVal(i, `${formatNum(p.summary.avgMileage, 2)}`)), best: null },
    { label: 'Driver earning / actual KM', vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.driverEarningPerActualKm, 2))), best: null },
    { label: 'Driver earning / billed KM', vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.driverEarningPerBilledKm, 2))), best: null },
    { label: 'Revenue / actual KM', vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.revenuePerActualKm, 2))), best: null },
    {
      label: 'Contribution / actual KM',
      vals: plans.map((p, i) => cellVal(i, formatINR(p.summary.contributionPerActualKm, 2))),
      best: pickBest(pair((p) => p.summary.contributionPerActualKm), 'max'),
    },
  ];

  const bestContribution = pickBest(pair((p) => p.summary.netContribution), 'max');
  const bestPlanObj = bestContribution ? plans.find((p) => `Plan ${p.code}` === bestContribution) : null;

  return (
    <div className="space-y-4">
      {/* Top KPI Cards — matching DASHBOARD row 4–5 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {plans.map((p, idx) => {
          const isBest = bestPlanObj && p.code === bestPlanObj.code;
          const neg = p.summary.netContribution < 0;
          return (
            <button
              key={p.code}
              type="button"
              onClick={() => setActiveTab(`plan-${p.code}`)}
              className={`sheet-card p-3.5 text-left transition hover:border-blue-500 ${
                isBest ? 'ring-2 ring-emerald-500/60' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Plan {p.code} Contribution
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  {p.params.truckCapacity} MT
                </span>
              </div>
              <div className={`text-xl font-mono font-bold ${neg ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                {activeFlags[idx] ? formatINR(p.summary.netContribution) : '—'}
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span className="truncate">{p.name}</span>
                {p.summary.gapCount > 0 && (
                  <span className="pill-warn inline-flex items-center gap-1 ml-1">
                    <AlertTriangle className="w-3 h-3" /> {p.summary.gapCount} gap
                  </span>
                )}
              </div>
              {activeFlags[idx] && (
                <div className="mt-1 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                  {formatNum(p.summary.totalDays, 1)} d · {formatINR(p.summary.contributionPerDay)}/day · {formatNum(p.summary.emptyKmPct, 1)}% empty
                </div>
              )}
            </button>
          );
        })}

        <div className="sheet-card p-3.5 cell-result flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider">Best Contribution</span>
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="text-xl font-mono font-bold">
            {bestPlanObj ? formatINR(bestPlanObj.summary.netContribution) : '—'}
          </div>
          <div className="text-[11px] opacity-90">
            {bestPlanObj ? `${bestPlanObj.name} (${formatINR(bestPlanObj.summary.contributionPerDay)}/day)` : 'Add legs to Plan A, B or C'}
          </div>
        </div>
      </div>

      {/* Main Side-by-Side Comparison Table */}
      <div className="sheet-card overflow-hidden">
        <div className="sheet-title-bar flex items-center justify-between">
          <span>Plan Comparison — Plan A vs Plan B vs Plan C</span>
          <span className="font-normal normal-case text-[11px] opacity-80">
            Click any plan header to edit its legs
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="sheet-table">
            <thead>
              <tr>
                <th className="w-[260px]">Measure</th>
                {plans.map((p) => (
                  <th key={p.code} className="num min-w-[140px]">
                    <button
                      type="button"
                      onClick={() => setActiveTab(`plan-${p.code}`)}
                      className="underline decoration-dotted underline-offset-2 hover:text-amber-300"
                    >
                      Plan {p.code} ({p.params.truckCapacity} MT)
                    </button>
                  </th>
                ))}
                <th className="w-[100px] text-center">Best</th>
                <th className="min-w-[180px]">How to interpret</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <td className={`${r.highlight ? 'cell-result' : r.bold ? 'font-bold cell-calc' : ''}`}>
                    {r.label}
                  </td>
                  {r.vals.map((v, i) => {
                    const isWinner = r.best === `Plan ${plans[i].code}`;
                    return (
                      <td
                        key={i}
                        className={`num font-mono ${
                          r.highlight
                            ? isWinner
                              ? 'cell-result'
                              : 'cell-calc font-bold'
                            : r.bold
                            ? 'font-bold cell-calc'
                            : ''
                        }`}
                      >
                        {v}
                      </td>
                    );
                  })}
                  <td className={`text-center font-semibold ${r.best ? 'cell-result' : 'text-slate-400'}`}>
                    {r.best || '—'}
                  </td>
                  <td className="text-[11px] text-slate-500 dark:text-slate-400">
                    {r.note || ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Two Bar Charts — matching Pro Dashboard */}
      {anyActive && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <GroupedBarChart
            title="Revenue vs Expenses vs Net Contribution (₹)"
            plans={plans}
            series={[
              { label: 'Total Revenue', color: '#2563eb', get: (p) => p.summary.totalRevenue },
              { label: 'Total Expenses', color: '#d97706', get: (p) => p.summary.totalExpenses },
              { label: 'Net Contribution', color: '#16a34a', get: (p) => Math.max(0, p.summary.netContribution) },
            ]}
            format={(v) => formatINR(v)}
          />
          <GroupedBarChart
            title="Loaded KM vs Empty KM"
            plans={plans}
            series={[
              { label: 'Loaded KM', color: '#16a34a', get: (p) => p.summary.loadedKm },
              { label: 'Empty KM', color: '#dc2626', get: (p) => p.summary.emptyKm },
            ]}
            format={(v) => `${formatNum(v, 0)} km`}
          />
        </div>
      )}

      {/* Planning Discipline Callout */}
      <div className="sheet-card p-3.5 text-xs text-slate-600 dark:text-slate-300 border-l-4 border-l-blue-600">
        <strong>Planning discipline:</strong> Do not pick the highest-revenue plan automatically. Compare{' '}
        <strong>net contribution</strong>, <strong>contribution per day</strong>, <strong>empty KM %</strong>, and verify every leg chain has zero route gaps.
      </div>
    </div>
  );
}

function GroupedBarChart({ title, plans, series, format }) {
  const maxVal = Math.max(
    1,
    ...plans.flatMap((p) => series.map((s) => Math.max(0, s.get(p))))
  );

  return (
    <div className="sheet-card overflow-hidden">
      <div className="sheet-title-bar flex flex-wrap items-center justify-between gap-2">
        <span>{title}</span>
        <div className="flex items-center gap-3 font-normal normal-case text-[11px]">
          {series.map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>
      <div className="p-4 space-y-4">
        {plans.map((p) => (
          <div key={p.code} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>Plan {p.code} — {p.name}</span>
              <span className="font-mono text-[11px] text-slate-500">{p.params.truckCapacity} MT</span>
            </div>
            <div className="space-y-1">
              {series.map((s) => {
                const raw = s.get(p);
                const pct = Math.max(0, Math.min(100, (raw / maxVal) * 100));
                return (
                  <div key={s.label} className="flex items-center gap-2 text-[11px]">
                    <span className="w-24 text-slate-500 dark:text-slate-400 truncate">{s.label}</span>
                    <div className="flex-1 h-4 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                      <div
                        className="h-full rounded-sm transition-all duration-300"
                        style={{ width: `${pct}%`, backgroundColor: s.color }}
                      />
                    </div>
                    <span className="w-24 text-right font-mono">{format(raw)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
