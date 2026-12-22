import { z } from 'zod';

const blankTo = (fallback) => (v) => (v === '' || v === null || v === undefined ? fallback : v);

const nullableNum = z.preprocess(blankTo(null), z.coerce.number().finite().nonnegative().nullable());
const nullablePosNum = z.preprocess(blankTo(null), z.coerce.number().finite().positive().nullable());
const nonNeg = z.preprocess(blankTo(0), z.coerce.number().finite().nonnegative());
const positive = (label) => z.coerce.number().finite().positive(`${label} must be > 0`);

const settings = z.object({
  dieselPrice: nonNeg,
  monthlySalary: nonNeg,
  salaryDivisor: positive('Salary divisor'),
  bonusRate: nonNeg,
});

const truckType = z.object({
  id: z.string().optional(),
  capacity: positive('Capacity'),
  loadedMileage: positive('Loaded mileage'),
  emptyMileage: positive('Empty mileage'),
});

const point = z.object({
  id: z.string().optional(),
  name: z.string(),
  type: z.enum(['Loading', 'Unloading', 'Both']).default('Both'),
  note: z.string().optional().default(''),
});

const viaName = z.union([z.string(), z.object({ name: z.string() }).transform((v) => v.name)]);

const lane = z.object({
  id: z.string().optional(),
  loadingPoint: z.string(),
  unloadingPoint: z.string(),
  billingMode: z.enum(['one_way_x2', 'direct_km', 'flat_rate']).default('one_way_x2'),
  inputKm: nonNeg,
  ratePerMtKm: nonNeg,
  flatFreight: nonNeg,
  note: z.string().optional().default(''),
});

const route = z.object({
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
});

export const scenarioSchema = z.object({
  name: z.string().min(1).max(120),
  truckCapacity: positive('Capacity'),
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

export const masterSchema = z.object({
  settings: settings.optional(),
  truckTypes: z.array(truckType).optional(),
  points: z.array(point).optional(),
  viaNames: z.array(viaName).optional(),
});

export const lanesSchema = z.array(lane);
export const routesSchema = z.array(route);

export const workbookSchema = z.object({
  settings,
  truckTypes: z.array(truckType).min(1, 'Backup must include at least one truck type'),
  points: z.array(point).default([]),
  viaNames: z.array(viaName).default([]),
  lanes: z.array(lane).default([]),
  routes: z.array(route).default([]),
  scenarios: z.object({
    A: scenarioSchema.optional(),
    B: scenarioSchema.optional(),
    C: scenarioSchema.optional(),
  }),
});

export function parseOrThrow(schema, data) {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  throw new Error(
    result.error.issues
      .map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message))
      .join('; ')
  );
}
