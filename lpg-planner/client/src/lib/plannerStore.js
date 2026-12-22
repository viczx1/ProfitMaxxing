/**
 * Workbook rules as pure functions: each takes the stored workbook plus an edit
 * and returns a new workbook, or throws without changing anything.
 * Persistence lives in plannerApi.js.
 */
import { uid } from './uid';
import { getLaneBilledKm } from './plannerEngine';
import {
  masterSchema, lanesSchema, routesSchema, scenarioSchema, workbookSchema, parseOrThrow,
} from './plannerSchemas';

const CODES = ['A', 'B', 'C'];
const norm = (s) => String(s || '').trim().toLowerCase();
const withId = (row) => ({ ...row, id: row.id || uid() });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function assertUnique(rows, keyOf, messageOf) {
  const seen = new Set();
  for (const row of rows) {
    const key = keyOf(row);
    if (!key) continue;
    if (seen.has(key)) throw new Error(messageOf(row));
    seen.add(key);
  }
}

const assertUniquePoints = (points) =>
  assertUnique(points, (p) => norm(p.name), (p) => `Duplicate point name: "${p.name.trim()}". Each point name must be unique.`);

const assertUniqueTrucks = (trucks) =>
  assertUnique(trucks, (t) => String(t.capacity), (t) => `Duplicate truck capacity: ${t.capacity} MT. Each capacity must be unique.`);

const assertUniqueIds = (rows, label) =>
  assertUnique(rows, (r) => r.id, (r) => `Duplicate ${label} id in backup: ${r.id}`);

const cleanPoints = (points) =>
  points.map((p) => withId({ ...p, name: p.name.trim() })).filter((p) => p.name);

function cleanViaNames(names) {
  const byKey = new Map();
  for (const name of names) {
    if (norm(name) && !byKey.has(norm(name))) byKey.set(norm(name), name.trim());
  }
  return [...byKey.values()];
}

const cleanLanes = (lanes) =>
  lanes
    .map((l) => withId({ ...l, loadingPoint: l.loadingPoint.trim(), unloadingPoint: l.unloadingPoint.trim() }))
    .filter((l) => l.loadingPoint && l.unloadingPoint);

const cleanRoutes = (routes) =>
  routes
    .map((r) => withId({
      ...r,
      laneId: r.movementType === 'Loaded' ? r.laneId || null : null,
      fromPoint: r.fromPoint.trim(),
      toPoint: r.toPoint.trim(),
      via: r.via.trim() || 'Direct',
    }))
    .filter((r) => r.fromPoint && r.toPoint);

const cleanScenario = (code, sc) => ({
  ...sc,
  code,
  legs: sc.legs.map((l) => withId({ ...l, routeId: l.routeId || null })),
});

const blankScenario = (code, truckCapacity) =>
  cleanScenario(code, parseOrThrow(scenarioSchema, { name: `Plan ${code}`, truckCapacity }));

/** Repair links between sections after any edit (deleted lanes, routes or truck sizes). */
function relink(wb) {
  const lanes = wb.lanes.map((l) => ({ ...l, billedKm: getLaneBilledKm(l) }));
  const laneById = new Map(lanes.map((l) => [l.id, l]));
  const validCaps = new Set(wb.truckTypes.map((t) => String(t.capacity)));

  const routes = wb.routes.map((r) => {
    const lane = r.laneId ? laneById.get(r.laneId) : null;
    return {
      ...r,
      laneId: lane ? lane.id : null,
      fromPoint: lane ? lane.loadingPoint : r.fromPoint,
      toPoint: lane ? lane.unloadingPoint : r.toPoint,
      tolls: Object.fromEntries(Object.entries(r.tolls).filter(([cap]) => validCaps.has(cap))),
    };
  });
  const routeIds = new Set(routes.map((r) => r.id));

  const scenarios = Object.fromEntries(CODES.map((code) => {
    const sc = wb.scenarios[code];
    return [code, {
      ...sc,
      truckCapacity: validCaps.has(String(sc.truckCapacity)) ? sc.truckCapacity : wb.truckTypes[0].capacity,
      // Keep the row so the user can pick another route
      legs: sc.legs.map((l) => (routeIds.has(l.routeId) ? l : { ...l, routeId: null })),
    }];
  }));

  return { ...wb, lanes, routes, scenarios };
}

export function buildWorkbook(input) {
  const data = parseOrThrow(workbookSchema, input);
  assertUniquePoints(data.points);
  assertUniqueTrucks(data.truckTypes);
  assertUniqueIds(data.points, 'point');
  assertUniqueIds(data.truckTypes, 'truck type');
  assertUniqueIds(data.lanes, 'lane');
  assertUniqueIds(data.routes, 'route');
  assertUniqueIds(CODES.flatMap((c) => data.scenarios[c]?.legs || []), 'plan leg');

  return relink({
    settings: data.settings,
    truckTypes: data.truckTypes.map(withId),
    points: cleanPoints(data.points),
    viaNames: cleanViaNames(data.viaNames),
    lanes: cleanLanes(data.lanes),
    routes: cleanRoutes(data.routes),
    scenarios: Object.fromEntries(CODES.map((code) => [
      code,
      data.scenarios[code]
        ? cleanScenario(code, data.scenarios[code])
        : blankScenario(code, data.truckTypes[0].capacity),
    ])),
  });
}

function applyTruckTypes(wb, truckTypes) {
  if (truckTypes.length === 0) throw new Error('At least one truck type is required.');
  assertUniqueTrucks(truckTypes);
  const next = truckTypes.map(withId);

  // Old capacity -> new capacity, matched by truck id. Applied in one pass so 18 <-> 21 swaps work.
  const renames = new Map();
  for (const t of next) {
    const prev = wb.truckTypes.find((o) => o.id === t.id);
    if (prev && prev.capacity !== t.capacity) renames.set(String(prev.capacity), t.capacity);
  }

  // Tolls of deleted capacities are dropped by relink()
  const routes = wb.routes.map((r) => ({
    ...r,
    tolls: Object.fromEntries(Object.entries(r.tolls).map(([cap, toll]) => [String(renames.get(cap) ?? cap), toll])),
  }));
  const scenarios = Object.fromEntries(CODES.map((code) => {
    const sc = wb.scenarios[code];
    return [code, { ...sc, truckCapacity: renames.get(String(sc.truckCapacity)) ?? sc.truckCapacity }];
  }));

  return { ...wb, truckTypes: next, routes, scenarios };
}

function applyPoints(wb, points) {
  assertUniquePoints(points);
  const next = cleanPoints(points);

  const keptIds = new Set(points.map((p) => p.id));
  for (const gone of wb.points.filter((p) => !keptIds.has(p.id))) {
    const key = norm(gone.name);
    const laneRefs = wb.lanes.filter((l) => norm(l.loadingPoint) === key || norm(l.unloadingPoint) === key).length;
    const routeRefs = wb.routes.filter((r) => norm(r.fromPoint) === key || norm(r.toPoint) === key).length;
    if (laneRefs || routeRefs) {
      throw new Error(
        `Cannot delete "${gone.name}" — still used by ${plural(laneRefs, 'lane')} and ${plural(routeRefs, 'route')}. Update or remove those first.`
      );
    }
  }

  // One pass, so A <-> C swaps work
  const renames = new Map();
  for (const p of next) {
    const prev = wb.points.find((o) => o.id === p.id);
    if (prev && prev.name !== p.name) renames.set(norm(prev.name), p.name);
  }
  const rename = (name) => renames.get(norm(name)) ?? name;

  return {
    ...wb,
    points: next,
    lanes: wb.lanes.map((l) => ({ ...l, loadingPoint: rename(l.loadingPoint), unloadingPoint: rename(l.unloadingPoint) })),
    routes: wb.routes.map((r) => ({ ...r, fromPoint: rename(r.fromPoint), toPoint: rename(r.toPoint) })),
  };
}

export function withMaster(wb, input) {
  const { settings, truckTypes, points, viaNames } = parseOrThrow(masterSchema, input);
  let next = wb;
  if (settings) next = { ...next, settings };
  if (truckTypes) next = applyTruckTypes(next, truckTypes);
  if (points) next = applyPoints(next, points);
  if (viaNames) next = { ...next, viaNames: cleanViaNames(viaNames) };
  return relink(next);
}

export function withLanes(wb, input, autoCreateRoutes) {
  const lanes = cleanLanes(parseOrThrow(lanesSchema, input));
  const oldIds = new Set(wb.lanes.map((l) => l.id));

  // New lanes get a Direct loaded route straight away
  const added = lanes
    .filter((l) => autoCreateRoutes || !oldIds.has(l.id))
    .filter((l) => !wb.routes.some((r) => r.laneId === l.id))
    .map((l) => ({
      id: uid(),
      movementType: 'Loaded',
      laneId: l.id,
      fromPoint: l.loadingPoint,
      toPoint: l.unloadingPoint,
      via: 'Direct',
      actualKm: l.inputKm,
      tolls: {},
      miscFwd: 0,
      miscRev: 0,
      daysFwd: 1,
      daysRev: 1,
      bidirectional: true,
    }));

  return relink({ ...wb, lanes, routes: [...wb.routes, ...added] });
}

export function withRoutes(wb, input) {
  return relink({ ...wb, routes: cleanRoutes(parseOrThrow(routesSchema, input)) });
}

export function withScenario(wb, code, input) {
  const scenario = cleanScenario(code, parseOrThrow(scenarioSchema, input));
  return relink({ ...wb, scenarios: { ...wb.scenarios, [code]: scenario } });
}

export function withScenarioCopy(wb, fromCode, toCode) {
  const src = wb.scenarios[fromCode];
  return withScenario(wb, toCode, {
    ...src,
    name: `Plan ${toCode} (copy of ${fromCode})`,
    legs: src.legs.map((l) => ({ ...l, id: uid() })),
  });
}
