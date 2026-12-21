/**
 * Pure calculation engine shared conceptually between server and client.
 * Matches LPG_Trip_Planner.xlsx + LPG_Transportation_Trip_Planner_Pro.xlsx + PDF Spec.
 */

function num(v, fallback = 0) {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function normStr(s) {
  return String(s || '').trim().toLowerCase();
}

export function getLaneBilledKm(lane) {
  if (!lane) return 0;
  const input = Math.max(0, num(lane.inputKm, 0));
  return lane.billingMode === 'one_way_x2' ? input * 2 : input;
}

export function getRouteDirectionLabel(route, direction = 'fwd') {
  if (!route) return '';
  const from = direction === 'rev' ? route.toPoint : route.fromPoint;
  const to = direction === 'rev' ? route.fromPoint : route.toPoint;
  const via = route.via && route.via.trim() ? route.via.trim() : 'Direct';
  return `${from} → ${to}${via !== 'Direct' ? ` (via ${via})` : ''}`;
}

export function findLaneForPair(lanes, fromPoint, toPoint) {
  const f = normStr(fromPoint);
  const t = normStr(toPoint);
  if (!f || !t) return null;
  return (lanes || []).find(
    (l) => normStr(l.loadingPoint) === f && normStr(l.unloadingPoint) === t
  ) || null;
}

export function getTruckType(truckTypes, capacity) {
  const cap = num(capacity, 0);
  return (truckTypes || []).find((t) => Math.abs(num(t.capacity, -1) - cap) < 1e-6) || null;
}

export function getEffectiveScenarioParams(scenario, settings, truckTypes) {
  const truck = getTruckType(truckTypes, scenario?.truckCapacity);
  const baseLoaded = truck ? Math.max(0, num(truck.loadedMileage, 3.5)) : 3.5;
  const baseEmpty = truck ? Math.max(0, num(truck.emptyMileage, 3.5)) : 3.5;
  const baseDiesel = Math.max(0, num(settings?.dieselPrice, 92));
  const baseSalary = Math.max(0, num(settings?.monthlySalary, 30000));
  const baseDivisor = Math.max(0.01, num(settings?.salaryDivisor, 30));
  const baseBonus = Math.max(0, num(settings?.bonusRate, 2));

  const use = (ov, base) => (ov !== null && ov !== undefined && ov !== '' ? num(ov, base) : base);

  return {
    truckCapacity: Math.max(0, num(scenario?.truckCapacity, truck?.capacity || 18)),
    loadedMileage: Math.max(0, use(scenario?.overrideLoadedMileage, baseLoaded)),
    emptyMileage: Math.max(0, use(scenario?.overrideEmptyMileage, baseEmpty)),
    dieselPrice: Math.max(0, use(scenario?.overrideDieselPrice, baseDiesel)),
    monthlySalary: Math.max(0, use(scenario?.overrideMonthlySalary, baseSalary)),
    salaryDivisor: Math.max(0.01, use(scenario?.overrideSalaryDivisor, baseDivisor)),
    bonusRate: Math.max(0, use(scenario?.overrideBonusRate, baseBonus)),
    haltingRevenue: Math.max(0, num(scenario?.haltingRevenue, 0)),
    defaults: {
      loadedMileage: baseLoaded,
      emptyMileage: baseEmpty,
      dieselPrice: baseDiesel,
      monthlySalary: baseSalary,
      salaryDivisor: baseDivisor,
      bonusRate: baseBonus,
    },
  };
}

export function getTollForCapacity(route, capacity) {
  if (!route || !route.tolls) return 0;
  const key = String(capacity);
  if (route.tolls[key] !== undefined && route.tolls[key] !== null && route.tolls[key] !== '') {
    return Math.max(0, num(route.tolls[key], 0));
  }
  // Numeric fallback matching (e.g. "18.0" vs "18")
  const cap = num(capacity, 0);
  for (const [k, v] of Object.entries(route.tolls)) {
    if (Math.abs(num(k, -1) - cap) < 1e-6) {
      return Math.max(0, num(v, 0));
    }
  }
  return 0;
}

export function computeScenario(scenario, state) {
  const settings = state?.settings || {};
  const truckTypes = state?.truckTypes || [];
  const lanes = state?.lanes || [];
  const routes = state?.routes || [];

  const params = getEffectiveScenarioParams(scenario, settings, truckTypes);
  const rawLegs = scenario?.legs || [];
  const calculatedLegs = [];

  let prevTo = null;
  for (let i = 0; i < rawLegs.length; i++) {
    const leg = rawLegs[i];
    const route = leg.routeId ? routes.find((r) => r.id === leg.routeId) : null;

    if (leg.routeId && !route) {
      calculatedLegs.push({
        id: leg.id,
        seq: i + 1,
        routeId: leg.routeId,
        direction: leg.direction || 'fwd',
        routeStatus: 'NOT FOUND',
        continuityStatus: 'OK',
        continuityNote: '',
        movementType: 'Empty',
        fromPoint: leg.fromPoint || '—',
        toPoint: leg.toPoint || '—',
        via: leg.via || 'Direct',
        billingMode: null,
        ratePerMtKm: 0,
        flatFreight: 0,
        actualKm: 0,
        billedKm: 0,
        revenue: 0,
        applicableMileage: params.emptyMileage,
        dieselLitres: 0,
        dieselCost: 0,
        toll: 0,
        misc: 0,
        days: Math.max(0, num(leg.overrideDays, 0)),
        driverBonus: 0,
        routeExpense: 0,
      });
      continue;
    }

    if (!route) {
      // Blank placeholder row
      continue;
    }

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
        continuityStatus: 'OK',
        continuityNote: 'Reverse direction disabled on Routes tab',
        movementType: 'Empty',
        fromPoint: baseTo,
        toPoint: baseFrom,
        via: route.via && route.via.trim() ? route.via.trim() : 'Direct',
        billingMode: null,
        ratePerMtKm: 0,
        flatFreight: 0,
        actualKm: 0,
        billedKm: 0,
        revenue: 0,
        applicableMileage: params.emptyMileage,
        dieselLitres: 0,
        dieselCost: 0,
        toll: 0,
        misc: 0,
        days: 0,
        driverBonus: 0,
        routeExpense: 0,
      });
      continue;
    }
    const fromPoint = direction === 'rev' ? baseTo : baseFrom;
    const toPoint = direction === 'rev' ? baseFrom : baseTo;
    const via = route.via && route.via.trim() ? route.via.trim() : 'Direct';

    // Determine linked billing lane for THIS direction
    let lane = null;
    if (direction === 'fwd') {
      if (route.movementType === 'Loaded') {
        lane = linkedLane || findLaneForPair(lanes, fromPoint, toPoint);
      }
    } else {
      // Reverse direction only earns revenue if there is a billing lane in the reverse direction
      lane = findLaneForPair(lanes, fromPoint, toPoint);
    }

    const movementType = lane ? 'Loaded' : 'Empty';
    const actualKm = Math.max(0, num(route.actualKm, 0));
    const billedKm = lane ? getLaneBilledKm(lane) : 0;
    const billingMode = lane ? lane.billingMode : null;
    const ratePerMtKm = lane ? Math.max(0, num(lane.ratePerMtKm, 0)) : 0;
    const flatFreight = lane ? Math.max(0, num(lane.flatFreight, 0)) : 0;

    let revenue = 0;
    if (lane) {
      if (lane.billingMode === 'flat_rate') {
        revenue = flatFreight;
      } else {
        revenue = billedKm * ratePerMtKm * params.truckCapacity;
      }
    }

    const defaultToll = getTollForCapacity(route, params.truckCapacity);
    const defaultMisc = Math.max(0, num(direction === 'rev' ? route.miscRev : route.miscFwd, 0));
    const defaultDays = Math.max(0, num(direction === 'rev' ? route.daysRev : route.daysFwd, 0));

    const hasOv = (v) => v !== null && v !== undefined && v !== '';
    const toll = Math.max(0, hasOv(leg.overrideToll) ? num(leg.overrideToll, defaultToll) : defaultToll);
    const misc = Math.max(0, hasOv(leg.overrideMisc) ? num(leg.overrideMisc, defaultMisc) : defaultMisc);
    const days = Math.max(0, hasOv(leg.overrideDays) ? num(leg.overrideDays, defaultDays) : defaultDays);

    const applicableMileage = movementType === 'Loaded' ? params.loadedMileage : params.emptyMileage;
    const dieselLitres = applicableMileage > 0 ? actualKm / applicableMileage : 0;
    const dieselCost = dieselLitres * params.dieselPrice;
    const driverBonus = movementType === 'Loaded' ? billedKm * params.bonusRate : 0;
    const routeExpense = dieselCost + toll + misc + driverBonus;

    let continuityStatus = 'OK';
    let continuityNote = '';
    if (prevTo !== null && normStr(fromPoint) !== normStr(prevTo)) {
      continuityStatus = 'GAP';
      continuityNote = `Expected start at ${prevTo}`;
    }
    prevTo = toPoint;

    calculatedLegs.push({
      id: leg.id,
      seq: calculatedLegs.length + 1,
      routeId: route.id,
      direction,
      laneId: lane?.id || null,
      routeStatus: 'OK',
      continuityStatus,
      continuityNote,
      movementType,
      fromPoint,
      toPoint,
      via,
      billingMode,
      ratePerMtKm,
      flatFreight,
      actualKm,
      billedKm,
      revenue,
      applicableMileage,
      dieselLitres,
      dieselCost,
      toll,
      misc,
      days,
      driverBonus,
      routeExpense,
      defaults: { toll: defaultToll, misc: defaultMisc, days: defaultDays },
      isTollOverridden: hasOv(leg.overrideToll),
      isMiscOverridden: hasOv(leg.overrideMisc),
      isDaysOverridden: hasOv(leg.overrideDays),
    });
  }

  const freightRevenue = calculatedLegs.reduce((s, l) => s + l.revenue, 0);
  const haltingRevenue = params.haltingRevenue;
  const totalRevenue = freightRevenue + haltingRevenue;

  const dieselExpense = calculatedLegs.reduce((s, l) => s + l.dieselCost, 0);
  const tollExpense = calculatedLegs.reduce((s, l) => s + l.toll, 0);
  const miscExpense = calculatedLegs.reduce((s, l) => s + l.misc, 0);
  const driverBonus = calculatedLegs.reduce((s, l) => s + l.driverBonus, 0);
  const totalDays = calculatedLegs.reduce((s, l) => s + l.days, 0);
  const salaryAllocation = params.salaryDivisor > 0 ? (params.monthlySalary / params.salaryDivisor) * totalDays : 0;

  const totalExpenses = dieselExpense + tollExpense + miscExpense + driverBonus + salaryAllocation;
  const netContribution = totalRevenue - totalExpenses;
  const contributionPerDay = totalDays > 0 ? netContribution / totalDays : 0;

  const loadedKm = calculatedLegs.filter((l) => l.movementType === 'Loaded').reduce((s, l) => s + l.actualKm, 0);
  const emptyKm = calculatedLegs.filter((l) => l.movementType === 'Empty').reduce((s, l) => s + l.actualKm, 0);
  const totalActualKm = loadedKm + emptyKm;
  const billedKm = calculatedLegs.reduce((s, l) => s + l.billedKm, 0);
  const dieselLitres = calculatedLegs.reduce((s, l) => s + l.dieselLitres, 0);

  const loadedLegsCount = calculatedLegs.filter((l) => l.movementType === 'Loaded').length;
  const emptyLegsCount = calculatedLegs.filter((l) => l.movementType === 'Empty').length;
  const gapCount = calculatedLegs.filter((l) => l.continuityStatus === 'GAP').length;
  const missingRouteCount = calculatedLegs.filter((l) => l.routeStatus === 'NOT FOUND').length;

  return {
    code: scenario?.code || 'A',
    name: scenario?.name || `Plan ${scenario?.code || 'A'}`,
    params,
    legs: calculatedLegs,
    summary: {
      freightRevenue,
      haltingRevenue,
      totalRevenue,
      dieselExpense,
      tollExpense,
      miscExpense,
      driverBonus,
      salaryAllocation,
      totalExpenses,
      netContribution,
      contributionPerDay,
      totalDays,
      loadedKm,
      emptyKm,
      totalActualKm,
      billedKm,
      emptyKmPct: totalActualKm > 0 ? (emptyKm / totalActualKm) * 100 : 0,
      billingEfficiencyPct: totalActualKm > 0 ? (billedKm / totalActualKm) * 100 : 0,
      dieselLitres,
      avgMileage: dieselLitres > 0 ? totalActualKm / dieselLitres : 0,
      driverEarningTotal: salaryAllocation + driverBonus,
      driverEarningPerActualKm: totalActualKm > 0 ? (salaryAllocation + driverBonus) / totalActualKm : 0,
      driverEarningPerBilledKm: billedKm > 0 ? (salaryAllocation + driverBonus) / billedKm : 0,
      revenuePerActualKm: totalActualKm > 0 ? totalRevenue / totalActualKm : 0,
      contributionPerActualKm: totalActualKm > 0 ? netContribution / totalActualKm : 0,
      loadedLegsCount,
      emptyLegsCount,
      totalLegs: calculatedLegs.length,
      gapCount,
      missingRouteCount,
    },
  };
}

export function buildRouteChoices(routes, lanes) {
  const choices = [];
  for (const r of routes || []) {
    const linkedLane = r.movementType === 'Loaded' && r.laneId
      ? (lanes || []).find((l) => l.id === r.laneId)
      : null;
    const baseFrom = linkedLane ? linkedLane.loadingPoint : r.fromPoint;
    const baseTo = linkedLane ? linkedLane.unloadingPoint : r.toPoint;
    const fwdLane = r.movementType === 'Loaded'
      ? (linkedLane || findLaneForPair(lanes, baseFrom, baseTo))
      : null;
    choices.push({
      key: `${r.id}|fwd`,
      routeId: r.id,
      direction: 'fwd',
      fromPoint: baseFrom,
      toPoint: baseTo,
      via: r.via || 'Direct',
      actualKm: num(r.actualKm, 0),
      movementType: fwdLane ? 'Loaded' : 'Empty',
      label: `${baseFrom} → ${baseTo}${r.via && r.via !== 'Direct' ? ` (via ${r.via})` : ''} — ${fwdLane ? 'Loaded' : 'Empty'} · ${num(r.actualKm, 0)} km`,
    });
    if (r.bidirectional) {
      const revLane = findLaneForPair(lanes, baseTo, baseFrom);
      choices.push({
        key: `${r.id}|rev`,
        routeId: r.id,
        direction: 'rev',
        fromPoint: baseTo,
        toPoint: baseFrom,
        via: r.via || 'Direct',
        actualKm: num(r.actualKm, 0),
        movementType: revLane ? 'Loaded' : 'Empty',
        label: `${baseTo} → ${baseFrom}${r.via && r.via !== 'Direct' ? ` (via ${r.via})` : ''} — ${revLane ? 'Loaded' : 'Empty'} · ${num(r.actualKm, 0)} km`,
      });
    }
  }
  return choices;
}

export function formatINR(n, decimals = 0) {
  const val = Number(n);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(val) ? val : 0);
}

export function formatNum(n, decimals = 1) {
  const val = Number(n);
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(val) ? val : 0);
}
