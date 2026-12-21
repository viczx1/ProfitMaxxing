/**
 * CommonJS mirror of client/src/lib/plannerEngine.js for server-side validation/export.
 */
function num(v, fallback = 0) {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function normStr(s) {
  return String(s || '').trim().toLowerCase();
}

function getLaneBilledKm(lane) {
  if (!lane) return 0;
  const input = Math.max(0, num(lane.inputKm, 0));
  return lane.billingMode === 'one_way_x2' ? input * 2 : input;
}

function findLaneForPair(lanes, fromPoint, toPoint) {
  const f = normStr(fromPoint);
  const t = normStr(toPoint);
  if (!f || !t) return null;
  return (lanes || []).find(
    (l) => normStr(l.loadingPoint) === f && normStr(l.unloadingPoint) === t
  ) || null;
}

function getTruckType(truckTypes, capacity) {
  const cap = num(capacity, 0);
  return (truckTypes || []).find((t) => Math.abs(num(t.capacity, -1) - cap) < 1e-6) || null;
}

function getTollForCapacity(route, capacity) {
  if (!route || !route.tolls) return 0;
  const key = String(capacity);
  if (route.tolls[key] !== undefined && route.tolls[key] !== null && route.tolls[key] !== '') {
    return Math.max(0, num(route.tolls[key], 0));
  }
  const cap = num(capacity, 0);
  for (const [k, v] of Object.entries(route.tolls)) {
    if (Math.abs(num(k, -1) - cap) < 1e-6) return Math.max(0, num(v, 0));
  }
  return 0;
}

function computeScenario(scenario, state) {
  const settings = state?.settings || {};
  const truckTypes = state?.truckTypes || [];
  const lanes = state?.lanes || [];
  const routes = state?.routes || [];

  const truck = getTruckType(truckTypes, scenario?.truckCapacity);
  const use = (ov, base) => (ov !== null && ov !== undefined && ov !== '' ? num(ov, base) : base);

  const params = {
    truckCapacity: Math.max(0, num(scenario?.truckCapacity, truck?.capacity || 18)),
    loadedMileage: Math.max(0, use(scenario?.overrideLoadedMileage, truck ? Math.max(0, num(truck.loadedMileage, 3.5)) : 3.5)),
    emptyMileage: Math.max(0, use(scenario?.overrideEmptyMileage, truck ? Math.max(0, num(truck.emptyMileage, 3.5)) : 3.5)),
    dieselPrice: Math.max(0, use(scenario?.overrideDieselPrice, Math.max(0, num(settings?.dieselPrice, 92)))),
    monthlySalary: Math.max(0, use(scenario?.overrideMonthlySalary, Math.max(0, num(settings?.monthlySalary, 30000)))),
    salaryDivisor: Math.max(0.01, use(scenario?.overrideSalaryDivisor, Math.max(0.01, num(settings?.salaryDivisor, 30)))),
    bonusRate: Math.max(0, use(scenario?.overrideBonusRate, Math.max(0, num(settings?.bonusRate, 2)))),
    haltingRevenue: Math.max(0, num(scenario?.haltingRevenue, 0)),
  };

  const calculatedLegs = [];
  let prevTo = null;
  for (const leg of (scenario?.legs || [])) {
    const route = leg.routeId ? routes.find((r) => r.id === leg.routeId) : null;
    if (!route) continue;
    const linkedLane = route.movementType === 'Loaded' && route.laneId
      ? lanes.find((l) => l.id === route.laneId)
      : null;
    const baseFrom = linkedLane ? linkedLane.loadingPoint : route.fromPoint;
    const baseTo = linkedLane ? linkedLane.unloadingPoint : route.toPoint;
    const direction = leg.direction === 'rev' ? 'rev' : 'fwd';
    if (direction === 'rev' && !route.bidirectional) {
      calculatedLegs.push({
        id: leg.id,
        seq: calculatedLegs.length + 1,
        routeId: route.id,
        direction,
        routeStatus: 'ONE-WAY',
        movementType: 'Empty',
        fromPoint: baseTo,
        toPoint: baseFrom,
        via: route.via && route.via.trim() ? route.via.trim() : 'Direct',
        actualKm: 0,
        billedKm: 0,
        revenue: 0,
        dieselLitres: 0,
        dieselCost: 0,
        toll: 0,
        misc: 0,
        days: 0,
        driverBonus: 0,
        routeExpense: 0,
        continuityStatus: 'OK',
      });
      continue;
    }
    const fromPoint = direction === 'rev' ? baseTo : baseFrom;
    const toPoint = direction === 'rev' ? baseFrom : baseTo;
    const via = route.via && route.via.trim() ? route.via.trim() : 'Direct';

    let lane = null;
    if (direction === 'fwd') {
      if (route.movementType === 'Loaded') {
        lane = linkedLane || findLaneForPair(lanes, fromPoint, toPoint);
      }
    } else {
      lane = findLaneForPair(lanes, fromPoint, toPoint);
    }

    const movementType = lane ? 'Loaded' : 'Empty';
    const actualKm = Math.max(0, num(route.actualKm, 0));
    const billedKm = lane ? getLaneBilledKm(lane) : 0;
    const revenue = lane
      ? (lane.billingMode === 'flat_rate'
        ? Math.max(0, num(lane.flatFreight, 0))
        : billedKm * Math.max(0, num(lane.ratePerMtKm, 0)) * params.truckCapacity)
      : 0;

    const hasOv = (v) => v !== null && v !== undefined && v !== '';
    const defaultToll = getTollForCapacity(route, params.truckCapacity);
    const defaultMisc = Math.max(0, num(direction === 'rev' ? route.miscRev : route.miscFwd, 0));
    const defaultDays = Math.max(0, num(direction === 'rev' ? route.daysRev : route.daysFwd, 0));

    const toll = Math.max(0, hasOv(leg.overrideToll) ? num(leg.overrideToll, defaultToll) : defaultToll);
    const misc = Math.max(0, hasOv(leg.overrideMisc) ? num(leg.overrideMisc, defaultMisc) : defaultMisc);
    const days = Math.max(0, hasOv(leg.overrideDays) ? num(leg.overrideDays, defaultDays) : defaultDays);

    const applicableMileage = movementType === 'Loaded' ? params.loadedMileage : params.emptyMileage;
    const dieselLitres = applicableMileage > 0 ? actualKm / applicableMileage : 0;
    const dieselCost = dieselLitres * params.dieselPrice;
    const driverBonus = movementType === 'Loaded' ? billedKm * params.bonusRate : 0;
    const continuityStatus = prevTo !== null && normStr(fromPoint) !== normStr(prevTo) ? 'GAP' : 'OK';
    prevTo = toPoint;

    calculatedLegs.push({
      id: leg.id,
      seq: calculatedLegs.length + 1,
      routeId: route.id,
      direction,
      movementType,
      fromPoint,
      toPoint,
      via,
      actualKm,
      billedKm,
      revenue,
      dieselLitres,
      dieselCost,
      toll,
      misc,
      days,
      driverBonus,
      routeExpense: dieselCost + toll + misc + driverBonus,
      continuityStatus,
    });
  }

  const freightRevenue = calculatedLegs.reduce((s, l) => s + l.revenue, 0);
  const totalRevenue = freightRevenue + params.haltingRevenue;
  const dieselExpense = calculatedLegs.reduce((s, l) => s + l.dieselCost, 0);
  const tollExpense = calculatedLegs.reduce((s, l) => s + l.toll, 0);
  const miscExpense = calculatedLegs.reduce((s, l) => s + l.misc, 0);
  const driverBonus = calculatedLegs.reduce((s, l) => s + l.driverBonus, 0);
  const totalDays = calculatedLegs.reduce((s, l) => s + l.days, 0);
  const salaryAllocation = params.salaryDivisor > 0 ? (params.monthlySalary / params.salaryDivisor) * totalDays : 0;
  const totalExpenses = dieselExpense + tollExpense + miscExpense + driverBonus + salaryAllocation;
  const netContribution = totalRevenue - totalExpenses;
  const loadedKm = calculatedLegs.filter((l) => l.movementType === 'Loaded').reduce((s, l) => s + l.actualKm, 0);
  const emptyKm = calculatedLegs.filter((l) => l.movementType === 'Empty').reduce((s, l) => s + l.actualKm, 0);
  const totalActualKm = loadedKm + emptyKm;
  const billedKm = calculatedLegs.reduce((s, l) => s + l.billedKm, 0);
  const dieselLitres = calculatedLegs.reduce((s, l) => s + l.dieselLitres, 0);

  return {
    code: scenario?.code || 'A',
    name: scenario?.name || `Plan ${scenario?.code || 'A'}`,
    params,
    legs: calculatedLegs,
    summary: {
      freightRevenue,
      haltingRevenue: params.haltingRevenue,
      totalRevenue,
      dieselExpense,
      tollExpense,
      miscExpense,
      driverBonus,
      salaryAllocation,
      totalExpenses,
      netContribution,
      contributionPerDay: totalDays > 0 ? netContribution / totalDays : 0,
      totalDays,
      loadedKm,
      emptyKm,
      totalActualKm,
      billedKm,
      emptyKmPct: totalActualKm > 0 ? (emptyKm / totalActualKm) * 100 : 0,
      billingEfficiencyPct: totalActualKm > 0 ? (billedKm / totalActualKm) * 100 : 0,
      dieselLitres,
      avgMileage: dieselLitres > 0 ? totalActualKm / dieselLitres : 0,
      driverEarningPerActualKm: totalActualKm > 0 ? (salaryAllocation + driverBonus) / totalActualKm : 0,
      driverEarningPerBilledKm: billedKm > 0 ? (salaryAllocation + driverBonus) / billedKm : 0,
      revenuePerActualKm: totalActualKm > 0 ? totalRevenue / totalActualKm : 0,
      contributionPerActualKm: totalActualKm > 0 ? netContribution / totalActualKm : 0,
      loadedLegsCount: calculatedLegs.filter((l) => l.movementType === 'Loaded').length,
      emptyLegsCount: calculatedLegs.filter((l) => l.movementType === 'Empty').length,
      totalLegs: calculatedLegs.length,
      gapCount: calculatedLegs.filter((l) => l.continuityStatus === 'GAP').length,
    },
  };
}

module.exports = { getLaneBilledKm, computeScenario };
