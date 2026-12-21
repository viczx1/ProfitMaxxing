const express = require('express');
const crypto = require('crypto');
const { query, db } = require('../config/db');
const { calculateLeg, calculatePlan, comparePlans } = require('../services/calculationEngine');
const { broadcastPlanUpdated, broadcastLegUpdated } = require('../services/syncService');
const { logAudit } = require('../services/auditService');
const { z } = require('zod');

const router = express.Router();

const optionalUuid = z.preprocess((v) => {
  if (v === '' || v === null || v === undefined) return null;
  return v;
}, z.string().uuid('Invalid route ID').nullable().optional());

const optionalBillingMethod = z.preprocess((v) => {
  if (v === '' || v === null || v === undefined) return null;
  return v;
}, z.enum(['KM-based', 'Flat rate']).nullable().optional());

const zeroOrNum = z.preprocess((v) => {
  if (v === '' || v === null || v === undefined) return 0;
  return v;
}, z.coerce.number().finite().nonnegative());

const planLegSchema = z.object({
  seq: z.coerce.number().int().nonnegative(),
  routeId: optionalUuid,
  movementType: z.enum(['Loaded', 'Empty']),
  fromLocation: z.string().trim().min(1, 'From location is required').max(255),
  toLocation: z.string().trim().min(1, 'To location is required').max(255),
  via: z.string().nullable().optional(),
  days: zeroOrNum.optional(),
  actualKm: zeroOrNum,
  billingKm: zeroOrNum,
  billingMethod: optionalBillingMethod,
  rate: zeroOrNum.optional(),
  flatFreight: zeroOrNum.optional(),
  toll: zeroOrNum.optional(),
  misc: zeroOrNum.optional(),
});

const planSchema = z.object({
  name: z.string().trim().min(1, 'Plan name is required').max(255),
  truckCapacity: z.coerce.number().finite().positive('Truck capacity must be positive'),
  planDurationDays: z.coerce.number().finite().positive('Plan duration must be positive'),
  status: z.enum(['draft', 'active', 'archived']).optional(),
  legs: z.array(planLegSchema).default([]),
});

const planPatchSchema = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  truckCapacity: z.coerce.number().finite().positive().optional(),
  planDurationDays: z.coerce.number().finite().positive().optional(),
  truck_capacity: z.coerce.number().finite().positive().optional(),
  plan_duration_days: z.coerce.number().finite().positive().optional(),
  status: z.enum(['draft', 'active', 'archived']).optional(),
});

function getSettingsRow() {
  return db.prepare('SELECT * FROM settings ORDER BY id ASC LIMIT 1').get() || {};
}

// Comparison of all plans
router.get('/compare/all', async (req, res, next) => {
  try {
    const plansResult = await query(
      'SELECT id, name, truck_capacity, plan_duration_days, status FROM plans ORDER BY created_at DESC'
    );
    const settings = getSettingsRow();
    const plansWithSummary = [];
    for (const p of plansResult.rows) {
      const legsResult = await query(
        'SELECT * FROM plan_legs WHERE plan_id = $1 ORDER BY seq ASC',
        [p.id]
      );
      const calculated = calculatePlan(legsResult.rows, settings, p.truck_capacity, p.plan_duration_days);
      plansWithSummary.push({
        id: p.id,
        name: p.name,
        status: p.status,
        capacity: p.truck_capacity,
        ...calculated.summary,
      });
    }
    const comparison = comparePlans(plansWithSummary);
    res.json({ plans: comparison });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const plansResult = await query(`
      SELECT p.id, p.name, p.truck_capacity, p.plan_duration_days, p.status,
             p.created_by, p.created_at, p.updated_at
      FROM plans p
      ORDER BY p.created_at DESC
    `);
    const settings = getSettingsRow();
    const enriched = plansResult.rows.map((p) => {
      const legRows = db.prepare('SELECT * FROM plan_legs WHERE plan_id = ? ORDER BY seq ASC').all(p.id);
      const calc = calculatePlan(legRows, settings, p.truck_capacity, p.plan_duration_days);
      return {
        ...p,
        capacity: p.truck_capacity,
        legCount: legRows.length,
        freightRevenue: calc.summary.freightRevenue,
        totalExpenses: calc.summary.totalExpenses,
        netContribution: calc.summary.netContribution,
        contributionPerActualKm: calc.summary.contributionPerActualKm,
        totalActualKm: calc.summary.totalActualKm,
        emptyKmPct: calc.summary.emptyKmPct,
      };
    });
    res.json(enriched);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const planResult = await query('SELECT * FROM plans WHERE id = $1', [req.params.id]);
    if (planResult.rows.length === 0) {
      return res.status(404).json({ error: 'Plan not found' });
    }
    const legsResult = await query(
      'SELECT * FROM plan_legs WHERE plan_id = $1 ORDER BY seq ASC',
      [req.params.id]
    );
    const settings = getSettingsRow();
    const plan = planResult.rows[0];
    const calculated = calculatePlan(
      legsResult.rows,
      settings,
      plan.truck_capacity,
      plan.plan_duration_days
    );
    const legs = legsResult.rows.map((r, i) => ({
      id: r.id,
      seq: r.seq,
      routeId: r.route_id,
      movementType: r.movement_type,
      fromLocation: r.from_location,
      toLocation: r.to_location,
      via: r.via || '',
      days: r.days,
      actualKm: r.actual_km,
      billingKm: calculated.legs[i].billingKm,
      billingMethod: calculated.legs[i].billingMethod,
      rate: calculated.legs[i].rate,
      flatFreight: calculated.legs[i].flatFreight,
      freightRevenue: calculated.legs[i].freightRevenue,
      dieselLitres: calculated.legs[i].dieselLitres,
      dieselCost: calculated.legs[i].dieselCost,
      toll: r.toll,
      misc: r.misc,
      driverBonus: calculated.legs[i].driverBonus,
      routeExpense: calculated.legs[i].routeExpense,
    }));
    res.json({
      plan: { ...plan, legs },
      settings,
      summary: calculated.summary,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = planSchema.parse(req.body);

    const tx = db.transaction((planData, userId) => {
      const planId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO plans (id, name, truck_capacity, plan_duration_days, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        planId,
        planData.name,
        planData.truckCapacity,
        planData.planDurationDays,
        planData.status || 'draft',
        userId || null
      );

      const settings = getSettingsRow();
      const insertedLegs = [];

      for (const leg of planData.legs) {
        const c = calculateLeg(leg, settings, planData.truckCapacity);
        const legId = crypto.randomUUID();
        const row = db.prepare(
          `INSERT INTO plan_legs (id, plan_id, seq, route_id, movement_type, from_location, to_location, via, days, actual_km, billing_km, billing_method, rate, flat_freight, freight_revenue, diesel_litres, diesel_cost, toll, misc, driver_bonus, route_expense)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
           RETURNING *`
        ).get(
          legId,
          planId,
          leg.seq,
          leg.routeId ?? null,
          c.movementType,
          leg.fromLocation,
          leg.toLocation,
          leg.via || null,
          c.days,
          c.actualKm,
          c.billingKm,
          c.billingMethod,
          c.rate,
          c.flatFreight,
          c.freightRevenue,
          c.dieselLitres,
          c.dieselCost,
          c.toll,
          c.misc,
          c.driverBonus,
          c.routeExpense
        );
        insertedLegs.push(row);
      }

      const planRow = db.prepare('SELECT * FROM plans WHERE id = ?').get(planId);
      const calc = calculatePlan(insertedLegs, settings, planData.truckCapacity, planData.planDurationDays);
      return { planRow, insertedLegs, summary: calc.summary };
    });

    const result = tx(data, req.user?.userId || null);
    logAudit({
      userId: req.user?.userId,
      action: 'INSERT',
      tableName: 'plans',
      recordId: result.planRow.id,
      newValues: { name: result.planRow.name, truckCapacity: result.planRow.truck_capacity, legCount: result.insertedLegs.length },
    });
    broadcastPlanUpdated({ planId: result.planRow.id, action: 'created' });
    res.status(201).json({ plan: result.planRow, legs: result.insertedLegs, summary: result.summary });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const parsed = planPatchSchema.parse(req.body);
    const oldRes = await query('SELECT * FROM plans WHERE id = $1', [req.params.id]);
    if (oldRes.rows.length === 0) {
      return res.status(404).json({ error: 'Plan not found' });
    }
    const truckCapacity = parsed.truckCapacity ?? parsed.truck_capacity;
    const planDurationDays = parsed.planDurationDays ?? parsed.plan_duration_days;

    const updates = [];
    const values = [];
    let idx = 1;
    if (parsed.name !== undefined) { updates.push(`name = $${idx++}`); values.push(parsed.name); }
    if (truckCapacity !== undefined) { updates.push(`truck_capacity = $${idx++}`); values.push(truckCapacity); }
    if (planDurationDays !== undefined) { updates.push(`plan_duration_days = $${idx++}`); values.push(planDurationDays); }
    if (parsed.status !== undefined) { updates.push(`status = $${idx++}`); values.push(parsed.status); }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }
    updates.push("updated_at = datetime('now')");
    values.push(req.params.id);
    const result = await query(
      `UPDATE plans SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    const updated = result.rows[0];
    logAudit({
      userId: req.user?.userId,
      action: 'UPDATE',
      tableName: 'plans',
      recordId: req.params.id,
      oldValues: oldRes.rows[0],
      newValues: updated,
    });
    broadcastPlanUpdated({ planId: req.params.id, action: 'updated' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const oldRes = await query('SELECT * FROM plans WHERE id = $1', [req.params.id]);
    if (oldRes.rows.length === 0) {
      return res.status(404).json({ error: 'Plan not found' });
    }
    await query('DELETE FROM plans WHERE id = $1', [req.params.id]);
    logAudit({
      userId: req.user?.userId,
      action: 'DELETE',
      tableName: 'plans',
      recordId: req.params.id,
      oldValues: oldRes.rows[0],
    });
    broadcastPlanUpdated({ planId: req.params.id, action: 'deleted' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Add / replace legs for a plan
router.post('/:id/legs', async (req, res, next) => {
  try {
    const { legs } = z.object({ legs: z.array(planLegSchema) }).parse(req.body);
    const planExists = db.prepare('SELECT id, truck_capacity, plan_duration_days FROM plans WHERE id = ?').get(req.params.id);
    if (!planExists) {
      return res.status(404).json({ error: 'Plan not found' });
    }

    const tx = db.transaction((planId, legsData) => {
      db.prepare('DELETE FROM plan_legs WHERE plan_id = ?').run(planId);
      const settings = getSettingsRow();
      const { truck_capacity, plan_duration_days } = planExists;
      const createdLegs = [];

      for (const leg of legsData) {
        const c = calculateLeg(leg, settings, truck_capacity);
        const legId = crypto.randomUUID();
        const row = db.prepare(
          `INSERT INTO plan_legs (id, plan_id, seq, route_id, movement_type, from_location, to_location, via, days, actual_km, billing_km, billing_method, rate, flat_freight, freight_revenue, diesel_litres, diesel_cost, toll, misc, driver_bonus, route_expense)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
           RETURNING *`
        ).get(
          legId,
          planId,
          leg.seq,
          leg.routeId ?? null,
          c.movementType,
          leg.fromLocation,
          leg.toLocation,
          leg.via || null,
          c.days,
          c.actualKm,
          c.billingKm,
          c.billingMethod,
          c.rate,
          c.flatFreight,
          c.freightRevenue,
          c.dieselLitres,
          c.dieselCost,
          c.toll,
          c.misc,
          c.driverBonus,
          c.routeExpense
        );
        createdLegs.push(row);
      }

      db.prepare("UPDATE plans SET updated_at = datetime('now') WHERE id = ?").run(planId);
      const calc = calculatePlan(createdLegs, settings, truck_capacity, plan_duration_days);
      return { createdLegs, summary: calc.summary };
    });

    const result = tx(req.params.id, legs);
    logAudit({
      userId: req.user?.userId,
      action: 'UPDATE',
      tableName: 'plan_legs',
      recordId: req.params.id,
      newValues: { legCount: result.createdLegs.length },
    });
    broadcastLegUpdated({ planId: req.params.id, legs: result.createdLegs, summary: result.summary });
    broadcastPlanUpdated({ planId: req.params.id, action: 'legs_updated' });
    res.json({ legs: result.createdLegs, summary: result.summary });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
