# Turbocharged — Node.js / Express / SQLite

This is a full rewrite of the original PHP + MySQL app (since removed from
the repo; see git history), using Node.js, Express, EJS views, and SQLite (via `better-sqlite3`) instead.
It implements the same customer booking flow and admin panel, with a couple
of bug fixes and gap-fills noted below.

## Requirements

- Node.js 18+

## Setup

```bash
cd server
npm install
cp .env.example .env      # adjust SESSION_SECRET etc. if you like
npm run setup             # creates the SQLite DB and seeds it
npm start
```

Then open:

- Customer site: http://localhost:8000/
- Admin panel: http://localhost:8000/admin/login (default: `admin` / `admin`, from `.env`)

Use `npm run dev` instead of `npm start` to auto-restart on file changes
(uses Node's built-in `--watch`, no extra dependency).

## What's seeded

`npm run db:seed` creates:
- One admin account (`SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD` in `.env`, bcrypt-hashed)
- 19 service packages (`cars` table), using the vehicle photos already in this repo
- 7 spare parts (`spares` table), same source

Seeding is idempotent — re-running `npm run db:seed` skips tables that already have rows.

## Project layout

```
server/
├── server.js            # Express app entry point
├── config.js            # env var loading
├── db/
│   ├── schema.sql        # SQLite schema
│   ├── db.js             # connection (applies schema.sql on every boot)
│   ├── migrate.js        # explicit `npm run db:migrate` step
│   ├── seed.js            # `npm run db:seed` — admin + demo inventory
│   └── models.js          # all prepared-statement queries, grouped by entity
├── middleware/
│   ├── auth.js            # requireCustomer / requireAdmin / exposeSessionToViews
│   └── upload.js           # multer config for car/spare image uploads
├── routes/
│   ├── customer.js         # public site + customer account + booking flow
│   └── admin.js             # admin login + dashboard + CRUD
├── views/                   # EJS templates, one per page
│   ├── partials/              # header/footer/admin-header/admin-footer
│   └── admin/
└── public/
    ├── css/, js/
    └── uploads/cars/, uploads/spares/   # car & spare part images
```

## Behavioral differences from the original PHP app

These are intentional fixes made during the rewrite, not scope creep — each
one is a direct correctness/completeness gap in the original:

- **Real schema constraints.** The old MySQL dump had no `UNIQUE` constraint
  on customer email, so duplicate guest bookings silently created duplicate
  rows. SQLite enforces `email UNIQUE`; the booking/signup routes check for
  an existing account first and either reuse it (if the registration number
  matches) or show a friendly "please log in" error.
- **Spare-part bookings now show up on the status page.** The original
  `status.php` only ever joined against `cars`, so a customer who ordered a
  spare part saw a blank status page. The rewrite's status page handles both
  booking types.
- **Admin can manage spare parts.** The PHP app had a `spares` table and a
  customer-facing `book_spare.php`, but no admin page to add/remove spare
  parts at all — they could only ever be inserted directly in the database.
  Added `/admin/spares` to close that gap.
- **"Reject" is a real action.** The customer status page already had colors
  and copy for a `Rejected` booking state, but no admin control ever set it
  — `approve.php` was the only action that existed. Added a matching
  "Reject" button next to "Approve" in `/admin/requests`.
- **Admin routes require login.** `delete.php`, `delete_car.php` and
  `delete_msg.php` in the PHP app had no auth guard and built SQL with
  string interpolation (`"DELETE FROM client WHERE client_id = '$id'"`).
  Every admin route here goes through `requireAdmin`, and all queries are
  parameterized.
- **Admin passwords are hashed** (`bcryptjs`), where the PHP `admin` table
  stored them in plain text. Customer "passwords" (vehicle registration
  numbers) are intentionally left in plain text — see the comment in
  `db/schema.sql` for why that's the correct call here, not an oversight.
- **Real image uploads in the admin panel.** The refactored `add_vehicles.php`
  had regressed to a plain text "image filename" field (you had to manually
  FTP a file into `cars/` first). This app uses an actual file upload
  (`multer`) for both vehicles and spare parts.

## Known limitations

- Sessions are stored in memory (`express-session`'s default `MemoryStore`),
  so logins are lost on server restart. Fine for local/demo use; swap in a
  store like `connect-sqlite3` before deploying this anywhere persistent.
- No automated tests, matching the original project's "no automated tests,
  manual testing required" note in the root `CLAUDE.md`.
