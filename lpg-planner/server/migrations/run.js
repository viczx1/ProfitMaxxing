const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const crypto = require('crypto');

const dbPath = path.join(__dirname, 'lpg_planner.db');
const db = new Database(dbPath);
db.pragma('foreign_keys = ON');
db.function('gen_random_uuid', () => crypto.randomUUID(), { deterministic: false });

function run() {
  const sql = fs.readFileSync(path.join(__dirname, '001_initial_schema.sql'), 'utf8');

  // Remove comment lines (lines starting with --)
  const lines = sql.split('\n');
  const cleanedLines = lines.filter((line) => {
    const trimmed = line.trimStart();
    return !trimmed.startsWith('--');
  });
  const cleanedSql = cleanedLines.join('\n');

  // Split on semicolons that end statements
  const statements = cleanedSql
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  let count = 0;
  for (const stmt of statements) {
    try {
      db.prepare(stmt).run();
      count++;
    } catch (err) {
      const msg = err.message.toLowerCase();
      if (msg.includes('already exists') || msg.includes('duplicate') || msg.includes('no transaction is active')) {
        console.log('Skipped:', stmt.substring(0, 70).replace(/\s+/g, ' '));
      } else {
        console.error('Failed:', stmt.substring(0, 100).replace(/\s+/g, ' '));
        console.error('Error:', err.message);
      }
    }
  }
  console.log(`Migration applied: ${count} statements executed`);
  db.close();
}

run();
