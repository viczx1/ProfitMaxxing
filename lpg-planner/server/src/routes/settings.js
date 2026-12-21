const express = require('express');
const crypto = require('crypto');
const { query } = require('../config/db');
const { broadcastSettingsUpdated } = require('../services/syncService');
const { logAudit } = require('../services/auditService');
const { z } = require('zod');

const router = express.Router();

const finiteNum = (minCheck, msg) =>
  z.coerce.number().finite().refine(minCheck, msg);

const settingsSchema = z.object({
  dieselPrice: finiteNum((v) => v >= 0, 'Diesel price must be >= 0').optional(),
  loadedMileage: finiteNum((v) => v > 0, 'Loaded mileage must be > 0').optional(),
  emptyMileage: finiteNum((v) => v > 0, 'Empty mileage must be > 0').optional(),
  monthlySalary: finiteNum((v) => v >= 0, 'Monthly salary must be >= 0').optional(),
  salaryDivisor: finiteNum((v) => v > 0, 'Salary divisor must be > 0').optional(),
  defaultCapacity: finiteNum((v) => v > 0, 'Default capacity must be > 0').optional(),
  bonusRate: finiteNum((v) => v >= 0, 'Bonus rate must be >= 0').optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const result = await query('SELECT * FROM settings ORDER BY id ASC LIMIT 1');
    if (result.rows.length === 0) {
      const id = crypto.randomUUID();
      const inserted = await query(
        `INSERT INTO settings (id, diesel_price, loaded_mileage, empty_mileage, monthly_salary, salary_divisor, default_capacity, bonus_rate)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
        [id, 100, 3.5, 3.5, 30000, 30, 18, 3]
      );
      return res.json(inserted.rows[0]);
    }
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

router.patch('/', async (req, res, next) => {
  try {
    const data = settingsSchema.parse(req.body);
    const oldRes = await query('SELECT * FROM settings ORDER BY id ASC LIMIT 1');
    let targetId = oldRes.rows[0]?.id;
    if (!targetId) {
      targetId = crypto.randomUUID();
      await query(
        `INSERT INTO settings (id, diesel_price, loaded_mileage, empty_mileage, monthly_salary, salary_divisor, default_capacity, bonus_rate)
         VALUES ($1, 100, 3.5, 3.5, 30000, 30, 18, 3)`,
        [targetId]
      );
    }

    const updates = [];
    const values = [];
    let idx = 1;
    const map = {
      dieselPrice: 'diesel_price',
      loadedMileage: 'loaded_mileage',
      emptyMileage: 'empty_mileage',
      monthlySalary: 'monthly_salary',
      salaryDivisor: 'salary_divisor',
      defaultCapacity: 'default_capacity',
      bonusRate: 'bonus_rate',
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
    values.push(targetId);
    await query(
      `UPDATE settings SET ${updates.join(', ')} WHERE id = $${idx}`,
      values
    );
    const updated = await query('SELECT * FROM settings WHERE id = $1', [targetId]);
    const row = updated.rows[0];
    logAudit({
      userId: req.user?.userId,
      action: 'UPDATE',
      tableName: 'settings',
      recordId: targetId,
      oldValues: oldRes.rows[0] || null,
      newValues: row,
    });
    broadcastSettingsUpdated(row);
    res.json(row);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
