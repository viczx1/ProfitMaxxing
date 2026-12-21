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

const clientSchema = z.object({
  name: z.string().trim().min(1, 'Client name is required').max(255),
  notes: z.string().nullable().optional(),
  active: coerceBool.optional(),
});

function formatClient(row) {
  return { ...row, active: Boolean(row.active) };
}

router.get('/', async (req, res, next) => {
  try {
    const result = await query(
      'SELECT id, name, notes, active, created_at, updated_at FROM clients ORDER BY name ASC'
    );
    res.json(result.rows.map(formatClient));
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = clientSchema.parse(req.body);
    const existing = await query('SELECT id FROM clients WHERE lower(name) = lower($1)', [data.name]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'A client with this name already exists' });
    }
    const result = await query(
      'INSERT INTO clients (id, name, notes, active) VALUES ($1, $2, $3, $4) RETURNING id, name, notes, active, created_at, updated_at',
      [crypto.randomUUID(), data.name, data.notes ?? null, data.active ?? true]
    );
    const row = formatClient(result.rows[0]);
    logAudit({
      userId: req.user?.userId,
      action: 'INSERT',
      tableName: 'clients',
      recordId: row.id,
      newValues: row,
    });
    broadcastMasterDataChanged('client', row);
    res.status(201).json(row);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const data = clientSchema.partial().parse(req.body);
    const oldRes = await query('SELECT id, name, notes, active FROM clients WHERE id = $1', [req.params.id]);
    if (oldRes.rows.length === 0) {
      return res.status(404).json({ error: 'Client not found' });
    }
    if (data.name !== undefined) {
      const dup = await query(
        'SELECT id FROM clients WHERE lower(name) = lower($1) AND id != $2',
        [data.name, req.params.id]
      );
      if (dup.rows.length > 0) {
        return res.status(409).json({ error: 'A client with this name already exists' });
      }
    }
    const updates = [];
    const values = [];
    let idx = 1;
    if (data.name !== undefined) { updates.push(`name = $${idx++}`); values.push(data.name); }
    if (data.notes !== undefined) { updates.push(`notes = $${idx++}`); values.push(data.notes ?? null); }
    if (data.active !== undefined) { updates.push(`active = $${idx++}`); values.push(data.active); }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }
    updates.push("updated_at = datetime('now')");
    values.push(req.params.id);
    const result = await query(
      `UPDATE clients SET ${updates.join(', ')} WHERE id = $${idx} RETURNING id, name, notes, active, created_at, updated_at`,
      values
    );
    const row = formatClient(result.rows[0]);
    logAudit({
      userId: req.user?.userId,
      action: 'UPDATE',
      tableName: 'clients',
      recordId: row.id,
      oldValues: formatClient(oldRes.rows[0]),
      newValues: row,
    });
    broadcastMasterDataChanged('client', row);
    res.json(row);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const oldRes = await query('SELECT id, name, notes, active FROM clients WHERE id = $1', [req.params.id]);
    if (oldRes.rows.length === 0) {
      return res.status(404).json({ error: 'Client not found' });
    }
    await query('DELETE FROM clients WHERE id = $1', [req.params.id]);
    logAudit({
      userId: req.user?.userId,
      action: 'DELETE',
      tableName: 'clients',
      recordId: req.params.id,
      oldValues: formatClient(oldRes.rows[0]),
    });
    broadcastMasterDataChanged('client', { id: req.params.id, deleted: true });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
