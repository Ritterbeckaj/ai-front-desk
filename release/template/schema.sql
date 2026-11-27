-- AI Front Desk schema (D1 / SQLite), v0.2
-- Fresh installs: apply this file. Existing v0.1 databases: use migrations/0001_v02_capacity_integrations.sql.

CREATE TABLE IF NOT EXISTS bookings (
  id                TEXT PRIMARY KEY,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  session_id        TEXT,
  customer_name     TEXT NOT NULL,
  phone             TEXT,
  service           TEXT NOT NULL,
  service_id        TEXT,
  staff_id          TEXT,
  starts_at         TEXT NOT NULL,          -- canonical instant, ISO 8601 UTC
  ends_at           TEXT,                   -- canonical instant, ISO 8601 UTC
  local_date        TEXT,                   -- business wall-clock date
  local_time        TEXT,                   -- business wall-clock HH:MM
  tz_offset_minutes INTEGER,
  notes             TEXT,
  status            TEXT NOT NULL DEFAULT 'confirmed', -- held | confirmed | cancelled
  idempotency_key   TEXT,
  calendar_event_id TEXT,
  payment_session_id TEXT,
  payment_status    TEXT NOT NULL DEFAULT 'none'       -- none | pending | paid | failed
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

CREATE TABLE IF NOT EXISTS staff (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  timezone    TEXT,
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS services (
  id                     TEXT PRIMARY KEY,
  name                   TEXT NOT NULL UNIQUE,
  duration_minutes       INTEGER NOT NULL DEFAULT 30,
  buffer_before_minutes  INTEGER NOT NULL DEFAULT 0,
  buffer_after_minutes   INTEGER NOT NULL DEFAULT 0,
  max_concurrent         INTEGER NOT NULL DEFAULT 1,
  price_cents            INTEGER NOT NULL DEFAULT 0,
  active                 INTEGER NOT NULL DEFAULT 1,
  created_at             TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS staff_services (
  staff_id    TEXT NOT NULL,
  service_id  TEXT NOT NULL,
  PRIMARY KEY (staff_id, service_id)
);

CREATE TABLE IF NOT EXISTS staff_availability (
  id           TEXT PRIMARY KEY,
  staff_id     TEXT NOT NULL,
  weekday      INTEGER NOT NULL,      -- 0=Sun … 6=Sat, local calendar day
  start_local  TEXT NOT NULL,         -- HH:MM in staff timezone
  end_local    TEXT NOT NULL,
  UNIQUE (staff_id, weekday, start_local, end_local)
);

CREATE TABLE IF NOT EXISTS staff_blockouts (
  id          TEXT PRIMARY KEY,
  staff_id    TEXT NOT NULL,
  starts_at   TEXT NOT NULL,          -- UTC instant
  ends_at     TEXT NOT NULL,
  reason      TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payments (
  id                      TEXT PRIMARY KEY,
  booking_id              TEXT NOT NULL,
  provider                TEXT NOT NULL DEFAULT 'stripe',
  provider_session_id     TEXT,
  provider_payment_intent TEXT,
  amount_cents            INTEGER NOT NULL DEFAULT 0,
  currency                TEXT NOT NULL DEFAULT 'usd',
  status                  TEXT NOT NULL DEFAULT 'pending',
  created_at              TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at              TEXT
);

CREATE TABLE IF NOT EXISTS sms_messages (
  id          TEXT PRIMARY KEY,
  booking_id  TEXT,
  phone       TEXT NOT NULL,
  direction   TEXT NOT NULL,          -- outbound | inbound
  body        TEXT NOT NULL,
  provider_id TEXT,
  status      TEXT NOT NULL DEFAULT 'queued',
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT
);

CREATE TABLE IF NOT EXISTS sms_opt_outs (
  phone       TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS oauth_tokens (
  provider      TEXT PRIMARY KEY,     -- google
  access_token  TEXT NOT NULL,
  refresh_token TEXT,
  expires_at    INTEGER NOT NULL,      -- epoch ms
  scope         TEXT,
  updated_at    TEXT
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id          TEXT PRIMARY KEY,
  provider    TEXT NOT NULL,
  type        TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_bookings_starts_at ON bookings(starts_at);
CREATE INDEX IF NOT EXISTS idx_bookings_staff_start ON bookings(staff_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_idempotency ON bookings(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_escalations_status ON escalations(status);
CREATE INDEX IF NOT EXISTS idx_turns_created_at ON turns(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_turns_session ON turns(session_id);
CREATE INDEX IF NOT EXISTS idx_blockouts_staff ON staff_blockouts(staff_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments(booking_id);
CREATE INDEX IF NOT EXISTS idx_sms_booking ON sms_messages(booking_id);

-- Demo capacity. Safe to re-run; white-label via the admin endpoints.
INSERT OR IGNORE INTO staff (id, name, timezone, active) VALUES
  ('staff-alex', 'Alex', 'America/Chicago', 1),
  ('staff-sam',  'Sam',  'America/Chicago', 1);

INSERT OR IGNORE INTO services (id, name, duration_minutes, buffer_before_minutes, buffer_after_minutes, max_concurrent, price_cents, active) VALUES
  ('svc-cleaning', 'cleaning',         60, 0, 10, 1, 7500, 1),
  ('svc-checkup', 'checkup',           30, 0, 10, 1, 4500, 1),
  ('svc-whitening', 'whitening',       45, 0, 10, 1, 9900, 1),
  ('svc-emergency', 'emergency repair',30, 0,  5, 1, 6500, 1);

INSERT OR IGNORE INTO staff_services (staff_id, service_id) VALUES
  ('staff-alex', 'svc-cleaning'),
  ('staff-alex', 'svc-checkup'),
  ('staff-alex', 'svc-whitening'),
  ('staff-alex', 'svc-emergency'),
  ('staff-sam',  'svc-cleaning'),
  ('staff-sam',  'svc-checkup'),
  ('staff-sam',  'svc-whitening');

INSERT OR IGNORE INTO staff_availability (id, staff_id, weekday, start_local, end_local) VALUES
  ('av-alex-mon', 'staff-alex', 1, '09:00', '17:00'),
  ('av-alex-tue', 'staff-alex', 2, '09:00', '17:00'),
  ('av-alex-wed', 'staff-alex', 3, '09:00', '17:00'),
  ('av-alex-thu', 'staff-alex', 4, '09:00', '17:00'),
  ('av-alex-fri', 'staff-alex', 5, '09:00', '17:00'),
  ('av-alex-sat', 'staff-alex', 6, '09:00', '13:00'),
  ('av-sam-mon',  'staff-sam',  1, '09:00', '17:00'),
  ('av-sam-tue',  'staff-sam',  2, '09:00', '17:00'),
  ('av-sam-wed',  'staff-sam',  3, '09:00', '17:00'),
  ('av-sam-thu',  'staff-sam',  4, '09:00', '17:00'),
  ('av-sam-fri',  'staff-sam',  5, '09:00', '17:00');
