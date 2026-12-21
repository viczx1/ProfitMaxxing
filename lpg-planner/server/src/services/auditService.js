const crypto = require('crypto');
const { db } = require('../config/db');

function logAudit({ userId = null, action, tableName, recordId = null, oldValues = null, newValues = null }) {
  try {
    db.prepare(
      `INSERT INTO audit_log (id, user_id, action, table_name, record_id, old_values, new_values)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      userId || null,
      action,
      tableName,
      recordId ? String(recordId) : null,
      oldValues !== null && oldValues !== undefined ? JSON.stringify(oldValues) : null,
      newValues !== null && newValues !== undefined ? JSON.stringify(newValues) : null
    );
  } catch (err) {
    console.error('Audit log write failed:', err.message);
  }
}

module.exports = { logAudit };
