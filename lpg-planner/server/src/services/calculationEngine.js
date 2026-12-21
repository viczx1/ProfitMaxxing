/**
 * LPG Transportation Trip Planner - Calculation Engine
 *
 * Business rules per specification:
 * - Manual data entry only. No inferred movement types.
 * - Actual KM drives diesel, mileage, loaded/empty distance.
 * - Billing KM drives revenue and driver bonus.
 * - One capacity selected per scenario, constant across all movements.
 * - KM-based freight = capacity × billing KM × rate per MT-KM.
 * - Flat-rate freight = fixed user-entered amount (billing KM still tracked).
 * - Empty movements: zero freight revenue, zero bonus, zero billing KM.
 * - Driver salary = monthly salary / salary divisor × total plan days.
 * - Driver bonus = loaded billing KM × bonus rate.
 * - Net contribution = total freight revenue − total expenses.
 */

function finiteOr(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeSettings(raw = {}) {
  const s = raw || {};
  const loadedMileage = finiteOr(s.loadedMileage ?? s.loaded_mileage, 3.5);
  const emptyMileage = finiteOr(s.emptyMileage ?? s.empty_mileage, 3.5);
  const salaryDivisor = finiteOr(s.salaryDivisor ?? s.salary_divisor, 30);
  return {
    dieselPrice: Math.max(0, finiteOr(s.dieselPrice ?? s.diesel_price, 100)),
    loadedMileage: loadedMileage > 0 ? loadedMileage : 3.5,
    emptyMileage: emptyMileage > 0 ? emptyMileage : 3.5,
    monthlySalary: Math.max(0, finiteOr(s.monthlySalary ?? s.monthly_salary, 30000)),
    salaryDivisor: salaryDivisor > 0 ? salaryDivisor : 30,
    defaultCapacity: Math.max(0.01, finiteOr(s.defaultCapacity ?? s.default_capacity, 18)),
    bonusRate: Math.max(0, finiteOr(s.bonusRate ?? s.bonus_rate, 3)),
  };
}

function calculateLeg(route, rawSettings, planCapacity) {
  const {
    loadedMileage,
    emptyMileage,
    dieselPrice,
    bonusRate,
  } = normalizeSettings(rawSettings);

  const capacity = Math.max(0, finiteOr(planCapacity, 0));
  const movementType = route.movementType ?? route.movement_type ?? 'Loaded'; // 'Loaded' | 'Empty'
  const actualKm = Math.max(0, finiteOr(route.actualKm ?? route.actual_km, 0));
  const rawBillingKm = Math.max(0, finiteOr(route.billingKm ?? route.billing_km, 0));
  const toll = Math.max(0, finiteOr(route.toll, 0));
  const misc = Math.max(0, finiteOr(route.misc, 0));
  const days = Math.max(0, finiteOr(route.days, 0));

  let freightRevenue = 0;
  let dieselLitres = 0;
  let driverBonus = 0;
  let billingKm = 0;
  let billingMethod = route.billingMethod ?? route.billing_method ?? null;
  let rate = Math.max(0, finiteOr(route.rate, 0));
  let flatFreight = Math.max(0, finiteOr(route.flatFreight ?? route.flat_freight, 0));

  if (movementType === 'Loaded') {
    billingKm = rawBillingKm;
    if (billingMethod === 'KM-based') {
      freightRevenue = capacity * billingKm * rate;
    } else if (billingMethod === 'Flat rate') {
      freightRevenue = flatFreight;
    } else {
      billingMethod = null;
      freightRevenue = 0;
    }
    driverBonus = billingKm * bonusRate;
    dieselLitres = loadedMileage > 0 ? actualKm / loadedMileage : 0;
  } else {
    // Empty movements: zero freight revenue, zero bonus, zero billing KM
    billingKm = 0;
    billingMethod = null;
    rate = 0;
    flatFreight = 0;
    freightRevenue = 0;
    driverBonus = 0;
    dieselLitres = emptyMileage > 0 ? actualKm / emptyMileage : 0;
  }

  const dieselCost = dieselLitres * dieselPrice;
  const routeExpense = dieselCost + toll + misc + driverBonus;

  return {
    movementType,
    actualKm,
    billingKm,
    billingMethod,
    rate,
    flatFreight,
    freightRevenue,
    dieselLitres,
    dieselCost,
    toll,
    misc,
    days,
    driverBonus,
    routeExpense,
  };
}

function calculatePlan(legs, rawSettings, planCapacity, planDurationDays) {
  const settings = normalizeSettings(rawSettings);
  const { monthlySalary, salaryDivisor } = settings;

  const calculatedLegs = (legs || []).map((leg) => calculateLeg(leg, settings, planCapacity));

  const freightRevenue = calculatedLegs.reduce((sum, l) => sum + l.freightRevenue, 0);
  const dieselExpense = calculatedLegs.reduce((sum, l) => sum + l.dieselCost, 0);
  const tollExpense = calculatedLegs.reduce((sum, l) => sum + l.toll, 0);
  const miscExpense = calculatedLegs.reduce((sum, l) => sum + l.misc, 0);
  const driverBonusTotal = calculatedLegs.reduce((sum, l) => sum + l.driverBonus, 0);

  const explicitDays = finiteOr(planDurationDays, 0);
  const legDays = calculatedLegs.reduce((sum, l) => sum + l.days, 0);
  const totalDays = explicitDays > 0 ? explicitDays : legDays;
  const salaryAllocation = salaryDivisor > 0 ? (monthlySalary / salaryDivisor) * totalDays : 0;

  const totalExpenses = dieselExpense + tollExpense + miscExpense + driverBonusTotal + salaryAllocation;
  const netContribution = freightRevenue - totalExpenses;

  const loadedKm = calculatedLegs
    .filter((l) => l.movementType === 'Loaded')
    .reduce((sum, l) => sum + l.actualKm, 0);
  const emptyKm = calculatedLegs
    .filter((l) => l.movementType === 'Empty')
    .reduce((sum, l) => sum + l.actualKm, 0);
  const totalActualKm = loadedKm + emptyKm;
  const billingKm = calculatedLegs.reduce((sum, l) => sum + l.billingKm, 0);

  const emptyKmPct = totalActualKm > 0 ? (emptyKm / totalActualKm) * 100 : 0;
  const revenuePerActualKm = totalActualKm > 0 ? freightRevenue / totalActualKm : 0;
  const contributionPerActualKm = totalActualKm > 0 ? netContribution / totalActualKm : 0;
  const loadedLegsCount = calculatedLegs.filter((l) => l.movementType === 'Loaded').length;
  const emptyLegsCount = calculatedLegs.filter((l) => l.movementType === 'Empty').length;

  return {
    legs: calculatedLegs,
    summary: {
      freightRevenue,
      dieselExpense,
      tollExpense,
      miscExpense,
      driverBonus: driverBonusTotal,
      salaryAllocation,
      totalExpenses,
      netContribution,
      loadedKm,
      emptyKm,
      totalActualKm,
      billingKm,
      emptyKmPct,
      revenuePerActualKm,
      contributionPerActualKm,
      totalDays,
      loadedLegsCount,
      emptyLegsCount,
      totalLegs: calculatedLegs.length,
    },
  };
}

function comparePlans(plans) {
  if (!plans || plans.length === 0) return [];

  return plans.map((p) => ({
    id: p.id,
    planId: p.id,
    planName: p.name,
    status: p.status || 'draft',
    capacity: p.capacity,
    totalDays: p.totalDays,
    freightRevenue: p.freightRevenue,
    dieselExpense: p.dieselExpense,
    tollExpense: p.tollExpense,
    miscExpense: p.miscExpense,
    driverBonus: p.driverBonus,
    salaryAllocation: p.salaryAllocation,
    totalExpenses: p.totalExpenses,
    netContribution: p.netContribution,
    loadedKm: p.loadedKm,
    emptyKm: p.emptyKm,
    totalActualKm: p.totalActualKm,
    billingKm: p.billingKm,
    emptyKmPct: p.emptyKmPct,
    revenuePerActualKm: p.revenuePerActualKm,
    contributionPerActualKm: p.contributionPerActualKm,
    loadedLegsCount: p.loadedLegsCount,
    emptyLegsCount: p.emptyLegsCount,
  }));
}

module.exports = {
  normalizeSettings,
  calculateLeg,
  calculatePlan,
  comparePlans,
};
