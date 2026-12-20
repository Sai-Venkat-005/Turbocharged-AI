-- Turbocharged Car Care Center — SQLite schema (v2: multi-brand catalog)
-- Replaces the original PHP app's MySQL `cars` database (removed; see git history).
--
-- v2 turned the flat `cars` / `spares` tables into a brand → model catalog
-- with a many-to-many part ↔ vehicle fitment table. db.js refuses to start
-- on a v1 database file; run `npm run db:reset` to rebuild it.

CREATE TABLE IF NOT EXISTS admins (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- reg_no (vehicle registration number) is stored in plain text, not hashed:
-- it is inherently public information (printed on the vehicle's number plate)
-- and the UI displays it back to the customer on their status page. It plays
-- the role of a "password" in this app's login flow, but it isn't a secret,
-- so hashing it would be false security rather than real security. Admin
-- passwords (an actual secret) ARE hashed, in the `admins` table above.
CREATE TABLE IF NOT EXISTS customers (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name  TEXT NOT NULL,
    email      TEXT NOT NULL UNIQUE,
    reg_no     TEXT NOT NULL,
    phone      TEXT NOT NULL,
    gender     TEXT,
    location   TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS brands (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL UNIQUE,
    slug       TEXT NOT NULL UNIQUE,
    sort_order INTEGER NOT NULL DEFAULT 100
);

-- One row per vehicle model the workshop services.
--   service_price  starting price of the periodic service package
--   sales_*        public sales data used to rank "Popular" (NULL = unranked)
--   image          file in public/uploads/cars/ (NULL = UI placeholder)
--   image_credit   JSON attribution for Wikimedia photos ({author, license, …})
CREATE TABLE IF NOT EXISTS cars (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    brand_id      INTEGER NOT NULL REFERENCES brands(id) ON DELETE RESTRICT,
    model         TEXT NOT NULL,
    slug          TEXT NOT NULL UNIQUE,
    body_type     TEXT NOT NULL,
    fuel_types    TEXT NOT NULL,
    seats         INTEGER NOT NULL,
    engines       TEXT,
    service_price INTEGER NOT NULL,
    sales_units   INTEGER,
    sales_rank    INTEGER,
    sales_growth  TEXT,
    sales_note    TEXT,
    is_trending   INTEGER NOT NULL DEFAULT 0,
    image         TEXT,
    image_credit  TEXT,
    status        TEXT NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'Unavailable')),
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (brand_id, model)
);

CREATE TABLE IF NOT EXISTS spares (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL UNIQUE,
    category    TEXT NOT NULL,
    description TEXT,
    part_number TEXT,
    image       TEXT,
    spare_cost  INTEGER NOT NULL,
    status      TEXT NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'Unavailable')),
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Which vehicles a part fits. `note` qualifies the fit, e.g. "diesel variants only".
CREATE TABLE IF NOT EXISTS spare_fitments (
    spare_id INTEGER NOT NULL REFERENCES spares(id) ON DELETE CASCADE,
    car_id   INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    note     TEXT,
    PRIMARY KEY (spare_id, car_id)
);

-- kind = 'service': a service package for car_id.
-- kind = 'spare':   an order for spare_id; car_id is the customer's vehicle.
-- No cross-column CHECK: deleting a car or part sets its id to NULL and the
-- booking history must survive that.
CREATE TABLE IF NOT EXISTS bookings (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id    INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    kind           TEXT NOT NULL CHECK (kind IN ('service', 'spare')),
    car_id         INTEGER REFERENCES cars(id) ON DELETE SET NULL,
    spare_id       INTEGER REFERENCES spares(id) ON DELETE SET NULL,
    package        TEXT,
    amount         INTEGER,
    status         TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
    transaction_id TEXT,
    created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
    message     TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'Unread' CHECK (status IN ('Unread', 'Read')),
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Chats the support assistant (support-agent/) handed to a person.
--   customer_ref     the agent's customer id: 'c<customers.id>' or 'g<guest id>'
--   conversation_id  with customer_ref, addresses the chat thread in the agent
--   idempotency_key  the escalation's tool-call id, so a retried request never
--                    opens a second ticket
CREATE TABLE IF NOT EXISTS support_tickets (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    idempotency_key TEXT NOT NULL UNIQUE,
    customer_ref    TEXT NOT NULL,
    customer_id     INTEGER REFERENCES customers(id) ON DELETE SET NULL,
    conversation_id TEXT NOT NULL,
    reason          TEXT NOT NULL,
    summary         TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Closed')),
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    closed_at       TEXT
);

CREATE INDEX IF NOT EXISTS idx_tickets_status ON support_tickets(status);
CREATE INDEX IF NOT EXISTS idx_cars_brand ON cars(brand_id);
CREATE INDEX IF NOT EXISTS idx_spares_category ON spares(category);
CREATE INDEX IF NOT EXISTS idx_fitments_car ON spare_fitments(car_id);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings(customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
CREATE INDEX IF NOT EXISTS idx_messages_status ON messages(status);
