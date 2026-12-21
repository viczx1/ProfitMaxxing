import { usePlanner } from '../../context/PlannerContext';
import { formatINR, formatNum } from '../../lib/plannerEngine';

export default function DetailsTab() {
  const { computed } = usePlanner();
  if (!computed) return null;

  const plans = [computed.A, computed.B, computed.C];

  const splitRows = [
    { item: 'Freight revenue', vals: plans.map((p) => formatINR(p.summary.freightRevenue)), basis: 'KM-based: capacity × billed KM × rate | Flat rate: fixed freight (loaded only)' },
    { item: 'Halting revenue (manual)', vals: plans.map((p) => formatINR(p.summary.haltingRevenue)), basis: 'Manual plan-level halting ₹' },
    { item: 'Total revenue', vals: plans.map((p) => formatINR(p.summary.totalRevenue)), basis: 'Freight + halting revenue', bold: true },
    { item: 'Diesel', vals: plans.map((p) => formatINR(p.summary.dieselExpense)), basis: 'Actual KM ÷ loaded/empty mileage × diesel price' },
    { item: 'Toll', vals: plans.map((p) => formatINR(p.summary.tollExpense)), basis: 'Capacity-specific route toll (or leg override)' },
    { item: 'Miscellaneous', vals: plans.map((p) => formatINR(p.summary.miscExpense)), basis: 'Direction-specific route misc expense (or leg override)' },
    { item: 'Driver bonus', vals: plans.map((p) => formatINR(p.summary.driverBonus)), basis: 'Loaded billed KM × bonus rate (empty = ₹0)' },
    { item: 'Driver salary allocation', vals: plans.map((p) => formatINR(p.summary.salaryAllocation)), basis: 'Monthly salary ÷ divisor × sum(leg days) — once per plan' },
    { item: 'Total expenses', vals: plans.map((p) => formatINR(p.summary.totalExpenses)), basis: 'Sum of all expense categories', bold: true },
    { item: 'Net contribution', vals: plans.map((p) => formatINR(p.summary.netContribution)), basis: 'Total revenue − total expenses', result: true },
  ];

  return (
    <div className="space-y-4">
      <div className="sheet-card overflow-hidden">
        <div className="sheet-title-bar">Detailed Cost & Revenue Breakdown</div>
        <div className="overflow-x-auto">
          <table className="sheet-table">
            <thead>
              <tr>
                <th className="w-[220px]">Expense / Revenue Item</th>
                {plans.map((p) => (
                  <th key={p.code} className="num w-[140px]">Plan {p.code} ({p.params.truckCapacity} MT)</th>
                ))}
                <th>Calculation Basis</th>
              </tr>
            </thead>
            <tbody>
              {splitRows.map((r) => (
                <tr key={r.item}>
                  <td className={r.result ? 'cell-result' : r.bold ? 'cell-calc font-bold' : ''}>{r.item}</td>
                  {r.vals.map((v, i) => (
                    <td key={i} className={`num font-mono ${r.result ? 'cell-result' : r.bold ? 'cell-calc font-bold' : ''}`}>
                      {v}
                    </td>
                  ))}
                  <td className="text-[11px] text-slate-500 dark:text-slate-400">{r.basis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Line-by-line calculation audit per plan */}
      {plans.map((p) => (
        <div key={p.code} className="sheet-card overflow-hidden">
          <div className="sheet-title-bar flex flex-wrap justify-between gap-2">
            <span>Plan {p.code} — {p.name} ({p.params.truckCapacity} MT)</span>
            <span className="font-normal normal-case text-[11px]">
              Diesel ₹{p.params.dieselPrice}/L · Loaded {p.params.loadedMileage} km/L · Empty {p.params.emptyMileage} km/L · Bonus ₹{p.params.bonusRate}/km · Salary ₹{p.params.monthlySalary}/{p.params.salaryDivisor}d
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="sheet-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>From → To (Via)</th>
                  <th>Type</th>
                  <th className="num">Actual KM</th>
                  <th className="num">Billed KM</th>
                  <th>Billing</th>
                  <th className="num">Revenue ₹</th>
                  <th className="num">Mileage</th>
                  <th className="num">Diesel L</th>
                  <th className="num">Diesel ₹</th>
                  <th className="num">Toll ₹</th>
                  <th className="num">Misc ₹</th>
                  <th className="num">Bonus ₹</th>
                  <th className="num">Leg Cost ₹</th>
                  <th className="num">Days</th>
                </tr>
              </thead>
              <tbody>
                {p.legs.map((l) => (
                  <tr key={l.id}>
                    <td className="font-mono">{l.seq}</td>
                    <td>{l.fromPoint} → {l.toPoint} <span className="text-slate-400">({l.via})</span></td>
                    <td><span className={l.movementType === 'Loaded' ? 'pill-loaded' : 'pill-empty'}>{l.movementType}</span></td>
                    <td className="num font-mono">{formatNum(l.actualKm, 0)}</td>
                    <td className="num font-mono">{formatNum(l.billedKm, 0)}</td>
                    <td className="text-[11px] font-mono">
                      {l.movementType === 'Empty'
                        ? '—'
                        : l.billingMode === 'flat_rate'
                        ? `Flat ${formatINR(l.flatFreight)}`
                        : `${p.params.truckCapacity}×${l.billedKm}×₹${l.ratePerMtKm}`}
                    </td>
                    <td className="num font-mono cell-calc">{formatINR(l.revenue)}</td>
                    <td className="num font-mono">{formatNum(l.applicableMileage, 2)}</td>
                    <td className="num font-mono">{formatNum(l.dieselLitres, 2)}</td>
                    <td className="num font-mono">{formatINR(l.dieselCost)}</td>
                    <td className="num font-mono">{formatINR(l.toll)}</td>
                    <td className="num font-mono">{formatINR(l.misc)}</td>
                    <td className="num font-mono">{formatINR(l.driverBonus)}</td>
                    <td className="num font-mono cell-calc">{formatINR(l.routeExpense)}</td>
                    <td className="num font-mono">{formatNum(l.days, 1)}</td>
                  </tr>
                ))}
                {p.legs.length === 0 && (
                  <tr>
                    <td colSpan={15} className="text-center py-4 text-slate-500">No legs in Plan {p.code}</td>
                  </tr>
                )}
              </tbody>
              {p.legs.length > 0 && (
                <tfoot>
                  <tr className="font-bold">
                    <td colSpan={6} className="cell-calc text-right">
                      + Salary ({formatINR(p.params.monthlySalary)} ÷ {p.params.salaryDivisor} × {formatNum(p.summary.totalDays, 1)} d = {formatINR(p.summary.salaryAllocation)})
                    </td>
                    <td className="num font-mono cell-calc">{formatINR(p.summary.freightRevenue)}</td>
                    <td colSpan={6} className="cell-calc text-right">Net Contribution:</td>
                    <td className="num font-mono cell-result">{formatINR(p.summary.netContribution)}</td>
                    <td className="num font-mono cell-calc">{formatNum(p.summary.totalDays, 1)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
