const express = require('express');
const crypto = require('crypto');
const { query } = require('../config/db');
const { broadcastMasterDataChanged } = require('../services/syncService');
const { logAudit } = require('../services/auditService');
const { z } = require('zod');

const router = express.Router();

const coerceBool = z.preprocess((v) => {
  if (v === 1 || v === '1' || v === 'true') return true;
  if (v === 0 || v === '0' || v === 'false') return false;
  return v;
}, z.boolean());

const optionalUuid = z.preprocess((v) => {
  if (v === '' || v === null || v === undefined) return null;
  return v;
}, z.string().uuid('Invalid billing lane ID').nullable().optional());

const optionalNonNegNum = z.preprocess((v) => {
  if (v === '' || v === null || v === undefined) return null;
  return v;
}, z.coerce.number().finite().nonnegative().nullable().optional());

const defaultZeroNum = z.preprocess((v) => {
  if (v === '' || v === null || v === undefined) return 0;
  return v;
}, z.coerce.number().finite().nonnegative());

const routeSchema = z.object({
  movementType: z.enum(['Loaded', 'Empty']),
  billingLaneId: optionalUuid,
  fromLocationId: z.string().uuid('From location is required'),
  toLocationId: z.string().uuid('To location is required'),
  via: z.string().nullable().optional(),
  actualKm: z.coerce.number().finite().nonnegative('Actual KM must be non-negative'),
  toll: defaultZeroNum.optional(),
  misc: defaultZeroNum.optional(),
  billingKm: optionalNonNegNum,
  active: coerceBool.optional(),
});

function formatRoute(row) {
  return { ...row, active: Boolean(row.active) };
}

router.get('/', async (req, res, next) => {
  try {
    const result = await query(`
      SELECT r.id, r.movement_type, r.billing_lane_id,
             bl.billing_method AS lane_billing_method,
             bl.rate_per_mt_km,
             bl.flat_freight,
             bl.billing_km AS lane_billing_km,
             r.from_location_id, fl.name AS from_location,
             r.to_location_id, tl.name AS to_location,
             r.via, r.actual_km, r.toll, r.misc,
             COALESCE(r.billing_km, bl.billing_km) AS billing_km,
             r.active, r.created_at, r.updated_at
      FROM routes r
      LEFT JOIN billing_lanes bl ON bl.id = r.billing_lane_id
      JOIN locations fl ON fl.id = r.from_location_id
      JOIN locations tl ON tl.id = r.to_location_id
      ORDER BY r.movement_type DESC, fl.name ASC, tl.name ASC
    `);
    res.json(result.rows.map(formatRoute));
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = routeSchema.parse(req.body);
    const isLoaded = data.movementType === 'Loaded';
    const result = await query(
      `INSERT INTO routes (id, movement_type, billing_lane_id, from_location_id, to_location_id, via, actual_km, toll, misc, billing_km, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id, movement_type, billing_lane_id, from_location_id, to_location_id, via, actual_km, toll, misc, billing_km, active, created_at, updated_at`,
      [
        crypto.randomUUID(),
        data.movementType,
        isLoaded ? (data.billingLaneId ?? null) : null,
        data.fromLocationId,
        data.toLocationId,
        data.via || null,
        data.actualKm,
        data.toll ?? 0,
        data.misc ?? 0,
        isLoaded ? (data.billingKm ?? null) : 0,
        data.active ?? true,
      ]
    );
    const row = formatRoute(result.rows[0]);
    logAudit({
      userId: req.user?.userId,
      action: 'INSERT',
      tableName: 'routes',
      recordId: row.id,
      newValues: row,
    });
    broadcastMasterDataChanged('route', row);
    res.status(201).json(row);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const data = routeSchema.partial().parse(req.body);
    const oldRes = await query('SELECT * FROM routes WHERE id = $1', [req.params.id]);
    if (oldRes.rows.length === 0) {
      return res.status(404).json({ error: 'Route not found' });
    }
    const nextMovement = data.movementType ?? oldRes.rows[0].movement_type;
    if (nextMovement === 'Empty') {
      data.billingLaneId = null;
      data.billingKm = 0;
    }
    const updates = [];
    const values = [];
    let idx = 1;
    const map = {
      movementType: 'movement_type',
      billingLaneId: 'billing_lane_id',
      fromLocationId: 'from_location_id',
      toLocationId: 'to_location_id',
      via: 'via',
      actualKm: 'actual_km',
      toll: 'toll',
      misc: 'misc',
      billingKm: 'billing_km',
      active: 'active',
    };
    for (const [key, col] of Object.entries(map)) {
      if (data[key] !== undefined) {
        updates.push(`${col} = $${idx++}`);
        values.push(data[key]);
      }
    }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }
    updates.push("updated_at = datetime('now')");
    values.push(req.params.id);
    const result = await query(
      `UPDATE routes SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    const row = formatRoute(result.rows[0]);
    logAudit({
      userId: req.user?.userId,
      action: 'UPDATE',
      tableName: 'routes',
      recordId: row.id,
      oldValues: formatRoute(oldRes.rows[0]),
      newValues: row,
    });
    broadcastMasterDataChanged('route', row);
    res.json(row);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const oldRes = await query('SELECT * FROM routes WHERE id = $1', [req.params.id]);
    if (oldRes.rows.length === 0) {
      return res.status(404).json({ error: 'Route not found' });
    }
    await query('DELETE FROM routes WHERE id = $1', [req.params.id]);
    logAudit({
      userId: req.user?.userId,
      action: 'DELETE',
      tableName: 'routes',
      recordId: req.params.id,
      oldValues: formatRoute(oldRes.rows[0]),
    });
    broadcastMasterDataChanged('route', { id: req.params.id, deleted: true });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
