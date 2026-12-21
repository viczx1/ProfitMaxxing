const express = require('express');
const { query } = require('../config/db');
const { calculatePlan, normalizeSettings } = require('../services/calculationEngine');
const { z } = require('zod');

const router = express.Router();

const zeroOrNum = z.preprocess((v) => {
  if (v === '' || v === null || v === undefined) return 0;
  return v;
}, z.coerce.number().finite().nonnegative());

const recalcSchema = z.object({
  legs: z.array(z.object({
    movementType: z.enum(['Loaded', 'Empty']),
    actualKm: zeroOrNum,
    billingKm: zeroOrNum,
    billingMethod: z.preprocess((v) => (v === '' ? null : v), z.enum(['KM-based', 'Flat rate']).nullable().optional()),
    rate: zeroOrNum.optional(),
    flatFreight: zeroOrNum.optional(),
    days: zeroOrNum.optional(),
    toll: zeroOrNum.optional(),
    misc: zeroOrNum.optional(),
  })),
  truckCapacity: z.coerce.number().finite().positive(),
  planDurationDays: z.coerce.number().finite().positive(),
  settings: z.object({
    dieselPrice: z.coerce.number().finite().nonnegative().optional(),
    loadedMileage: z.coerce.number().finite().positive().optional(),
    emptyMileage: z.coerce.number().finite().positive().optional(),
    monthlySalary: z.coerce.number().finite().nonnegative().optional(),
    salaryDivisor: z.coerce.number().finite().positive().optional(),
    bonusRate: z.coerce.number().finite().nonnegative().optional(),
  }).optional(),
});

router.post('/recalculate', async (req, res, next) => {
  try {
    const data = recalcSchema.parse(req.body);
    const settingsResult = await query('SELECT * FROM settings ORDER BY id LIMIT 1');
    const dbSettings = normalizeSettings(settingsResult.rows[0] || {});
    const settings = {
      dieselPrice: data.settings?.dieselPrice ?? dbSettings.dieselPrice,
      loadedMileage: data.settings?.loadedMileage ?? dbSettings.loadedMileage,
      emptyMileage: data.settings?.emptyMileage ?? dbSettings.emptyMileage,
      monthlySalary: data.settings?.monthlySalary ?? dbSettings.monthlySalary,
      salaryDivisor: data.settings?.salaryDivisor ?? dbSettings.salaryDivisor,
      bonusRate: data.settings?.bonusRate ?? dbSettings.bonusRate,
    };
    const calculated = calculatePlan(
      data.legs,
      settings,
      data.truckCapacity,
      data.planDurationDays
    );
    res.json(calculated);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
