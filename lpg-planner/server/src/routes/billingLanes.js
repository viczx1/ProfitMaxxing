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

const optionalNonNegNum = z.preprocess((v) => {
  if (v === '' || v === null || v === undefined) return null;
  return v;
}, z.coerce.number().finite().nonnegative().nullable().optional());

const billingLaneSchema = z.object({
  clientId: z.string().uuid('Client is required'),
  loadingLocationId: z.string().uuid('Loading location is required'),
  unloadingLocationId: z.string().uuid('Unloading location is required'),
  billingMethod: z.enum(['KM-based', 'Flat rate']),
  billingKm: z.coerce.number().finite().nonnegative('Billing KM must be non-negative'),
  ratePerMtKm: optionalNonNegNum,
  flatFreight: optionalNonNegNum,
  active: coerceBool.optional(),
});

function formatLane(row) {
  return { ...row, active: Boolean(row.active) };
}

router.get('/', async (req, res, next) => {
  try {
    const result = await query(`
      SELECT bl.id, bl.client_id, c.name AS client_name,
             bl.loading_location_id, ll.name AS loading_location,
             bl.unloading_location_id, ul.name AS unloading_location,
             bl.billing_method, bl.billing_km, bl.rate_per_mt_km, bl.flat_freight,
             bl.active, bl.created_at, bl.updated_at
      FROM billing_lanes bl
      JOIN clients c ON c.id = bl.client_id
      JOIN locations ll ON ll.id = bl.loading_location_id
      JOIN locations ul ON ul.id = bl.unloading_location_id
      ORDER BY c.name ASC, ll.name ASC, ul.name ASC
    `);
    res.json(result.rows.map(formatLane));
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = billingLaneSchema.parse(req.body);
    const result = await query(
      `INSERT INTO billing_lanes (id, client_id, loading_location_id, unloading_location_id, billing_method, billing_km, rate_per_mt_km, flat_freight, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, client_id, loading_location_id, unloading_location_id, billing_method, billing_km, rate_per_mt_km, flat_freight, active, created_at, updated_at`,
      [
        crypto.randomUUID(),
        data.clientId,
        data.loadingLocationId,
        data.unloadingLocationId,
        data.billingMethod,
        data.billingKm,
        data.billingMethod === 'KM-based' ? (data.ratePerMtKm ?? 0) : (data.ratePerMtKm ?? null),
        data.billingMethod === 'Flat rate' ? (data.flatFreight ?? 0) : (data.flatFreight ?? null),
        data.active ?? true,
      ]
    );
    const row = formatLane(result.rows[0]);
    logAudit({
      userId: req.user?.userId,
      action: 'INSERT',
      tableName: 'billing_lanes',
      recordId: row.id,
      newValues: row,
    });
    broadcastMasterDataChanged('billingLane', row);
    res.status(201).json(row);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const data = billingLaneSchema.partial().parse(req.body);
    const oldRes = await query('SELECT * FROM billing_lanes WHERE id = $1', [req.params.id]);
    if (oldRes.rows.length === 0) {
      return res.status(404).json({ error: 'Billing lane not found' });
    }
    const updates = [];
    const values = [];
    let idx = 1;
    const map = {
      clientId: 'client_id',
      loadingLocationId: 'loading_location_id',
      unloadingLocationId: 'unloading_location_id',
      billingMethod: 'billing_method',
      billingKm: 'billing_km',
      ratePerMtKm: 'rate_per_mt_km',
      flatFreight: 'flat_freight',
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
      `UPDATE billing_lanes SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    const row = formatLane(result.rows[0]);
    logAudit({
      userId: req.user?.userId,
      action: 'UPDATE',
      tableName: 'billing_lanes',
      recordId: row.id,
      oldValues: formatLane(oldRes.rows[0]),
      newValues: row,
    });
    broadcastMasterDataChanged('billingLane', row);
    res.json(row);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const oldRes = await query('SELECT * FROM billing_lanes WHERE id = $1', [req.params.id]);
    if (oldRes.rows.length === 0) {
      return res.status(404).json({ error: 'Billing lane not found' });
    }
    await query('DELETE FROM billing_lanes WHERE id = $1', [req.params.id]);
    logAudit({
      userId: req.user?.userId,
      action: 'DELETE',
      tableName: 'billing_lanes',
      recordId: req.params.id,
      oldValues: formatLane(oldRes.rows[0]),
    });
    broadcastMasterDataChanged('billingLane', { id: req.params.id, deleted: true });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
