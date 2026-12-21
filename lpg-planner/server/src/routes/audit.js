const express = require('express');
const { query } = require('../config/db');

const router = express.Router();

function safeParseJson(val) {
  if (!val || typeof val !== 'string') return val ?? null;
  try {
    return JSON.parse(val);
  } catch {
    return val;
  }
}

router.get('/', async (req, res, next) => {
  try {
    const rawLimit = parseInt(req.query.limit || '50', 10);
    const rawOffset = parseInt(req.query.offset || '0', 10);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 500) : 50;
    const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
    const result = await query(
      `SELECT a.id, a.user_id, u.username, a.action, a.table_name, a.record_id,
              a.old_values, a.new_values, a.created_at
       FROM audit_log a
       LEFT JOIN users u ON u.id = a.user_id
       ORDER BY a.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    const rows = result.rows.map((r) => ({
      ...r,
      old_values: safeParseJson(r.old_values),
      new_values: safeParseJson(r.new_values),
    }));
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
