const express = require('express');
const { query } = require('../config/db');
const { logAudit } = require('../services/auditService');
const { z } = require('zod');

const router = express.Router();

const userSchema = z.object({
  username: z.string().trim().min(3).max(50),
  email: z.string().trim().email(),
  role: z.enum(['admin', 'dispatcher', 'accountant', 'viewer']).optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const result = await query('SELECT id, username, email, role, created_at FROM users ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const result = await query('SELECT id, username, email, role, created_at FROM users WHERE id = $1', [
      req.params.id,
    ]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const data = userSchema.partial().parse(req.body);
    const oldRes = await query('SELECT id, username, email, role FROM users WHERE id = $1', [req.params.id]);
    if (oldRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    const updates = [];
    const values = [];
    let idx = 1;
    if (data.username !== undefined) { updates.push(`username = $${idx++}`); values.push(data.username); }
    if (data.email !== undefined) { updates.push(`email = $${idx++}`); values.push(data.email); }
    if (data.role !== undefined) { updates.push(`role = $${idx++}`); values.push(data.role); }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }
    updates.push(`updated_at = datetime('now')`);
    values.push(req.params.id);
    const result = await query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${idx} RETURNING id, username, email, role, updated_at`,
      values
    );
    logAudit({
      userId: req.user?.userId,
      action: 'UPDATE',
      tableName: 'users',
      recordId: req.params.id,
      oldValues: oldRes.rows[0],
      newValues: result.rows[0],
    });
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const oldRes = await query('SELECT id, username, email, role FROM users WHERE id = $1', [req.params.id]);
    if (oldRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    await query('DELETE FROM users WHERE id = $1', [req.params.id]);
    logAudit({
      userId: req.user?.userId,
      action: 'DELETE',
      tableName: 'users',
      recordId: req.params.id,
      oldValues: oldRes.rows[0],
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
