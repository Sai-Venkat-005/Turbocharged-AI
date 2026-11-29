# ⚡ TURBOCHARGED

A web platform for car service management at **Turbocharged Car Care Center**, NH-65, Abdullapurmet, Rangareddy, Telangana.

Customers browse service packages and spare parts, book online, submit a payment transaction ID, and track approval status. Admins approve or reject bookings, read customer messages, and manage the vehicle and spare-part inventory from a separate panel.

The app was first built in PHP/MySQL (`turbocharged/`) and has been rewritten in **Node.js / Express / SQLite** (`server/`), which is now the primary, actively developed app. The PHP version stays in the repo for reference only.

---

## Repository Layout

| Path | What it is |
|------|-----------|
| `server/` | **Primary app**: Node.js + Express + EJS + SQLite. See [`server/README.md`](server/README.md) |
| `website/` | Standalone static landing page (HTML + Tailwind CDN + vanilla JS). Its booking form only validates and shows a confirmation; it is not connected to `server/` |
| `turbocharged/` | Legacy PHP + MySQL app, kept for reference only. No new features go here |
| `CLAUDE.md` | Guidance for Claude Code when working in this repo |

---

## Tech Stack (server/)

| Layer | Technology |
|-------|-----------|
| Backend | Node.js 18+, Express 4 |
| Views | EJS templates (server-rendered) |
| Database | SQLite via `better-sqlite3` (prepared statements only, no ORM) |
| Auth | `express-session`; admin passwords hashed with `bcryptjs` |
| Uploads | `multer` for car and spare-part images |
| Frontend | Tailwind CSS (CDN), vanilla JS |

No build step.

---

## Setup

**Prerequisites:** Node.js 18+.

```bash
cd server
npm install
cp .env.example .env      # adjust SESSION_SECRET etc. if needed
npm run setup             # creates the SQLite DB and seeds it
npm start
```

| URL | Purpose |
|-----|---------|
| `http://localhost:8000/` | Customer portal |
| `http://localhost:8000/admin/login` | Admin panel login |

**Default admin credentials:** `admin` / `admin` (set by `SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD` in `.env`).

### npm scripts

| Script | What it does |
|--------|-------------|
| `npm start` | Start the server |
| `npm run dev` | Start with auto-restart on file changes (Node's built-in `--watch`) |
| `npm run setup` | `db:migrate` + `db:seed` |
| `npm run db:migrate` | Apply `db/schema.sql` |
| `npm run db:seed` | Create the admin account plus demo inventory (19 service packages, 7 spare parts). Skips tables that already have rows |

### Environment variables (`server/.env`)

| Variable | Default | Purpose |
|----------|---------|---------|
| `PORT` | `8000` | HTTP port |
| `SESSION_SECRET` | n/a | Session cookie signing secret; change it |
| `DB_FILE` | `./data/turbocharged.db` | SQLite database file |
| `SEED_ADMIN_USERNAME` | `admin` | First admin account (seed only) |
| `SEED_ADMIN_PASSWORD` | `admin` | First admin password (seed only, bcrypt-hashed) |

### Static landing page (website/)

No setup needed. Open `website/index.html` in a browser, or serve the folder with any static file server.

---

## Customer Flow

1. Browse service packages at `/`, or spare parts at `/spares`
2. Pick one at `/services/:id` or `/spares/:id`, then fill in your details (or log in) and book. A `Pending` booking is created
3. Submit the payment transaction ID at `/pay`. It is stored on your latest pending booking
4. See the confirmation at `/booking/submitted`
5. Log in at `/account` (email + vehicle registration number) and track the booking at `/status`. Both service and spare-part bookings are shown
6. Contact the team at `/message`, or find details at `/contact`

New customers can also register at `/account/signup`.

## Admin Flow

1. Log in at `/admin/login`. Every other `/admin/*` route requires an admin session
2. **Dashboard** (`/admin`): overview
3. **Service Requests** (`/admin/requests`): Approve, Reject, or Delete bookings
4. **Vehicles** (`/admin/vehicles`): add service packages with an image upload, or delete them
5. **Spare Parts** (`/admin/spares`): add spare parts with an image upload, or delete them
6. **Messages** (`/admin/messages`): read and delete customer messages
7. Log out at `/admin/logout`

Destructive admin actions ask for confirmation first (`public/js/admin.js`).

---

## Project Structure (server/)

```
server/
├── server.js             # Express app entry point, middleware wiring
├── config.js             # env var loading (.env)
├── db/
│   ├── schema.sql        # SQLite schema
│   ├── db.js             # connection; applies schema.sql on every boot
│   ├── migrate.js        # npm run db:migrate
│   ├── seed.js           # npm run db:seed: admin account + demo inventory
│   └── models.js         # all prepared-statement queries, grouped by entity
├── middleware/
│   ├── auth.js           # requireCustomer / requireAdmin / exposeSessionToViews
│   └── upload.js         # multer config for car/spare image uploads
├── routes/
│   ├── customer.js       # public site + customer account + booking flow
│   └── admin.js          # admin login + dashboard + CRUD
├── views/                # EJS templates, one per page
│   ├── partials/         # header/footer/admin-header/admin-footer
│   └── admin/
└── public/               # css/, js/, uploads/cars/, uploads/spares/
```

Customer views open with `<%- include('partials/header', { pageTitle }) %>` and close with `<%- include('partials/footer') %>`. Admin views use `partials/admin-header` / `partials/admin-footer`. Auth is enforced by the `requireAdmin` middleware, not by the partials.

---

## Database Schema (SQLite)

| Table | Key Columns |
|-------|-------------|
| `admins` | `id`, `username` (unique), `password_hash` |
| `customers` | `id`, `full_name`, `email` (unique), `reg_no`, `phone`, `gender`, `location` |
| `cars` | `id`, `car_name`, `car_type`, `image`, `hire_cost`, `capacity`, `status` (`Available` / `Unavailable`) |
| `spares` | `id`, `car_name`, `spare_type`, `image`, `spare_cost`, `status` (`Available` / `Unavailable`) |
| `bookings` | `id`, `customer_id`, `car_id` *or* `spare_id` (exactly one is set), `status` (`Pending` / `Approved` / `Rejected`), `transaction_id` |
| `messages` | `id`, `customer_id`, `message`, `status` (`Unread` / `Read`) |

Every table has a `created_at` timestamp.

---

## Security Notes

- All DB queries are parameterized `better-sqlite3` prepared statements in `db/models.js`. SQL is never built with string interpolation
- Integer IDs from route params are cast with `Number(...)` before use
- Admin passwords are bcrypt-hashed. Customer "passwords" (vehicle registration numbers) are deliberately stored in plain text because they are printed on the number plate and are not secret. See the comment above `customers` in `db/schema.sql`
- Every `/admin/*` route except `/admin/login` and `/admin/logout` goes through `requireAdmin`

---

## Changes vs. the PHP App

The rewrite also fixes several gaps in the original:

- `email UNIQUE` on customers, so repeat guest bookings no longer create duplicate rows
- Spare-part bookings now appear on the customer status page
- New admin page for managing spare parts (`/admin/spares`)
- A working **Reject** action for bookings
- Every admin route requires login, and all queries are parameterized (the PHP delete endpoints were unauthenticated and open to SQL injection)
- Admin passwords are hashed
- Real image uploads for vehicles and spare parts

Full details are in [`server/README.md`](server/README.md).

## Known Limitations

- Sessions use the in-memory store, so logins are lost when the server restarts. Swap in a persistent store before deploying
- No automated tests. Test manually

---

## Legacy PHP App (turbocharged/)

Kept for reference only and not maintained. To run it you need PHP 7.4+ and MySQL 5.5+:

```bash
mysql -u root < turbocharged/db/cars.sql
cd turbocharged
php -S localhost:8000
```

Admin login: `http://localhost:8000/login.php` (`admin` / `admin`).
