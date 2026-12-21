-- LPG Transportation Trip Planner - SQLite Schema
-- Auto-UUID generation handled in application code

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  id TEXT PRIMARY KEY,
  diesel_price REAL NOT NULL DEFAULT 100.00,
  loaded_mileage REAL NOT NULL DEFAULT 3.50,
  empty_mileage REAL NOT NULL DEFAULT 3.50,
  monthly_salary REAL NOT NULL DEFAULT 30000.00,
  salary_divisor INTEGER NOT NULL DEFAULT 30,
  default_capacity REAL NOT NULL DEFAULT 18.00,
  bonus_rate REAL NOT NULL DEFAULT 3.00,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CONSTRAINT settings_diesel_price_check CHECK (diesel_price >= 0),
  CONSTRAINT settings_loaded_mileage_check CHECK (loaded_mileage > 0),
  CONSTRAINT settings_empty_mileage_check CHECK (empty_mileage > 0),
  CONSTRAINT settings_monthly_salary_check CHECK (monthly_salary >= 0),
  CONSTRAINT settings_salary_divisor_check CHECK (salary_divisor > 0),
  CONSTRAINT settings_default_capacity_check CHECK (default_capacity > 0),
  CONSTRAINT settings_bonus_rate_check CHECK (bonus_rate >= 0)
);

CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS locations (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('Loading', 'Unloading', 'Both')),
  city TEXT,
  state TEXT,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS billing_lanes (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  loading_location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  unloading_location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  billing_method TEXT NOT NULL CHECK (billing_method IN ('KM-based', 'Flat rate')),
  billing_km REAL NOT NULL DEFAULT 0 CHECK (billing_km >= 0),
  rate_per_mt_km REAL,
  flat_freight REAL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS routes (
  id TEXT PRIMARY KEY,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('Loaded', 'Empty')),
  billing_lane_id TEXT REFERENCES billing_lanes(id) ON DELETE SET NULL,
  from_location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  to_location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  via TEXT,
  actual_km REAL NOT NULL DEFAULT 0 CHECK (actual_km >= 0),
  toll REAL NOT NULL DEFAULT 0 CHECK (toll >= 0),
  misc REAL NOT NULL DEFAULT 0 CHECK (misc >= 0),
  billing_km REAL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  truck_capacity REAL NOT NULL CHECK (truck_capacity > 0),
  plan_duration_days REAL NOT NULL CHECK (plan_duration_days > 0),
  status TEXT NOT NULL DEFAULT 'draft',
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS plan_legs (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq >= 0),
  route_id TEXT REFERENCES routes(id) ON DELETE SET NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('Loaded', 'Empty')),
  from_location TEXT NOT NULL,
  to_location TEXT NOT NULL,
  via TEXT,
  days REAL NOT NULL DEFAULT 0 CHECK (days >= 0),
  actual_km REAL NOT NULL DEFAULT 0 CHECK (actual_km >= 0),
  billing_km REAL NOT NULL DEFAULT 0 CHECK (billing_km >= 0),
  billing_method TEXT,
  rate REAL NOT NULL DEFAULT 0 CHECK (rate >= 0),
  flat_freight REAL NOT NULL DEFAULT 0 CHECK (flat_freight >= 0),
  freight_revenue REAL NOT NULL DEFAULT 0,
  diesel_litres REAL NOT NULL DEFAULT 0,
  diesel_cost REAL NOT NULL DEFAULT 0,
  toll REAL NOT NULL DEFAULT 0,
  misc REAL NOT NULL DEFAULT 0,
  driver_bonus REAL NOT NULL DEFAULT 0,
  route_expense REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id TEXT,
  old_values TEXT,
  new_values TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_locations_client ON locations(client_id);
CREATE INDEX IF NOT EXISTS idx_billing_lanes_client ON billing_lanes(client_id);
CREATE INDEX IF NOT EXISTS idx_routes_movement ON routes(movement_type);
CREATE INDEX IF NOT EXISTS idx_plan_legs_plan ON plan_legs(plan_id, seq);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);

-- Seed default admin user (password: Admin123!)
INSERT INTO users (id, username, email, password_hash, role)
SELECT gen_random_uuid(), 'admin', 'admin@org.local', '$2a$10$37mzYF3Kr/jm0Lvpndv3EONBtvuYXBFIHtKa/D9XR8v.VHtxSvffq', 'admin'
WHERE NOT EXISTS (SELECT 1 FROM users WHERE username = 'admin');

-- Seed default settings (only if table is empty)
INSERT INTO settings (id, diesel_price, loaded_mileage, empty_mileage, monthly_salary, salary_divisor, default_capacity, bonus_rate)
SELECT gen_random_uuid(), 100.00, 3.50, 3.50, 30000.00, 30, 18.00, 3.00
WHERE NOT EXISTS (SELECT 1 FROM settings);
