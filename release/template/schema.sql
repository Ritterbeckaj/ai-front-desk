-- AI Front Desk schema (D1 / SQLite)
CREATE TABLE IF NOT EXISTS bookings (
  id          TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  session_id  TEXT,
  customer_name TEXT NOT NULL,
  phone       TEXT,
  service     TEXT NOT NULL,
  starts_at   TEXT NOT NULL,          -- ISO 8601, UTC
  notes       TEXT,
  status      TEXT NOT NULL DEFAULT 'confirmed'
);

CREATE TABLE IF NOT EXISTS escalations (
  id          TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  session_id  TEXT,
  reason      TEXT NOT NULL,
  phone       TEXT,
  status      TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS turns (
  id          TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  session_id  TEXT NOT NULL,
  channel     TEXT NOT NULL,          -- voice | chat
  role        TEXT NOT NULL,          -- caller | agent
  content     TEXT NOT NULL,
  model       TEXT,
  log_id      TEXT
);

CREATE INDEX IF NOT EXISTS idx_bookings_starts_at ON bookings(starts_at);
CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_escalations_status ON escalations(status);
CREATE INDEX IF NOT EXISTS idx_turns_created_at ON turns(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_turns_session ON turns(session_id);
