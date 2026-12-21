const crypto = require('crypto');
const { db } = require('../config/db');
const { getLaneBilledKm } = require('./plannerEngine');

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function initPlannerSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS planner_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      diesel_price REAL NOT NULL DEFAULT 92,
      monthly_salary REAL NOT NULL DEFAULT 30000,
      salary_divisor REAL NOT NULL DEFAULT 30,
      bonus_rate REAL NOT NULL DEFAULT 2,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS planner_truck_types (
      id TEXT PRIMARY KEY,
      seq INTEGER NOT NULL DEFAULT 0,
      capacity REAL NOT NULL,
      loaded_mileage REAL NOT NULL,
      empty_mileage REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS planner_points (
      id TEXT PRIMARY KEY,
      seq INTEGER NOT NULL DEFAULT 0,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'Both' CHECK (type IN ('Loading', 'Unloading', 'Both')),
      note TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS planner_via_names (
      id TEXT PRIMARY KEY,
      seq INTEGER NOT NULL DEFAULT 0,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS planner_lanes (
      id TEXT PRIMARY KEY,
      seq INTEGER NOT NULL DEFAULT 0,
      loading_point TEXT NOT NULL,
      unloading_point TEXT NOT NULL,
      billing_mode TEXT NOT NULL DEFAULT 'one_way_x2' CHECK (billing_mode IN ('one_way_x2', 'direct_km', 'flat_rate')),
      input_km REAL NOT NULL DEFAULT 0,
      rate_per_mt_km REAL NOT NULL DEFAULT 0,
      flat_freight REAL NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS planner_routes (
      id TEXT PRIMARY KEY,
      seq INTEGER NOT NULL DEFAULT 0,
      movement_type TEXT NOT NULL DEFAULT 'Loaded' CHECK (movement_type IN ('Loaded', 'Empty')),
      lane_id TEXT,
      from_point TEXT NOT NULL,
      to_point TEXT NOT NULL,
      via TEXT NOT NULL DEFAULT 'Direct',
      actual_km REAL NOT NULL DEFAULT 0,
      tolls_json TEXT NOT NULL DEFAULT '{}',
      misc_fwd REAL NOT NULL DEFAULT 0,
      misc_rev REAL NOT NULL DEFAULT 0,
      days_fwd REAL NOT NULL DEFAULT 0,
      days_rev REAL NOT NULL DEFAULT 0,
      bidirectional INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS planner_scenarios (
      code TEXT PRIMARY KEY CHECK (code IN ('A', 'B', 'C')),
      name TEXT NOT NULL,
      truck_capacity REAL NOT NULL DEFAULT 18,
      override_loaded_mileage REAL,
      override_empty_mileage REAL,
      override_diesel_price REAL,
      override_monthly_salary REAL,
      override_salary_divisor REAL,
      override_bonus_rate REAL,
      halting_revenue REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS planner_scenario_legs (
      id TEXT PRIMARY KEY,
      scenario_code TEXT NOT NULL REFERENCES planner_scenarios(code) ON DELETE CASCADE,
      seq INTEGER NOT NULL DEFAULT 0,
      route_id TEXT,
      direction TEXT NOT NULL DEFAULT 'fwd' CHECK (direction IN ('fwd', 'rev')),
      override_days REAL,
      override_toll REAL,
      override_misc REAL
    );
  `);

  const hasSettings = db.prepare('SELECT id FROM planner_settings WHERE id = 1').get();
  if (!hasSettings) {
    seedSampleData();
  }
}

function buildSampleWorkbook() {
  const uid = () => crypto.randomUUID();
  const l1 = uid();
  const l2 = uid();
  const l3 = uid();

  const r1 = uid();
  const r2 = uid();
  const r3 = uid();
  const r4 = uid();
  const r5 = uid();
  const r6 = uid();

  return {
    settings: {
      dieselPrice: 92,
      monthlySalary: 30000,
      salaryDivisor: 30,
      bonusRate: 2,
    },
    truckTypes: [
      { id: uid(), capacity: 18, loadedMileage: 3.2, emptyMileage: 4.2 },
      { id: uid(), capacity: 21, loadedMileage: 3.0, emptyMileage: 4.0 },
    ],
    points: [
      { id: uid(), name: 'Terminal A', type: 'Loading', note: 'Sample loading terminal' },
      { id: uid(), name: 'Terminal C', type: 'Loading', note: 'Sample loading terminal' },
      { id: uid(), name: 'Terminal D', type: 'Loading', note: 'Sample loading terminal' },
      { id: uid(), name: 'Plant B', type: 'Unloading', note: 'Sample bottling plant' },
      { id: uid(), name: 'Plant E', type: 'Unloading', note: 'Sample bottling plant' },
    ],
    viaNames: ['Direct', 'Via Ring Road'],
    lanes: [
      { id: l1, loadingPoint: 'Terminal A', unloadingPoint: 'Plant B', billingMode: 'one_way_x2', inputKm: 500, ratePerMtKm: 2.5, flatFreight: 0, note: 'Example — one-way ×2' },
      { id: l2, loadingPoint: 'Terminal C', unloadingPoint: 'Plant E', billingMode: 'one_way_x2', inputKm: 450, ratePerMtKm: 2.6, flatFreight: 0, note: 'Example — one-way ×2' },
      { id: l3, loadingPoint: 'Terminal D', unloadingPoint: 'Plant E', billingMode: 'one_way_x2', inputKm: 400, ratePerMtKm: 2.7, flatFreight: 0, note: 'Example — one-way ×2' },
    ],
    routes: [
      { id: r1, movementType: 'Loaded', laneId: l1, fromPoint: 'Terminal A', toPoint: 'Plant B', via: 'Direct', actualKm: 500, tolls: { '18': 5000, '21': 6000 }, miscFwd: 0, miscRev: 0, daysFwd: 2, daysRev: 1.8, bidirectional: true },
      { id: r2, movementType: 'Loaded', laneId: l1, fromPoint: 'Terminal A', toPoint: 'Plant B', via: 'Via Ring Road', actualKm: 530, tolls: { '18': 4200, '21': 5000 }, miscFwd: 0, miscRev: 0, daysFwd: 2.1, daysRev: 1.9, bidirectional: true },
      { id: r3, movementType: 'Empty', laneId: null, fromPoint: 'Plant B', toPoint: 'Terminal C', via: 'Direct', actualKm: 200, tolls: { '18': 1800, '21': 2200 }, miscFwd: 0, miscRev: 0, daysFwd: 1, daysRev: 1, bidirectional: true },
      { id: r4, movementType: 'Empty', laneId: null, fromPoint: 'Plant B', toPoint: 'Terminal D', via: 'Direct', actualKm: 700, tolls: { '18': 6200, '21': 7400 }, miscFwd: 0, miscRev: 0, daysFwd: 2.2, daysRev: 2.2, bidirectional: true },
      { id: r5, movementType: 'Loaded', laneId: l2, fromPoint: 'Terminal C', toPoint: 'Plant E', via: 'Direct', actualKm: 450, tolls: { '18': 4000, '21': 4800 }, miscFwd: 0, miscRev: 0, daysFwd: 1.5, daysRev: 1.4, bidirectional: true },
      { id: r6, movementType: 'Loaded', laneId: l3, fromPoint: 'Terminal D', toPoint: 'Plant E', via: 'Direct', actualKm: 400, tolls: { '18': 3500, '21': 4200 }, miscFwd: 0, miscRev: 0, daysFwd: 1.3, daysRev: 1.2, bidirectional: true },
    ],
    scenarios: {
      A: {
        code: 'A',
        name: 'Plan A — Direct (18 MT)',
        truckCapacity: 18,
        overrideLoadedMileage: null,
        overrideEmptyMileage: null,
        overrideDieselPrice: null,
        overrideMonthlySalary: null,
        overrideSalaryDivisor: null,
        overrideBonusRate: null,
        haltingRevenue: 0,
        legs: [
          { id: uid(), routeId: r1, direction: 'fwd', overrideDays: null, overrideToll: null, overrideMisc: null },
          { id: uid(), routeId: r3, direction: 'fwd', overrideDays: null, overrideToll: null, overrideMisc: null },
          { id: uid(), routeId: r5, direction: 'fwd', overrideDays: null, overrideToll: null, overrideMisc: null },
        ],
      },
      B: {
        code: 'B',
        name: 'Plan B — Ring Road (18 MT)',
        truckCapacity: 18,
        overrideLoadedMileage: null,
        overrideEmptyMileage: null,
        overrideDieselPrice: null,
        overrideMonthlySalary: null,
        overrideSalaryDivisor: null,
        overrideBonusRate: null,
        haltingRevenue: 0,
        legs: [
          { id: uid(), routeId: r2, direction: 'fwd', overrideDays: null, overrideToll: null, overrideMisc: null },
          { id: uid(), routeId: r3, direction: 'fwd', overrideDays: null, overrideToll: null, overrideMisc: null },
          { id: uid(), routeId: r5, direction: 'fwd', overrideDays: null, overrideToll: null, overrideMisc: null },
        ],
      },
      C: {
        code: 'C',
        name: 'Plan C — Heavy Tanker (21 MT)',
        truckCapacity: 21,
        overrideLoadedMileage: null,
        overrideEmptyMileage: null,
        overrideDieselPrice: null,
        overrideMonthlySalary: null,
        overrideSalaryDivisor: null,
        overrideBonusRate: null,
        haltingRevenue: 0,
        legs: [
          { id: uid(), routeId: r1, direction: 'fwd', overrideDays: null, overrideToll: null, overrideMisc: null },
          { id: uid(), routeId: r4, direction: 'fwd', overrideDays: null, overrideToll: null, overrideMisc: null },
          { id: uid(), routeId: r6, direction: 'fwd', overrideDays: null, overrideToll: null, overrideMisc: null },
        ],
      },
    },
  };
}

function assertUniquePoints(points) {
  const seen = new Set();
  for (const p of points) {
    const name = String(p.name || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) {
      throw httpError(400, `Duplicate point name: "${name}". Each point name must be unique.`);
    }
    seen.add(key);
  }
}

function assertUniqueTrucks(truckTypes) {
  const seen = new Set();
  for (const t of truckTypes) {
    const cap = Number(t.capacity);
    const key = String(cap);
    if (seen.has(key)) {
      throw httpError(400, `Duplicate truck capacity: ${cap} MT. Each capacity must be unique.`);
    }
    seen.add(key);
  }
}

function enforceReferentialCleanup() {
  // Clear dangling lane_id on routes
  db.prepare(`
    UPDATE planner_routes
    SET lane_id = NULL
    WHERE lane_id IS NOT NULL AND lane_id NOT IN (SELECT id FROM planner_lanes)
  `).run();

  // Keep linked loaded routes aligned with their billing lane
  db.prepare(`
    UPDATE planner_routes
    SET from_point = COALESCE((SELECT loading_point FROM planner_lanes WHERE planner_lanes.id = planner_routes.lane_id), from_point),
        to_point = COALESCE((SELECT unloading_point FROM planner_lanes WHERE planner_lanes.id = planner_routes.lane_id), to_point)
    WHERE movement_type = 'Loaded' AND lane_id IS NOT NULL
  `).run();

  // Clear dangling route_id on scenario legs (preserving the row so users can re-pick or delete)
  db.prepare(`
    UPDATE planner_scenario_legs
    SET route_id = NULL
    WHERE route_id IS NOT NULL AND route_id NOT IN (SELECT id FROM planner_routes)
  `).run();

  // Prune stale toll keys & fallback orphaned scenario capacities
  const trucks = db.prepare('SELECT capacity FROM planner_truck_types ORDER BY seq ASC, capacity ASC').all();
  const validCaps = new Set(trucks.map((t) => String(t.capacity)));
  if (validCaps.size > 0) {
    const routes = db.prepare('SELECT id, tolls_json FROM planner_routes').all();
    const updToll = db.prepare('UPDATE planner_routes SET tolls_json = ? WHERE id = ?');
    for (const r of routes) {
      let tolls = {};
      try { tolls = JSON.parse(r.tolls_json || '{}'); } catch { tolls = {}; }
      const cleaned = {};
      let changed = false;
      for (const [k, v] of Object.entries(tolls)) {
        if (validCaps.has(k)) cleaned[k] = v;
        else changed = true;
      }
      if (changed) updToll.run(JSON.stringify(cleaned), r.id);
    }

    const fallbackCap = Number(trucks[0].capacity);
    const scenarios = db.prepare('SELECT code, truck_capacity FROM planner_scenarios').all();
    const updScen = db.prepare('UPDATE planner_scenarios SET truck_capacity = ? WHERE code = ?');
    for (const s of scenarios) {
      if (!validCaps.has(String(s.truck_capacity))) {
        updScen.run(fallbackCap, s.code);
      }
    }
  }
}

function writeFullWorkbook(wb) {
  const tx = db.transaction((data) => {
    if (Array.isArray(data.points)) assertUniquePoints(data.points);
    if (Array.isArray(data.truckTypes)) assertUniqueTrucks(data.truckTypes);

    db.prepare('DELETE FROM planner_scenario_legs').run();
    db.prepare('DELETE FROM planner_scenarios').run();
    db.prepare('DELETE FROM planner_routes').run();
    db.prepare('DELETE FROM planner_lanes').run();
    db.prepare('DELETE FROM planner_via_names').run();
    db.prepare('DELETE FROM planner_points').run();
    db.prepare('DELETE FROM planner_truck_types').run();
    db.prepare('DELETE FROM planner_settings').run();

    const s = data.settings || {};
    db.prepare(
      `INSERT INTO planner_settings (id, diesel_price, monthly_salary, salary_divisor, bonus_rate)
       VALUES (1, ?, ?, ?, ?)`
    ).run(
      Math.max(0, Number(s.dieselPrice ?? 92)),
      Math.max(0, Number(s.monthlySalary ?? 30000)),
      Math.max(0.01, Number(s.salaryDivisor ?? 30)),
      Math.max(0, Number(s.bonusRate ?? 2))
    );

    const insTruck = db.prepare(
      'INSERT INTO planner_truck_types (id, seq, capacity, loaded_mileage, empty_mileage) VALUES (?, ?, ?, ?, ?)'
    );
    (data.truckTypes || []).forEach((t, i) => {
      insTruck.run(t.id || crypto.randomUUID(), i, Number(t.capacity), Number(t.loadedMileage), Number(t.emptyMileage));
    });

    const insPoint = db.prepare(
      'INSERT INTO planner_points (id, seq, name, type, note) VALUES (?, ?, ?, ?, ?)'
    );
    (data.points || []).forEach((p, i) => {
      const name = String(p.name || '').trim();
      if (!name) return;
      insPoint.run(p.id || crypto.randomUUID(), i, name, p.type || 'Both', String(p.note || ''));
    });

    const insVia = db.prepare(
      'INSERT INTO planner_via_names (id, seq, name) VALUES (?, ?, ?)'
    );
    (data.viaNames || []).forEach((v, i) => {
      const name = typeof v === 'string' ? v : v.name;
      if (name && name.trim()) insVia.run(crypto.randomUUID(), i, name.trim());
    });

    const insLane = db.prepare(
      `INSERT INTO planner_lanes (id, seq, loading_point, unloading_point, billing_mode, input_km, rate_per_mt_km, flat_freight, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    (data.lanes || []).forEach((l, i) => {
      insLane.run(
        l.id || crypto.randomUUID(),
        i,
        String(l.loadingPoint || '').trim(),
        String(l.unloadingPoint || '').trim(),
        l.billingMode || 'one_way_x2',
        Math.max(0, Number(l.inputKm ?? 0)),
        Math.max(0, Number(l.ratePerMtKm ?? 0)),
        Math.max(0, Number(l.flatFreight ?? 0)),
        String(l.note || '')
      );
    });

    const insRoute = db.prepare(
      `INSERT INTO planner_routes (id, seq, movement_type, lane_id, from_point, to_point, via, actual_km, tolls_json, misc_fwd, misc_rev, days_fwd, days_rev, bidirectional)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    (data.routes || []).forEach((r, i) => {
      insRoute.run(
        r.id || crypto.randomUUID(),
        i,
        r.movementType === 'Empty' ? 'Empty' : 'Loaded',
        r.movementType === 'Empty' ? null : (r.laneId || null),
        String(r.fromPoint || '').trim(),
        String(r.toPoint || '').trim(),
        String(r.via || 'Direct').trim() || 'Direct',
        Math.max(0, Number(r.actualKm ?? 0)),
        JSON.stringify(r.tolls || {}),
        Math.max(0, Number(r.miscFwd ?? 0)),
        Math.max(0, Number(r.miscRev ?? 0)),
        Math.max(0, Number(r.daysFwd ?? 0)),
        Math.max(0, Number(r.daysRev ?? 0)),
        r.bidirectional === false ? 0 : 1
      );
    });

    const insScen = db.prepare(
      `INSERT INTO planner_scenarios (code, name, truck_capacity, override_loaded_mileage, override_empty_mileage, override_diesel_price, override_monthly_salary, override_salary_divisor, override_bonus_rate, halting_revenue)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insLeg = db.prepare(
      `INSERT INTO planner_scenario_legs (id, scenario_code, seq, route_id, direction, override_days, override_toll, override_misc)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const code of ['A', 'B', 'C']) {
      const sc = data.scenarios?.[code] || { code, name: `Plan ${code}`, truckCapacity: 18, haltingRevenue: 0, legs: [] };
      const nullable = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
      insScen.run(
        code,
        String(sc.name || `Plan ${code}`),
        Math.max(0.01, Number(sc.truckCapacity ?? 18)),
        nullable(sc.overrideLoadedMileage),
        nullable(sc.overrideEmptyMileage),
        nullable(sc.overrideDieselPrice),
        nullable(sc.overrideMonthlySalary),
        nullable(sc.overrideSalaryDivisor),
        nullable(sc.overrideBonusRate),
        Math.max(0, Number(sc.haltingRevenue ?? 0))
      );
      (sc.legs || []).forEach((leg, i) => {
        insLeg.run(
          leg.id || crypto.randomUUID(),
          code,
          i,
          leg.routeId || null,
          leg.direction === 'rev' ? 'rev' : 'fwd',
          nullable(leg.overrideDays),
          nullable(leg.overrideToll),
          nullable(leg.overrideMisc)
        );
      });
    }

    enforceReferentialCleanup();
  });

  tx(wb);
}

function seedSampleData() {
  writeFullWorkbook(buildSampleWorkbook());
}

function loadWorkbook() {
  const sRow = db.prepare('SELECT * FROM planner_settings WHERE id = 1').get();
  const settings = sRow
    ? {
        dieselPrice: sRow.diesel_price,
        monthlySalary: sRow.monthly_salary,
        salaryDivisor: sRow.salary_divisor,
        bonusRate: sRow.bonus_rate,
      }
    : { dieselPrice: 92, monthlySalary: 30000, salaryDivisor: 30, bonusRate: 2 };

  const truckTypes = db.prepare('SELECT * FROM planner_truck_types ORDER BY seq ASC, capacity ASC').all().map((t) => ({
    id: t.id,
    capacity: t.capacity,
    loadedMileage: t.loaded_mileage,
    emptyMileage: t.empty_mileage,
  }));

  const points = db.prepare('SELECT * FROM planner_points ORDER BY seq ASC, name ASC').all().map((p) => ({
    id: p.id,
    name: p.name,
    type: p.type,
    note: p.note,
  }));

  const viaNames = db.prepare('SELECT name FROM planner_via_names ORDER BY seq ASC').all().map((v) => v.name);

  const lanes = db.prepare('SELECT * FROM planner_lanes ORDER BY seq ASC').all().map((l) => {
    const lane = {
      id: l.id,
      loadingPoint: l.loading_point,
      unloadingPoint: l.unloading_point,
      billingMode: l.billing_mode,
      inputKm: l.input_km,
      ratePerMtKm: l.rate_per_mt_km,
      flatFreight: l.flat_freight,
      note: l.note,
    };
    lane.billedKm = getLaneBilledKm(lane);
    return lane;
  });

  const laneById = new Map(lanes.map((l) => [l.id, l]));
  const routes = db.prepare('SELECT * FROM planner_routes ORDER BY seq ASC').all().map((r) => {
    let tolls = {};
    try { tolls = JSON.parse(r.tolls_json || '{}'); } catch { tolls = {}; }
    const linkedLane = r.movement_type === 'Loaded' && r.lane_id ? laneById.get(r.lane_id) : null;
    return {
      id: r.id,
      movementType: r.movement_type,
      laneId: linkedLane ? r.lane_id : null,
      fromPoint: linkedLane ? linkedLane.loadingPoint : r.from_point,
      toPoint: linkedLane ? linkedLane.unloadingPoint : r.to_point,
      via: r.via,
      actualKm: r.actual_km,
      tolls,
      miscFwd: r.misc_fwd,
      miscRev: r.misc_rev,
      daysFwd: r.days_fwd,
      daysRev: r.days_rev,
      bidirectional: Boolean(r.bidirectional),
    };
  });

  const scenarios = {};
  for (const code of ['A', 'B', 'C']) {
    const sc = db.prepare('SELECT * FROM planner_scenarios WHERE code = ?').get(code);
    const legs = db.prepare('SELECT * FROM planner_scenario_legs WHERE scenario_code = ? ORDER BY seq ASC').all(code).map((lg) => ({
      id: lg.id,
      routeId: lg.route_id,
      direction: lg.direction,
      overrideDays: lg.override_days,
      overrideToll: lg.override_toll,
      overrideMisc: lg.override_misc,
    }));
    scenarios[code] = sc
      ? {
          code: sc.code,
          name: sc.name,
          truckCapacity: sc.truck_capacity,
          overrideLoadedMileage: sc.override_loaded_mileage,
          overrideEmptyMileage: sc.override_empty_mileage,
          overrideDieselPrice: sc.override_diesel_price,
          overrideMonthlySalary: sc.override_monthly_salary,
          overrideSalaryDivisor: sc.override_salary_divisor,
          overrideBonusRate: sc.override_bonus_rate,
          haltingRevenue: sc.halting_revenue,
          legs,
        }
      : {
          code,
          name: `Plan ${code}`,
          truckCapacity: truckTypes[0]?.capacity || 18,
          overrideLoadedMileage: null,
          overrideEmptyMileage: null,
          overrideDieselPrice: null,
          overrideMonthlySalary: null,
          overrideSalaryDivisor: null,
          overrideBonusRate: null,
          haltingRevenue: 0,
          legs: [],
        };
  }

  return { settings, truckTypes, points, viaNames, lanes, routes, scenarios };
}

function saveMaster({ settings, truckTypes, points, viaNames }) {
  const tx = db.transaction(() => {
    const oldPoints = db.prepare('SELECT id, name FROM planner_points').all();
    const oldTrucks = db.prepare('SELECT id, capacity FROM planner_truck_types').all();

    if (settings) {
      db.prepare(
        `UPDATE planner_settings
         SET diesel_price = ?, monthly_salary = ?, salary_divisor = ?, bonus_rate = ?, updated_at = datetime('now')
         WHERE id = 1`
      ).run(
        Math.max(0, Number(settings.dieselPrice ?? 92)),
        Math.max(0, Number(settings.monthlySalary ?? 30000)),
        Math.max(0.01, Number(settings.salaryDivisor ?? 30)),
        Math.max(0, Number(settings.bonusRate ?? 2))
      );
    }

    if (Array.isArray(truckTypes)) {
      if (truckTypes.length === 0) {
        throw httpError(400, 'At least one truck type is required.');
      }
      assertUniqueTrucks(truckTypes);

      // Compute exact capacity renames by truck ID (supports swaps like 18 <-> 21!)
      const capRenames = [];
      for (let i = 0; i < truckTypes.length; i++) {
        const t = truckTypes[i];
        if (!t.id) continue;
        const prev = oldTrucks.find((o) => o.id === t.id);
        if (prev && Math.abs(Number(prev.capacity) - Number(t.capacity)) > 1e-6) {
          capRenames.push({
            oldCap: String(prev.capacity),
            newCap: String(Number(t.capacity)),
            oldNum: Number(prev.capacity),
            newNum: Number(t.capacity),
            sentinel: -1000000 - i,
          });
        }
      }

      db.prepare('DELETE FROM planner_truck_types').run();
      const ins = db.prepare(
        'INSERT INTO planner_truck_types (id, seq, capacity, loaded_mileage, empty_mileage) VALUES (?, ?, ?, ?, ?)'
      );
      truckTypes.forEach((t, i) => {
        ins.run(t.id || crypto.randomUUID(), i, Number(t.capacity), Number(t.loadedMileage), Number(t.emptyMileage));
      });

      // Build brand-new tolls object per route (swap-safe, AND prunes deleted capacities!)
      const newCapSet = new Set(truckTypes.map((t) => String(Number(t.capacity))));
      const renameMap = new Map(capRenames.map((r) => [r.oldCap, r.newCap]));
      const routes = db.prepare('SELECT id, tolls_json FROM planner_routes').all();
      const updRouteToll = db.prepare('UPDATE planner_routes SET tolls_json = ? WHERE id = ?');
      for (const r of routes) {
        let tolls = {};
        try { tolls = JSON.parse(r.tolls_json || '{}'); } catch { tolls = {}; }
        const nextTolls = {};
        for (const [k, v] of Object.entries(tolls)) {
          const targetKey = renameMap.has(k) ? renameMap.get(k) : k;
          if (newCapSet.has(targetKey)) {
            nextTolls[targetKey] = v;
          }
        }
        updRouteToll.run(JSON.stringify(nextTolls), r.id);
      }

      // 2-phase swap-safe scenario capacity migration
      if (capRenames.length > 0) {
        const updScen = db.prepare('UPDATE planner_scenarios SET truck_capacity = ? WHERE ABS(truck_capacity - ?) < 0.000001');
        for (const r of capRenames) updScen.run(r.sentinel, r.oldNum);
        for (const r of capRenames) updScen.run(r.newNum, r.sentinel);
      }
    }

    if (Array.isArray(points)) {
      assertUniquePoints(points);

      // Check deleted points: block deletion if still referenced by any lane or route
      const newPointIds = new Set(points.filter((p) => p.id).map((p) => p.id));
      const deletedPoints = oldPoints.filter((o) => !newPointIds.has(o.id));
      for (const dp of deletedPoints) {
        const name = dp.name.trim();
        const laneRefs = db.prepare(
          'SELECT COUNT(*) as n FROM planner_lanes WHERE lower(trim(loading_point)) = lower(trim(?)) OR lower(trim(unloading_point)) = lower(trim(?))'
        ).get(name, name).n;
        const routeRefs = db.prepare(
          'SELECT COUNT(*) as n FROM planner_routes WHERE lower(trim(from_point)) = lower(trim(?)) OR lower(trim(to_point)) = lower(trim(?))'
        ).get(name, name).n;
        if (laneRefs > 0 || routeRefs > 0) {
          throw httpError(
            409,
            `Cannot delete "${name}" — still used by ${laneRefs} lane${laneRefs === 1 ? '' : 's'} and ${routeRefs} route${routeRefs === 1 ? '' : 's'}. Update or remove those first.`
          );
        }
      }

      // Compute 2-phase swap-safe point renames (handles A <-> C and A -> B -> C!)
      const pointRenames = [];
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        if (!p.id) continue;
        const newName = String(p.name || '').trim();
        if (!newName) continue;
        const prev = oldPoints.find((o) => o.id === p.id);
        if (prev && prev.name.trim() !== newName) {
          pointRenames.push({
            oldName: prev.name.trim(),
            newName,
            token: `__ren_${crypto.randomUUID()}__`,
          });
        }
      }

      db.prepare('DELETE FROM planner_points').run();
      const ins = db.prepare(
        'INSERT INTO planner_points (id, seq, name, type, note) VALUES (?, ?, ?, ?, ?)'
      );
      points.forEach((p, i) => {
        const name = String(p.name || '').trim();
        if (!name) return;
        ins.run(p.id || crypto.randomUUID(), i, name, p.type || 'Both', String(p.note || ''));
      });

      if (pointRenames.length > 0) {
        const updLaneLoad = db.prepare('UPDATE planner_lanes SET loading_point = ? WHERE lower(trim(loading_point)) = lower(trim(?))');
        const updLaneUnload = db.prepare('UPDATE planner_lanes SET unloading_point = ? WHERE lower(trim(unloading_point)) = lower(trim(?))');
        const updRouteFrom = db.prepare('UPDATE planner_routes SET from_point = ? WHERE lower(trim(from_point)) = lower(trim(?))');
        const updRouteTo = db.prepare('UPDATE planner_routes SET to_point = ? WHERE lower(trim(to_point)) = lower(trim(?))');

        // Phase 1: oldName -> unique temp token
        for (const r of pointRenames) {
          updLaneLoad.run(r.token, r.oldName);
          updLaneUnload.run(r.token, r.oldName);
          updRouteFrom.run(r.token, r.oldName);
          updRouteTo.run(r.token, r.oldName);
        }
        // Phase 2: unique temp token -> newName
        for (const r of pointRenames) {
          updLaneLoad.run(r.newName, r.token);
          updLaneUnload.run(r.newName, r.token);
          updRouteFrom.run(r.newName, r.token);
          updRouteTo.run(r.newName, r.token);
        }
      }
    }

    if (Array.isArray(viaNames)) {
      db.prepare('DELETE FROM planner_via_names').run();
      const ins = db.prepare('INSERT INTO planner_via_names (id, seq, name) VALUES (?, ?, ?)');
      const seen = new Set();
      let idx = 0;
      for (const v of viaNames) {
        const name = String(typeof v === 'string' ? v : v?.name || '').trim();
        if (!name || seen.has(name.toLowerCase())) continue;
        seen.add(name.toLowerCase());
        ins.run(crypto.randomUUID(), idx++, name);
      }
    }

    enforceReferentialCleanup();
  });
  tx();
  return loadWorkbook();
}

function saveLanes(lanes, autoCreateRoutes = false) {
  const tx = db.transaction(() => {
    const oldLaneIds = new Set(db.prepare('SELECT id FROM planner_lanes').all().map((r) => r.id));
    db.prepare('DELETE FROM planner_lanes').run();
    const insLane = db.prepare(
      `INSERT INTO planner_lanes (id, seq, loading_point, unloading_point, billing_mode, input_km, rate_per_mt_km, flat_freight, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const savedLanes = [];
    lanes.forEach((l, i) => {
      const id = l.id || crypto.randomUUID();
      const loadingPoint = String(l.loadingPoint || '').trim();
      const unloadingPoint = String(l.unloadingPoint || '').trim();
      if (!loadingPoint || !unloadingPoint) return;
      insLane.run(
        id,
        i,
        loadingPoint,
        unloadingPoint,
        l.billingMode || 'one_way_x2',
        Math.max(0, Number(l.inputKm ?? 0)),
        Math.max(0, Number(l.ratePerMtKm ?? 0)),
        Math.max(0, Number(l.flatFreight ?? 0)),
        String(l.note || '')
      );
      savedLanes.push({ ...l, id, loadingPoint, unloadingPoint, isNew: !oldLaneIds.has(id) });
    });

    // Automatically add a Direct Loaded route when requested or for newly added lanes
    const existingRoutes = db.prepare('SELECT id, lane_id FROM planner_routes').all();
    const insRoute = db.prepare(
      `INSERT INTO planner_routes (id, seq, movement_type, lane_id, from_point, to_point, via, actual_km, tolls_json, misc_fwd, misc_rev, days_fwd, days_rev, bidirectional)
       VALUES (?, ?, 'Loaded', ?, ?, ?, 'Direct', ?, '{}', 0, 0, 1, 1, 1)`
    );
    let nextSeq = existingRoutes.length;
    for (const lane of savedLanes) {
      if (!autoCreateRoutes && !lane.isNew) continue;
      const exists = existingRoutes.some((r) => r.lane_id === lane.id);
      if (!exists) {
        insRoute.run(crypto.randomUUID(), nextSeq++, lane.id, lane.loadingPoint, lane.unloadingPoint, Math.max(0, Number(lane.inputKm || 0)));
      }
    }

    enforceReferentialCleanup();
  });
  tx();
  return loadWorkbook();
}

function saveRoutes(routes) {
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM planner_routes').run();
    const insRoute = db.prepare(
      `INSERT INTO planner_routes (id, seq, movement_type, lane_id, from_point, to_point, via, actual_km, tolls_json, misc_fwd, misc_rev, days_fwd, days_rev, bidirectional)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    routes.forEach((r, i) => {
      const fromPoint = String(r.fromPoint || '').trim();
      const toPoint = String(r.toPoint || '').trim();
      if (!fromPoint || !toPoint) return;
      insRoute.run(
        r.id || crypto.randomUUID(),
        i,
        r.movementType === 'Empty' ? 'Empty' : 'Loaded',
        r.movementType === 'Empty' ? null : (r.laneId || null),
        fromPoint,
        toPoint,
        String(r.via || 'Direct').trim() || 'Direct',
        Math.max(0, Number(r.actualKm ?? 0)),
        JSON.stringify(r.tolls || {}),
        Math.max(0, Number(r.miscFwd ?? 0)),
        Math.max(0, Number(r.miscRev ?? 0)),
        Math.max(0, Number(r.daysFwd ?? 0)),
        Math.max(0, Number(r.daysRev ?? 0)),
        r.bidirectional === false ? 0 : 1
      );
    });

    enforceReferentialCleanup();
  });
  tx();
  return loadWorkbook();
}

function saveScenario(code, sc) {
  const nullable = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO planner_scenarios (code, name, truck_capacity, override_loaded_mileage, override_empty_mileage, override_diesel_price, override_monthly_salary, override_salary_divisor, override_bonus_rate, halting_revenue, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(code) DO UPDATE SET
         name = excluded.name,
         truck_capacity = excluded.truck_capacity,
         override_loaded_mileage = excluded.override_loaded_mileage,
         override_empty_mileage = excluded.override_empty_mileage,
         override_diesel_price = excluded.override_diesel_price,
         override_monthly_salary = excluded.override_monthly_salary,
         override_salary_divisor = excluded.override_salary_divisor,
         override_bonus_rate = excluded.override_bonus_rate,
         halting_revenue = excluded.halting_revenue,
         updated_at = datetime('now')`
    ).run(
      code,
      String(sc.name || `Plan ${code}`),
      Math.max(0.01, Number(sc.truckCapacity ?? 18)),
      nullable(sc.overrideLoadedMileage),
      nullable(sc.overrideEmptyMileage),
      nullable(sc.overrideDieselPrice),
      nullable(sc.overrideMonthlySalary),
      nullable(sc.overrideSalaryDivisor),
      nullable(sc.overrideBonusRate),
      Math.max(0, Number(sc.haltingRevenue ?? 0))
    );

    db.prepare('DELETE FROM planner_scenario_legs WHERE scenario_code = ?').run(code);
    const insLeg = db.prepare(
      `INSERT INTO planner_scenario_legs (id, scenario_code, seq, route_id, direction, override_days, override_toll, override_misc)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    (sc.legs || []).forEach((leg, i) => {
      insLeg.run(
        leg.id || crypto.randomUUID(),
        code,
        i,
        leg.routeId || null,
        leg.direction === 'rev' ? 'rev' : 'fwd',
        nullable(leg.overrideDays),
        nullable(leg.overrideToll),
        nullable(leg.overrideMisc)
      );
    });

    enforceReferentialCleanup();
  });
  tx();
  return loadWorkbook();
}

function copyScenario(fromCode, toCode) {
  const wb = loadWorkbook();
  const src = wb.scenarios[fromCode];
  if (!src) throw httpError(404, 'Source scenario not found');
  const cloned = {
    ...src,
    code: toCode,
    name: `Plan ${toCode} (copy of ${fromCode})`,
    legs: src.legs.map((l) => ({ ...l, id: crypto.randomUUID() })),
  };
  return saveScenario(toCode, cloned);
}

module.exports = {
  initPlannerSchema,
  loadWorkbook,
  saveMaster,
  saveLanes,
  saveRoutes,
  saveScenario,
  copyScenario,
  seedSampleData,
  writeFullWorkbook,
};
