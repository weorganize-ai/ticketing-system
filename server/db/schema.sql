-- Ticketing System — PostgreSQL schema
-- Run against the `ticketing` database. Safe to re-run: it drops and
-- recreates every table.

DROP TABLE IF EXISTS tickets        CASCADE;
DROP TABLE IF EXISTS stripe_checkout_carts CASCADE;
DROP TABLE IF EXISTS email_outbox CASCADE;
DROP TABLE IF EXISTS ticketing_migrations CASCADE;
DROP TABLE IF EXISTS ticketing_rate_limits CASCADE;
DROP TABLE IF EXISTS ticket_recovery CASCADE;
DROP TABLE IF EXISTS recovery_grants CASCADE;
DROP TABLE IF EXISTS "session" CASCADE;
DROP TABLE IF EXISTS order_items     CASCADE;
DROP TABLE IF EXISTS orders          CASCADE;
DROP TABLE IF EXISTS ticket_tiers    CASCADE;
DROP TABLE IF EXISTS event_covers    CASCADE;
DROP TABLE IF EXISTS events          CASCADE;
DROP TABLE IF EXISTS door_pins       CASCADE;
DROP TABLE IF EXISTS promos          CASCADE;
DROP TABLE IF EXISTS memberships     CASCADE;
DROP TABLE IF EXISTS app_users        CASCADE;
DROP TABLE IF EXISTS organizations    CASCADE;

-- ---------------------------------------------------------------------------
-- Organizations: the tenants of the platform.
-- ---------------------------------------------------------------------------
CREATE TABLE organizations (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  slug          TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description   TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  website       TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'active', 'inactive', 'rejected')),
  review_note   TEXT NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Users: platform admins, organizers and door staff.
-- ---------------------------------------------------------------------------
CREATE TABLE app_users (
  id      TEXT PRIMARY KEY,
  email   TEXT NOT NULL,
  name    TEXT NOT NULL,
  password_hash TEXT,
  reset_digest TEXT,
  reset_expires TIMESTAMPTZ,
  session_version INTEGER NOT NULL DEFAULT 0,
  role    TEXT NOT NULL CHECK (role IN ('platform', 'organizer', 'door')),
  org_id  TEXT REFERENCES organizations(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX idx_users_regular_email ON app_users(lower(email)) WHERE role <> 'door';
CREATE UNIQUE INDEX idx_users_door_email ON app_users(org_id, lower(email)) WHERE role = 'door';

-- ---------------------------------------------------------------------------
-- Events owned by an organization.
-- ---------------------------------------------------------------------------
CREATE TABLE events (
  id           TEXT PRIMARY KEY,
  org_id       TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  slug         TEXT NOT NULL,
  title        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  category     TEXT NOT NULL DEFAULT '',
  venue        TEXT NOT NULL DEFAULT '',
  address      TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  event_date   TIMESTAMPTZ NOT NULL DEFAULT now(),
  status       TEXT NOT NULL DEFAULT 'draft'
                 CHECK (status IN ('draft', 'published', 'cancelled')),
  capacity     INTEGER NOT NULL DEFAULT 0 CHECK (capacity >= 0),
  last_ticket_number INTEGER NOT NULL DEFAULT 0,
  last_order_number BIGINT NOT NULL DEFAULT 0,
  cover_color  TEXT NOT NULL DEFAULT '#2b2a24',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, slug)
);
CREATE INDEX idx_events_org ON events(org_id);

CREATE TABLE event_covers (
  event_id TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  version UUID NOT NULL,
  image BYTEA NOT NULL
);

-- ---------------------------------------------------------------------------
-- Ticket tiers (ticket types) belonging to an event.
-- ---------------------------------------------------------------------------
CREATE TABLE ticket_tiers (
  id             TEXT PRIMARY KEY,
  event_id       TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  price_cents    INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  inventory      INTEGER NOT NULL DEFAULT 0 CHECK (inventory >= 0),
  sold           INTEGER NOT NULL DEFAULT 0 CHECK (sold >= 0),
  max_per_order  INTEGER NOT NULL DEFAULT 10 CHECK (max_per_order >= 1),
  active         BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_tiers_event ON ticket_tiers(event_id);

-- ---------------------------------------------------------------------------
-- Orders and their line items.
-- ---------------------------------------------------------------------------
CREATE TABLE orders (
  id           TEXT PRIMARY KEY,
  order_number TEXT,
  event_id     TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  org_id       TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  buyer_name   TEXT NOT NULL,
  buyer_email  TEXT NOT NULL,
  total_cents  INTEGER NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  status       TEXT NOT NULL DEFAULT 'paid'
                 CHECK (status IN ('pending', 'paid', 'refunded', 'cancelled')),
  channel        TEXT NOT NULL DEFAULT 'online'
                 CHECK (channel IN ('online', 'door')),
  stripe_session TEXT UNIQUE,
  is_test        BOOLEAN NOT NULL DEFAULT FALSE,
  access_digest  TEXT,
  access_pin_hash TEXT,
  access_failed_attempts INTEGER NOT NULL DEFAULT 0,
  access_locked_until TIMESTAMPTZ,
  access_revoked_at TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_orders_org ON orders(org_id);
CREATE INDEX idx_orders_event ON orders(event_id);
CREATE UNIQUE INDEX idx_orders_number ON orders(order_number);
CREATE UNIQUE INDEX idx_orders_access_digest ON orders(access_digest);

-- Pending Stripe checkout details. The attendee list is retained here until
-- the associated order is fulfilled.
CREATE TABLE stripe_checkout_carts (
  id         TEXT PRIMARY KEY,
  cart       JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE order_items (
  id         TEXT PRIMARY KEY,
  order_id   TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  tier_id    TEXT NOT NULL REFERENCES ticket_tiers(id) ON DELETE CASCADE,
  qty        INTEGER NOT NULL CHECK (qty >= 1)
);
CREATE INDEX idx_items_order ON order_items(order_id);

-- ---------------------------------------------------------------------------
-- Tickets: one per seat, with an independent ticket link and admission token.
-- ---------------------------------------------------------------------------
CREATE TABLE tickets (
  id         TEXT PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  access_digest TEXT,
  ticket_number TEXT,
  seat_number INTEGER,
  admission_token TEXT NOT NULL DEFAULT ('T1.' || gen_random_uuid()::text),
  order_id   TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  event_id   TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  tier_id    TEXT NOT NULL REFERENCES ticket_tiers(id) ON DELETE CASCADE,
  guest_name TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'valid'
               CHECK (status IN ('valid', 'used')),
  used_at    TIMESTAMPTZ,
  used_door  TEXT,
  used_by_name TEXT
);
CREATE INDEX idx_tickets_event ON tickets(event_id);
CREATE INDEX idx_tickets_code ON tickets(code);
CREATE UNIQUE INDEX idx_tickets_access_digest ON tickets(access_digest);
CREATE UNIQUE INDEX idx_tickets_admission_token ON tickets(admission_token);
CREATE UNIQUE INDEX idx_tickets_ticket_number ON tickets(ticket_number);
CREATE UNIQUE INDEX idx_tickets_event_seat ON tickets(event_id, seat_number);

-- ---------------------------------------------------------------------------
-- Promo codes, scoped to an organization.
-- ---------------------------------------------------------------------------
CREATE TABLE promos (
  id           TEXT PRIMARY KEY,
  org_id       TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  code         TEXT NOT NULL,
  percent_off  INTEGER NOT NULL CHECK (percent_off BETWEEN 1 AND 100),
  uses         INTEGER NOT NULL DEFAULT 0,
  max_uses     INTEGER NOT NULL DEFAULT 0,
  active       BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (org_id, code)
);

-- ---------------------------------------------------------------------------
-- Door PINs used by door staff to open the scanner.
-- ---------------------------------------------------------------------------
CREATE TABLE door_pins (
  id      TEXT PRIMARY KEY,
  org_id  TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  label   TEXT NOT NULL,
  pin     TEXT NOT NULL,
  active  BOOLEAN NOT NULL DEFAULT TRUE
);

-- ---------------------------------------------------------------------------
-- Platform settings (single row) — e.g. the default payout fee percentage.
-- ---------------------------------------------------------------------------
CREATE TABLE platform_settings (
  id                  INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  payout_fee_percent  NUMERIC(5,2) NOT NULL DEFAULT 5 CHECK (payout_fee_percent BETWEEN 0 AND 100),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Payout bank account per organization. The account number is encrypted at
-- rest; only the last 4 digits are stored in clear for display.
-- ---------------------------------------------------------------------------
CREATE TABLE payout_accounts (
  org_id            TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  region            TEXT NOT NULL CHECK (region IN ('IN','INTL')),
  account_holder    TEXT NOT NULL,
  bank_name         TEXT NOT NULL,
  account_number_enc TEXT NOT NULL,
  account_last4     TEXT NOT NULL,
  account_type      TEXT,
  ifsc              TEXT,
  upi_id            TEXT,
  swift             TEXT,
  routing_number    TEXT,
  country           TEXT,
  currency          TEXT NOT NULL DEFAULT 'INR',
  updated_by        TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Payout (redeem) requests. State: pending -> approved -> paid, or rejected.
-- A snapshot of the destination account is kept so the record stays stable.
-- ---------------------------------------------------------------------------
CREATE TABLE payout_requests (
  id              TEXT PRIMARY KEY,
  org_id          TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  amount_cents    INTEGER NOT NULL CHECK (amount_cents > 0),
  currency        TEXT NOT NULL DEFAULT 'USD',
  status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','approved','processing','rejected','paid','cancelled')),
  note            TEXT NOT NULL DEFAULT '',
  admin_note      TEXT NOT NULL DEFAULT '',
  account_holder  TEXT NOT NULL DEFAULT '',
  account_last4   TEXT NOT NULL DEFAULT '',
  requested_by    TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  requested_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by      TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  decided_at      TIMESTAMPTZ,
  paid_reference  TEXT,
  paid_at         TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_payout_requests_org ON payout_requests(org_id, requested_at DESC);
CREATE INDEX IF NOT EXISTS idx_payout_requests_status ON payout_requests(status);

ALTER TABLE organizations ADD COLUMN IF NOT EXISTS payout_fee_override NUMERIC(5,2) CHECK (payout_fee_override BETWEEN 0 AND 100);
