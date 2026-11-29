# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**Turbocharged** — A car service management platform for Turbocharged Car Care Center (NH-65, Abdullapurmet, Rangareddy, Telangana). Customers book service packages and order spare parts online; admins approve bookings and manage inventory.

The app was originally built in PHP/MySQL (`turbocharged/`) and was rewritten in Node.js/Express/SQLite (`server/`), which is now the primary, actively developed app. The PHP version is kept in the repo for reference only — see "Legacy PHP app" below.

## Running the Project (server/ — primary app)

**Prerequisites:** Node.js 18+.

```bash
cd server
npm install
cp .env.example .env
npm run setup      # creates & seeds the SQLite database
npm start
```

- Customer portal: `http://localhost:8000/`
- Admin: `http://localhost:8000/admin/login` (default: `admin` / `admin`, set in `.env`)

Full architecture, directory layout, and the list of deliberate behavior
changes vs. the PHP version are documented in `server/README.md` — read that
first before making changes here.

## Static landing page (website/)

`website/` is a standalone static marketing page (`index.html`, `script.js`,
`styles.css`) using Tailwind via CDN and vanilla JS — no build step, no
dependencies. Open `website/index.html` directly or serve the folder with any
static file server. Its service/package catalog is hard-coded in the `DATA`
section of `script.js`, and its booking form only validates input and shows a
confirmation banner — it is **not** connected to `server/` (a commented-out
`fetch('/api/bookings', ...)` marks where an integration would go; no such
API route exists in `server/` today).

## Architecture (server/)

```
server/
├── server.js             # Express app entry point, middleware wiring
├── config.js             # env var loading (.env)
├── db/
│   ├── schema.sql          # SQLite schema (admins, customers, cars, spares, bookings, messages)
│   ├── db.js                # connection; applies schema.sql on every boot
│   ├── migrate.js             # npm run db:migrate — explicit schema-apply step
│   ├── seed.js                # npm run db:seed — admin account + demo inventory
│   └── models.js                # all prepared-statement queries, grouped by entity
├── middleware/
│   ├── auth.js             # requireCustomer / requireAdmin / exposeSessionToViews
│   └── upload.js            # multer config for car/spare image uploads
├── routes/
│   ├── customer.js           # public site + customer account + booking flow
│   └── admin.js                # admin login + dashboard + CRUD
├── views/                      # EJS templates, one per page
│   ├── partials/                  # header/footer/admin-header/admin-footer
│   └── admin/
└── public/                        # static assets: css/, js/, uploads/cars/, uploads/spares/
```

**Page structure pattern (customer views):** each EJS view opens with
`<%- include('partials/header', { pageTitle }) %>`, has its Tailwind-styled
`<main>` content, and closes with `<%- include('partials/footer') %>` —
directly analogous to the old `header.php` / `footer.php` include pattern.
Admin views use `partials/admin-header` / `partials/admin-footer` instead,
which render the admin nav and enforce nothing themselves — auth is enforced
by the `requireAdmin` middleware in `routes/admin.js`, applied to every route
below `/admin/login` and `/admin/logout`.

## UI / Styling

- **CSS framework:** Tailwind CSS via CDN (`<script src="https://cdn.tailwindcss.com">`) — no build step
- **Design system:** Dark theme — `bg-slate-950` page, `bg-slate-900` cards/nav, `orange-500` accent
- All form inputs use class pattern: `bg-slate-800 border border-slate-700 rounded-lg px-4 py-2.5 ... focus:ring-2 focus:ring-orange-500`

## SQL / Security

- **All DB queries are parameterized** via `better-sqlite3` prepared statements in `db/models.js` — never build SQL with string interpolation
- Integer IDs from route params are cast with `Number(...)` before use
- Admin passwords are bcrypt-hashed (`bcryptjs`). Customer "passwords" (vehicle registration numbers) are intentionally stored in plain text — see the comment above the `customers` table in `db/schema.sql` for why
- Every `/admin/*` route except `/admin/login` and `/admin/logout` goes through `requireAdmin`

## Key Flows

**Customer auth:** `email` + `reg_no` (vehicle registration number used as password) → checked against `customers` table
**Admin auth:** `uname` + `pass` → checked against `admins` table (bcrypt), session stores `req.session.admin = { id, username }`
**Booking:** a `bookings` row is inserted with `status = 'Pending'` for either a `car_id` or a `spare_id`; admin uses `/admin/requests` to Approve, Reject, or Delete
**Payment:** Transaction ID stored on the customer's latest pending booking via `POST /pay`

## Code Patterns

- Plain Express + EJS — no React/Next, no ORM, prepared statements only
- Error/success feedback uses view locals (`error`, `success`) rendered as styled Tailwind alert divs — no JavaScript `alert()` calls on the customer or admin pages (destructive admin actions use a small `confirm()` via `public/js/admin.js` instead)
- No automated tests — manual testing required

## Legacy PHP app (turbocharged/)

Kept for reference; not actively maintained. See git history / the file
headers there for how it worked. Do not add new features to it — make
changes in `server/` instead.

**Prerequisites:** PHP 7.4+, MySQL 5.5+.

```bash
mysql -u root < turbocharged/db/cars.sql
cd turbocharged
php -S localhost:8000
```

Admin: `http://localhost:8000/login.php` (default: `admin` / `admin`).
