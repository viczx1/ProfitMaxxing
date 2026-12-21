const Database = require('better-sqlite3');
const path = require('path');
const crypto = require('crypto');

const dbPath = process.env.SQLITE_PATH || path.join(__dirname, '..', '..', 'lpg_planner.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function query(text, params = []) {
  const sql = text.replace(/\$\d+/g, '?');

  const trimmed = sql.trim().toLowerCase();
  const isReturning = /\breturning\b/i.test(sql);
  const isSelect =
    trimmed.startsWith('select') || trimmed.startsWith('with');

  const stmt = db.prepare(sql);

  // Sanitize params: SQLite cannot bind JS booleans — convert to 0/1
  const safeParams = params.map((p) => (typeof p === 'boolean' ? (p ? 1 : 0) : p));

  if (isSelect || isReturning) {
    const rows = stmt.all(...safeParams);
    return { rows, rowCount: rows.length };
  }

  const result = stmt.run(...safeParams);
  if (result.lastInsertRowid) {
    return { rows: [{ id: result.lastInsertRowid }], rowCount: result.changes };
  }
  return { rows: [], rowCount: result.changes };
}

function initDb() {
  db.prepare('SELECT 1').get();
  console.log('Connected to SQLite database at', dbPath);
}

function closeDb() {
  db.close();
}

function getDb() {
  return db;
}

module.exports = {
  db,
  query,
  getDb,
  initDb,
  closeDb,
  pool: { query, end: closeDb },
  primaryConfig: { type: 'sqlite', path: dbPath },
  standbyConfigs: [],
  standbyPools: [],
  crypto,
};
