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

const locationSchema = z.object({
  clientId: z.string().uuid('Client is required'),
  name: z.string().trim().min(1, 'Location name is required').max(255),
  role: z.enum(['Loading', 'Unloading', 'Both']),
  city: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  active: coerceBool.optional(),
});

function formatLocation(row) {
  return { ...row, active: Boolean(row.active) };
}

router.get('/', async (req, res, next) => {
  try {
    const result = await query(`
      SELECT l.id, l.client_id, c.name AS client_name, l.name, l.role, l.city, l.state, l.notes, l.active, l.created_at, l.updated_at
      FROM locations l
      JOIN clients c ON c.id = l.client_id
      ORDER BY c.name ASC, l.name ASC
    `);
    res.json(result.rows.map(formatLocation));
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = locationSchema.parse(req.body);
    const existing = await query(
      'SELECT id FROM locations WHERE client_id = $1 AND lower(name) = lower($2)',
      [data.clientId, data.name]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'A location with this name already exists for this client' });
    }
    const result = await query(
      `INSERT INTO locations (id, client_id, name, role, city, state, notes, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, client_id, name, role, city, state, notes, active, created_at, updated_at`,
      [
        crypto.randomUUID(),
        data.clientId,
        data.name,
        data.role,
        data.city ?? null,
        data.state ?? null,
        data.notes ?? null,
        data.active ?? true,
      ]
    );
    const row = formatLocation(result.rows[0]);
    logAudit({
      userId: req.user?.userId,
      action: 'INSERT',
      tableName: 'locations',
      recordId: row.id,
      newValues: row,
    });
    broadcastMasterDataChanged('location', row);
    res.status(201).json(row);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const data = locationSchema.partial().parse(req.body);
    const oldRes = await query('SELECT * FROM locations WHERE id = $1', [req.params.id]);
    if (oldRes.rows.length === 0) {
      return res.status(404).json({ error: 'Location not found' });
    }
    const nextClientId = data.clientId ?? oldRes.rows[0].client_id;
    const nextName = data.name ?? oldRes.rows[0].name;
    const dup = await query(
      'SELECT id FROM locations WHERE client_id = $1 AND lower(name) = lower($2) AND id != $3',
      [nextClientId, nextName, req.params.id]
    );
    if (dup.rows.length > 0) {
      return res.status(409).json({ error: 'A location with this name already exists for this client' });
    }
    const updates = [];
    const values = [];
    let idx = 1;
    const map = {
      clientId: 'client_id',
      name: 'name',
      role: 'role',
      city: 'city',
      state: 'state',
      notes: 'notes',
      active: 'active',
    };
    for (const [key, col] of Object.entries(map)) {
      if (data[key] !== undefined) {
        updates.push(`${col} = $${idx++}`);
        values.push(data[key] ?? null);
      }
    }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }
    updates.push("updated_at = datetime('now')");
    values.push(req.params.id);
    const result = await query(
      `UPDATE locations SET ${updates.join(', ')} WHERE id = $${idx} RETURNING id, client_id, name, role, city, state, notes, active, created_at, updated_at`,
      values
    );
    const row = formatLocation(result.rows[0]);
    logAudit({
      userId: req.user?.userId,
      action: 'UPDATE',
      tableName: 'locations',
      recordId: row.id,
      oldValues: formatLocation(oldRes.rows[0]),
      newValues: row,
    });
    broadcastMasterDataChanged('location', row);
    res.json(row);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const oldRes = await query('SELECT * FROM locations WHERE id = $1', [req.params.id]);
    if (oldRes.rows.length === 0) {
      return res.status(404).json({ error: 'Location not found' });
    }
    await query('DELETE FROM locations WHERE id = $1', [req.params.id]);
    logAudit({
      userId: req.user?.userId,
      action: 'DELETE',
      tableName: 'locations',
      recordId: req.params.id,
      oldValues: formatLocation(oldRes.rows[0]),
    });
    broadcastMasterDataChanged('location', { id: req.params.id, deleted: true });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
