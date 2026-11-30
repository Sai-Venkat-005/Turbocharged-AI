-- Turbocharged Car Care Center — SQLite schema
-- Replaces the original PHP app's MySQL `cars` database (removed; see git history).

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

CREATE TABLE IF NOT EXISTS cars (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    car_name   TEXT NOT NULL,
    car_type   TEXT NOT NULL,
    image      TEXT NOT NULL,
    hire_cost  INTEGER NOT NULL,
    capacity   INTEGER NOT NULL,
    status     TEXT NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'Unavailable')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS spares (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    car_name    TEXT NOT NULL,
    spare_type  TEXT NOT NULL,
    image       TEXT NOT NULL,
    spare_cost  INTEGER NOT NULL,
    status      TEXT NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'Unavailable')),
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Exactly one of car_id / spare_id is set, depending on booking type.
CREATE TABLE IF NOT EXISTS bookings (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id    INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    car_id         INTEGER REFERENCES cars(id) ON DELETE SET NULL,
    spare_id       INTEGER REFERENCES spares(id) ON DELETE SET NULL,
    status         TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
    transaction_id TEXT,
    created_at     TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK (
        (car_id IS NOT NULL AND spare_id IS NULL) OR
        (car_id IS NULL AND spare_id IS NOT NULL)
    )
);

CREATE TABLE IF NOT EXISTS messages (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
    message     TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'Unread' CHECK (status IN ('Unread', 'Read')),
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings(customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
CREATE INDEX IF NOT EXISTS idx_messages_status ON messages(status);
