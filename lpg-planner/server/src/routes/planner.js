const express = require('express');
const { z } = require('zod');
const {
  loadWorkbook,
  saveMaster,
  saveLanes,
  saveRoutes,
  saveScenario,
  copyScenario,
  seedSampleData,
  writeFullWorkbook,
} = require('../services/plannerStore');
const { broadcastPlanUpdated } = require('../services/syncService');

const router = express.Router();

const nullableNum = z.preprocess((v) => {
  if (v === '' || v === null || v === undefined) return null;
  return v;
}, z.coerce.number().finite().nonnegative().nullable().optional());

const nullablePosNum = z.preprocess((v) => {
  if (v === '' || v === null || v === undefined) return null;
  return v;
}, z.coerce.number().finite().positive().nullable().optional());

const nonNeg = z.preprocess((v) => (v === '' || v === null || v === undefined ? 0 : v), z.coerce.number().finite().nonnegative());

const masterSchema = z.object({
  settings: z.object({
    dieselPrice: nonNeg,
    monthlySalary: nonNeg,
    salaryDivisor: z.coerce.number().finite().positive('Salary divisor must be > 0'),
    bonusRate: nonNeg,
  }).optional(),
  truckTypes: z.array(z.object({
    id: z.string().optional(),
    capacity: z.coerce.number().finite().positive('Capacity must be > 0'),
    loadedMileage: z.coerce.number().finite().positive('Loaded mileage must be > 0'),
    emptyMileage: z.coerce.number().finite().positive('Empty mileage must be > 0'),
  })).optional(),
  points: z.array(z.object({
    id: z.string().optional(),
    name: z.string(),
    type: z.enum(['Loading', 'Unloading', 'Both']).default('Both'),
    note: z.string().optional().default(''),
  })).optional(),
  viaNames: z.array(z.union([z.string(), z.object({ name: z.string() })])).optional(),
});

const lanesSchema = z.object({
  lanes: z.array(z.object({
    id: z.string().optional(),
    loadingPoint: z.string(),
    unloadingPoint: z.string(),
    billingMode: z.enum(['one_way_x2', 'direct_km', 'flat_rate']).default('one_way_x2'),
    inputKm: nonNeg,
    ratePerMtKm: nonNeg,
    flatFreight: nonNeg,
    note: z.string().optional().default(''),
  })),
  autoCreateRoutes: z.boolean().optional().default(true),
});

const routesSchema = z.object({
  routes: z.array(z.object({
    id: z.string().optional(),
    movementType: z.enum(['Loaded', 'Empty']).default('Loaded'),
    laneId: z.string().nullable().optional(),
    fromPoint: z.string(),
    toPoint: z.string(),
    via: z.string().optional().default('Direct'),
    actualKm: nonNeg,
    tolls: z.record(z.union([z.number(), z.string(), z.null()])).optional().default({}),
    miscFwd: nonNeg,
    miscRev: nonNeg,
    daysFwd: nonNeg,
    daysRev: nonNeg,
    bidirectional: z.boolean().optional().default(true),
  })),
});

const scenarioSchema = z.object({
  name: z.string().min(1).max(120),
  truckCapacity: z.coerce.number().finite().positive('Capacity must be > 0'),
  overrideLoadedMileage: nullablePosNum,
  overrideEmptyMileage: nullablePosNum,
  overrideDieselPrice: nullableNum,
  overrideMonthlySalary: nullableNum,
  overrideSalaryDivisor: nullablePosNum,
  overrideBonusRate: nullableNum,
  haltingRevenue: nonNeg,
  legs: z.array(z.object({
    id: z.string().optional(),
    routeId: z.string().nullable().optional(),
    direction: z.enum(['fwd', 'rev']).default('fwd'),
    overrideDays: nullableNum,
    overrideToll: nullableNum,
    overrideMisc: nullableNum,
  })).default([]),
});

const codeSchema = z.enum(['A', 'B', 'C']);

router.get('/', (req, res, next) => {
  try {
    res.json(loadWorkbook());
  } catch (err) {
    next(err);
  }
});

router.put('/master', (req, res, next) => {
  try {
    const data = masterSchema.parse(req.body);
    const wb = saveMaster(data);
    broadcastPlanUpdated({ scope: 'master' });
    res.json(wb);
  } catch (err) {
    next(err);
  }
});

router.put('/lanes', (req, res, next) => {
  try {
    const data = lanesSchema.parse(req.body);
    const wb = saveLanes(data.lanes, data.autoCreateRoutes);
    broadcastPlanUpdated({ scope: 'lanes' });
    res.json(wb);
  } catch (err) {
    next(err);
  }
});

router.put('/routes', (req, res, next) => {
  try {
    const data = routesSchema.parse(req.body);
    const wb = saveRoutes(data.routes);
    broadcastPlanUpdated({ scope: 'routes' });
    res.json(wb);
  } catch (err) {
    next(err);
  }
});

router.put('/scenarios/:code', (req, res, next) => {
  try {
    const code = codeSchema.parse(req.params.code.toUpperCase());
    const data = scenarioSchema.parse(req.body);
    const wb = saveScenario(code, data);
    broadcastPlanUpdated({ scope: 'scenario', code });
    res.json(wb);
  } catch (err) {
    next(err);
  }
});

router.post('/scenarios/:code/copy-from/:fromCode', (req, res, next) => {
  try {
    const toCode = codeSchema.parse(req.params.code.toUpperCase());
    const fromCode = codeSchema.parse(req.params.fromCode.toUpperCase());
    const wb = copyScenario(fromCode, toCode);
    broadcastPlanUpdated({ scope: 'scenario', code: toCode });
    res.json(wb);
  } catch (err) {
    next(err);
  }
});

router.post('/reset-sample', (req, res, next) => {
  try {
    seedSampleData();
    const wb = loadWorkbook();
    broadcastPlanUpdated({ scope: 'reset' });
    res.json(wb);
  } catch (err) {
    next(err);
  }
});

router.get('/export', (req, res, next) => {
  try {
    const wb = loadWorkbook();
    res.setHeader('Content-Disposition', 'attachment; filename="lpg-trip-planner-backup.json"');
    res.json({ version: 2, exportedAt: new Date().toISOString(), ...wb });
  } catch (err) {
    next(err);
  }
});

const importWorkbookSchema = z.object({
  settings: z.object({
    dieselPrice: z.coerce.number().finite().nonnegative(),
    monthlySalary: z.coerce.number().finite().nonnegative(),
    salaryDivisor: z.coerce.number().finite().positive(),
    bonusRate: z.coerce.number().finite().nonnegative(),
  }),
  truckTypes: z.array(z.object({
    id: z.string().optional(),
    capacity: z.coerce.number().finite().positive(),
    loadedMileage: z.coerce.number().finite().positive(),
    emptyMileage: z.coerce.number().finite().positive(),
  })).min(1, 'Backup must include at least one truck type'),
  points: z.array(z.object({
    id: z.string().optional(),
    name: z.string(),
    type: z.enum(['Loading', 'Unloading', 'Both']).default('Both'),
    note: z.string().optional().default(''),
  })).default([]),
  viaNames: z.array(z.union([z.string(), z.object({ name: z.string() })])).default([]),
  lanes: z.array(z.object({
    id: z.string().optional(),
    loadingPoint: z.string(),
    unloadingPoint: z.string(),
    billingMode: z.enum(['one_way_x2', 'direct_km', 'flat_rate']).default('one_way_x2'),
    inputKm: nonNeg.default(0),
    ratePerMtKm: nonNeg.default(0),
    flatFreight: nonNeg.default(0),
    note: z.string().optional().default(''),
  })).default([]),
  routes: z.array(z.object({
    id: z.string().optional(),
    movementType: z.enum(['Loaded', 'Empty']).default('Loaded'),
    laneId: z.string().nullable().optional(),
    fromPoint: z.string(),
    toPoint: z.string(),
    via: z.string().optional().default('Direct'),
    actualKm: nonNeg.default(0),
    tolls: z.record(z.union([z.number(), z.string(), z.null()])).optional().default({}),
    miscFwd: nonNeg.default(0),
    miscRev: nonNeg.default(0),
    daysFwd: nonNeg.default(0),
    daysRev: nonNeg.default(0),
    bidirectional: z.boolean().optional().default(true),
  })).default([]),
  scenarios: z.object({
    A: scenarioSchema.optional(),
    B: scenarioSchema.optional(),
    C: scenarioSchema.optional(),
  }),
});

router.post('/import', (req, res, next) => {
  try {
    const data = importWorkbookSchema.parse(req.body);
    writeFullWorkbook(data);
    const wb = loadWorkbook();
    broadcastPlanUpdated({ scope: 'import' });
    res.json(wb);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
