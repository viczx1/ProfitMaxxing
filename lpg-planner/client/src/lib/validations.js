import { z } from 'zod';

const optionalUuid = z.preprocess((v) => {
  if (v === '' || v === null || v === undefined) return null;
  return v;
}, z.string().uuid('Invalid selection').nullable().optional());

const optionalNonNegNum = z.preprocess((v) => {
  if (v === '' || v === null || v === undefined) return null;
  return v;
}, z.coerce.number().finite().nonnegative('Must be non-negative').nullable().optional());

const zeroOrNonNegNum = z.preprocess((v) => {
  if (v === '' || v === null || v === undefined) return 0;
  return v;
}, z.coerce.number().finite().nonnegative('Must be non-negative'));

export const clientSchema = z.object({
  name: z.string().trim().min(1, 'Client name is required').max(255),
  notes: z.string().optional(),
  active: z.boolean().default(true),
});

export const locationSchema = z.object({
  clientId: z.string().uuid('Client is required'),
  name: z.string().trim().min(1, 'Location name is required').max(255),
  role: z.enum(['Loading', 'Unloading', 'Both']),
  city: z.string().optional(),
  state: z.string().optional(),
  notes: z.string().optional(),
  active: z.boolean().default(true),
});

export const billingLaneSchema = z.object({
  clientId: z.string().uuid('Client is required'),
  loadingLocationId: z.string().uuid('Loading location is required'),
  unloadingLocationId: z.string().uuid('Unloading location is required'),
  billingMethod: z.enum(['KM-based', 'Flat rate']),
  billingKm: z.coerce.number().finite().nonnegative('Billing KM must be non-negative'),
  ratePerMtKm: optionalNonNegNum,
  flatFreight: optionalNonNegNum,
  active: z.boolean().default(true),
});

export const routeSchema = z.object({
  movementType: z.enum(['Loaded', 'Empty']),
  billingLaneId: optionalUuid,
  fromLocationId: z.string().uuid('From location is required'),
  toLocationId: z.string().uuid('To location is required'),
  via: z.string().optional(),
  actualKm: z.coerce.number().finite().nonnegative('Actual KM must be non-negative'),
  toll: zeroOrNonNegNum.default(0),
  misc: zeroOrNonNegNum.default(0),
  billingKm: optionalNonNegNum,
  active: z.boolean().default(true),
});

export const legSchema = z.object({
  seq: z.coerce.number().int().nonnegative(),
  routeId: optionalUuid,
  movementType: z.enum(['Loaded', 'Empty']),
  fromLocation: z.string().trim().min(1, 'From location is required').max(255),
  toLocation: z.string().trim().min(1, 'To location is required').max(255),
  via: z.string().optional(),
  days: zeroOrNonNegNum.default(0),
  actualKm: zeroOrNonNegNum,
  billingKm: zeroOrNonNegNum,
  billingMethod: z.preprocess((v) => (v === '' ? null : v), z.enum(['KM-based', 'Flat rate']).nullable().optional()),
  rate: zeroOrNonNegNum.default(0),
  flatFreight: zeroOrNonNegNum.default(0),
  toll: zeroOrNonNegNum.default(0),
  misc: zeroOrNonNegNum.default(0),
});

export const planSchema = z.object({
  name: z.string().trim().min(1, 'Plan name is required').max(255),
  truckCapacity: z.coerce.number().finite().positive('Capacity must be positive'),
  planDurationDays: z.coerce.number().finite().positive('Duration must be positive'),
  legs: z.array(legSchema).default([]),
});

export const settingsSchema = z.object({
  dieselPrice: z.coerce.number().finite().nonnegative('Diesel price must be >= 0'),
  loadedMileage: z.coerce.number().finite().positive('Loaded mileage must be > 0'),
  emptyMileage: z.coerce.number().finite().positive('Empty mileage must be > 0'),
  monthlySalary: z.coerce.number().finite().nonnegative('Monthly salary must be >= 0'),
  salaryDivisor: z.coerce.number().finite().positive('Salary divisor must be > 0'),
  defaultCapacity: z.coerce.number().finite().positive('Default capacity must be > 0'),
  bonusRate: z.coerce.number().finite().nonnegative('Bonus rate must be >= 0'),
});

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

export const registerSchema = z.object({
  username: z.string().trim().min(3, 'Username must be at least 3 characters').max(50),
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});
