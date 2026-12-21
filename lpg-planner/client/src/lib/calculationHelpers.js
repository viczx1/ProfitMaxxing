/**
 * Client-side calculation helpers that mirror the server engine.
 * Used for instant live previews before server confirmation.
 */

function finiteOr(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeSettings(raw = {}) {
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

export function calculateLeg(leg, rawSettings, planCapacity) {
  const {
    loadedMileage,
    emptyMileage,
    dieselPrice,
    bonusRate,
  } = normalizeSettings(rawSettings);

  const capacity = Math.max(0, finiteOr(planCapacity, 0));
  const movementType = leg.movementType || 'Loaded';
  const actualKm = Math.max(0, finiteOr(leg.actualKm, 0));
  const rawBillingKm = Math.max(0, finiteOr(leg.billingKm, 0));
  const toll = Math.max(0, finiteOr(leg.toll, 0));
  const misc = Math.max(0, finiteOr(leg.misc, 0));
  const days = Math.max(0, finiteOr(leg.days, 0));

  let freightRevenue = 0;
  let dieselLitres = 0;
  let driverBonus = 0;
  let billingKm = 0;
  let billingMethod = leg.billingMethod || null;
  let rate = Math.max(0, finiteOr(leg.rate, 0));
  let flatFreight = Math.max(0, finiteOr(leg.flatFreight, 0));

  if (movementType === 'Loaded') {
    billingKm = rawBillingKm;
    if (billingMethod === 'KM-based') {
      freightRevenue = capacity * billingKm * rate;
    } else if (billingMethod === 'Flat rate') {
      freightRevenue = flatFreight;
    } else {
      freightRevenue = 0;
    }
    driverBonus = billingKm * bonusRate;
    dieselLitres = loadedMileage > 0 ? actualKm / loadedMileage : 0;
  } else {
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

export function calculatePlan(legs, rawSettings, planCapacity, planDurationDays) {
  const settings = normalizeSettings(rawSettings);
  const { monthlySalary, salaryDivisor } = settings;

  const calculatedLegs = (legs || []).map((l) => calculateLeg(l, settings, planCapacity));

  const freightRevenue = calculatedLegs.reduce((s, l) => s + l.freightRevenue, 0);
  const dieselExpense = calculatedLegs.reduce((s, l) => s + l.dieselCost, 0);
  const tollExpense = calculatedLegs.reduce((s, l) => s + l.toll, 0);
  const miscExpense = calculatedLegs.reduce((s, l) => s + l.misc, 0);
  const driverBonusTotal = calculatedLegs.reduce((s, l) => s + l.driverBonus, 0);

  const explicitDays = finiteOr(planDurationDays, 0);
  const legDays = calculatedLegs.reduce((s, l) => s + l.days, 0);
  const totalDays = explicitDays > 0 ? explicitDays : legDays;
  const salaryAllocation = salaryDivisor > 0 ? (monthlySalary / salaryDivisor) * totalDays : 0;

  const totalExpenses = dieselExpense + tollExpense + miscExpense + driverBonusTotal + salaryAllocation;
  const netContribution = freightRevenue - totalExpenses;

  const loadedKm = calculatedLegs.filter((l) => l.movementType === 'Loaded').reduce((s, l) => s + l.actualKm, 0);
  const emptyKm = calculatedLegs.filter((l) => l.movementType === 'Empty').reduce((s, l) => s + l.actualKm, 0);
  const totalActualKm = loadedKm + emptyKm;
  const billingKm = calculatedLegs.reduce((s, l) => s + l.billingKm, 0);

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
      emptyKmPct: totalActualKm > 0 ? (emptyKm / totalActualKm) * 100 : 0,
      revenuePerActualKm: totalActualKm > 0 ? freightRevenue / totalActualKm : 0,
      contributionPerActualKm: totalActualKm > 0 ? netContribution / totalActualKm : 0,
      totalDays,
      loadedLegsCount: calculatedLegs.filter((l) => l.movementType === 'Loaded').length,
      emptyLegsCount: calculatedLegs.filter((l) => l.movementType === 'Empty').length,
      totalLegs: calculatedLegs.length,
    },
  };
}

export function formatINR(n) {
  const num = Number(n);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

export function formatKM(n) {
  const num = Number(n);
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

export function formatNumber(n, decimals = 2) {
  const num = Number(n);
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(num) ? num : 0);
}
