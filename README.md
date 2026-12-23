# ⚡ TURBOCHARGED

A multi-brand car service website for **Turbocharged Car Care Center** (NH-65, Abdullapurmet, Rangareddy, Telangana), with an AI support assistant that answers customers from live workshop data and hands the chat to staff when a person is needed.

![The "Ask us" assistant on the Kia Seltos page, answering a service price and oil filter question from live catalog data](docs/images/support-chat.jpg)

*The "Ask us" assistant on a car page: the price and the diesel-only oil filter come from the live catalog, with links to book and order.*

## Quick start

Two processes: the web app (Node.js, port 8000) and the support assistant (Python, port 8100). The site works without the assistant; the chat button appears once both are running.

**1. Web app** (Node.js 18–24; 22 recommended):

```bash
cd server
npm install
cp .env.example .env
npm run setup        # creates and seeds the SQLite database
npm start            # http://localhost:8000 · admin: /admin/login (admin / admin)
```

**2. Support assistant** (Python 3.10+, an [Anthropic API key](https://platform.claude.com)), in a second terminal:

```bash
cd support-agent
python3 -m pip install --user uv        # if you don't have uv
uv venv --python 3.13 .venv
uv pip install --python .venv/bin/python -r requirements.txt
cp .env.example .env                    # then add ANTHROPIC_API_KEY
.venv/bin/uvicorn app.api:app --port 8100
```

**3. Connect them.** Generate three secrets with `openssl rand -hex 32` and put the same values on both sides, then restart the web app:

| `server/.env` | `support-agent/.env` |
|---|---|
| `SUPPORT_AGENT_URL=http://localhost:8100` | |
| `SUPPORT_JWT_SECRET=<secret 1>` | `JWT_SECRET=<secret 1>` |
| `AGENT_API_TOKEN=<secret 2>` | `APP_API_TOKEN=<secret 2>` |
| `AGENT_CONSOLE_KEY=<secret 3>` | `AGENT_CONSOLE_KEY=<secret 3>` |

Open http://localhost:8000 and click **Ask us** (bottom right). Handed-off chats appear at **/admin/support**. Full details: [Setup](#setup) below and [`support-agent/README.md`](support-agent/README.md).

## What it does

Customers pick their car (brand → model), book a service package, and order spare parts mapped to the exact vehicles they fit. They pay by UPI or bank transfer, submit the transaction ID, and track approval status. The AI support assistant ("Ask us") answers questions about prices, parts, bookings and payment, and hands the chat to a person when needed. Admins approve or reject bookings, answer handed-off chats, read customer messages, and manage the vehicle and parts catalog from a separate panel.

The app is built with **Node.js / Express / SQLite** (`server/`); the assistant is a separate **Python / LangGraph / FastAPI** service (`support-agent/`) using Claude Haiku 5.5. The app was originally PHP/MySQL; that legacy code has been removed from the repo (it is still in git history).

---

## Repository Layout

| Path | What it is |
|------|-----------|
| `server/` | **The app**: Node.js + Express + EJS + SQLite. See [`server/README.md`](server/README.md) |
| `support-agent/` | **The support assistant**: Python + LangGraph + FastAPI service behind the "Ask us" chat, using Claude Haiku 5.5. See [`support-agent/README.md`](support-agent/README.md) |
| `ops-agent/` | **The owner insights agent** (learning/demo, sample data): a LangGraph agent for Databricks that answers questions about bookings and parts. See [`ops-agent/README.md`](ops-agent/README.md) |
| `website/` | Standalone static landing page (HTML + Tailwind CDN + vanilla JS). Its booking form only validates and shows a confirmation; it is not connected to `server/` |
| `.github/workflows/` | `support-agent-evals.yml`: on-demand GitHub Actions run of the assistant's tests and model evals (uses the `ANTHROPIC_API_KEY` repository secret) |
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
| Support assistant | Separate Python 3.13 service (`support-agent/`): LangGraph, FastAPI, Claude Haiku 5.5 via the Anthropic API |

No build step for the web app.

---

## Setup

**Prerequisites:** Node.js 18–24 (use 22, see `server/.nvmrc`; Node 25+ can't build `better-sqlite3`).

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
| `npm run db:seed` | Create the admin account plus the catalog: 12 brands, 58 models, ~590 spare parts with ~760 vehicle fitments. Skips the catalog if vehicles already exist |
| `npm run db:reset` | Delete the local database and re-seed |

### Environment variables (`server/.env`)

| Variable | Default | Purpose |
|----------|---------|---------|
| `PORT` | `8000` | HTTP port |
| `SESSION_SECRET` | n/a | Session cookie signing secret; change it |
| `DB_FILE` | `./data/turbocharged.db` | SQLite database file |
| `SEED_ADMIN_USERNAME` | `admin` | First admin account (seed only) |
| `SEED_ADMIN_PASSWORD` | `admin` | First admin password (seed only, bcrypt-hashed) |
| `SUPPORT_AGENT_URL` | empty | Support assistant service, e.g. `http://localhost:8100`. Empty hides the chat widget and the admin Support page |
| `SUPPORT_JWT_SECRET` | empty | Signs a short-lived token per chat request; equals `JWT_SECRET` in `support-agent/.env` |
| `AGENT_API_TOKEN` | empty | Lets the assistant's tools call `/internal/agent/*`; equals `APP_API_TOKEN` in `support-agent/.env` |
| `AGENT_CONSOLE_KEY` | empty | Lets `/admin/support` read and answer chats; equals `AGENT_CONSOLE_KEY` in `support-agent/.env` |

### Support assistant (support-agent/)

Optional; the site works without it. Needs Python 3.10+ (3.13 tested) and an
Anthropic API key. Full setup, cost and tests are in
[`support-agent/README.md`](support-agent/README.md).

```bash
cd support-agent
uv venv --python 3.13 .venv && uv pip install --python .venv/bin/python -r requirements.txt
cp .env.example .env      # add ANTHROPIC_API_KEY and the three shared secrets
.venv/bin/uvicorn app.api:app --port 8100
```

Run it alongside `npm start` in `server/`, with the four `SUPPORT_*` / `AGENT_*`
variables set in `server/.env`. Cost is roughly $0.001 per customer message.

### Static landing page (website/)

No setup needed. Open `website/index.html` in a browser, or serve the folder with any static file server.

---

## Customer Flow

1. Find your car with the brand → model picker on `/`, or browse `/cars`. Find parts that fit it at `/spares?car=<model>`
2. On the car page (`/cars/:slug`) pick a service package (Essential, Comprehensive or Premium Care), or open a part (`/spares/:id`) and choose which of your vehicles it is for (only vehicles it fits are offered). Fill in your details (or log in) and book. A `Pending` booking is created
3. Submit the payment transaction ID at `/pay`. It is stored on your latest pending booking
4. See the confirmation at `/booking/submitted`
5. Log in at `/account` (email + vehicle registration number) and track the booking at `/status`. Both service and spare-part bookings are shown
6. Contact the team at `/message`, or find details at `/contact`
7. Or ask the assistant: **Ask us** (bottom right on every page) answers questions about prices, parts, payment and, once logged in, your bookings. Ask for a person at any time

New customers can also register at `/account/signup`.

## Admin Flow

1. Log in at `/admin/login`. Every other `/admin/*` route requires an admin session
2. **Dashboard** (`/admin`): overview
3. **Bookings** (`/admin/requests`): Approve, Reject, or Delete bookings
4. **Vehicles** (`/admin/vehicles`): add, edit, hide or delete models, upload photos, flag trending models
5. **Spare parts** (`/admin/spares`): add, edit or delete parts, set prices and part numbers, edit which vehicles each part fits
6. **Messages** (`/admin/messages`): read and delete customer messages
7. **Support** (`/admin/support`): chats the assistant handed to a person. Read the transcript and the assistant's summary, reply, and tick "close" to hand the chat back to the assistant. The dashboard shows a banner while chats are waiting
8. Log out at `/admin/logout`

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
│   ├── seed.js           # npm run db:seed: admin account + catalog
│   ├── models.js         # all prepared-statement queries, grouped by entity
│   └── catalog/          # vehicles.js, parts.js (fitment generation), car photo credits
├── lib/
│   ├── catalog.js        # service packages, part categories, formatting helpers
│   ├── help-center.js    # help articles the support assistant answers from
│   └── support-agent.js  # chat token signing, chat identity, staff-console calls
├── middleware/
│   ├── auth.js           # requireCustomer / requireAdmin / exposeSessionToViews
│   └── upload.js         # multer config for car/spare image uploads
├── routes/
│   ├── customer.js       # public site + customer account + booking flow
│   ├── admin.js          # admin login + dashboard + CRUD + /admin/support
│   ├── support.js        # /support/api/*: chat proxy to the assistant (SSE)
│   └── agent-api.js      # /internal/agent/*: JSON API for the assistant's tools
├── views/                # EJS templates, one per page
│   ├── partials/         # head (design system), header/footer, admin-header/footer, icon, …
│   └── admin/
└── public/               # css/, js/ (main.js, admin.js, support-chat.js), img/, uploads/
```

Customer views open with `<%- include('partials/header', { pageTitle }) %>` and close with `<%- include('partials/footer') %>`. Admin views use `partials/admin-header` / `partials/admin-footer`. Auth is enforced by the `requireAdmin` middleware, not by the partials.

---

## Database Schema (SQLite)

| Table | Key Columns |
|-------|-------------|
| `admins` | `id`, `username` (unique), `password_hash` |
| `customers` | `id`, `full_name`, `email` (unique), `reg_no`, `phone`, `gender`, `location` |
| `brands` | `id`, `name`, `slug`, `sort_order` |
| `cars` | `id`, `brand_id`, `model`, `slug`, `body_type`, `fuel_types`, `seats`, `engines`, `service_price`, sales rank fields, `is_trending`, `image`, `status` (`Available` / `Unavailable`) |
| `spares` | `id`, `name`, `category`, `description`, `part_number`, `image`, `spare_cost`, `status` |
| `spare_fitments` | `spare_id`, `car_id`, `note` (e.g. "diesel variants only"): which vehicles each part fits |
| `bookings` | `id`, `customer_id`, `kind` (`service` / `spare`), `car_id`, `spare_id`, `package`, `amount`, `status` (`Pending` / `Approved` / `Rejected`), `transaction_id` |
| `messages` | `id`, `customer_id`, `message`, `status` (`Unread` / `Read`) |
| `support_tickets` | `id`, `customer_ref`, `customer_id`, `conversation_id`, `reason`, `summary`, `status` (`Open` / `Closed`), `idempotency_key`: chats the assistant handed to a person |

Every table has a `created_at` timestamp.

---

## Security Notes

- All DB queries are parameterized `better-sqlite3` prepared statements in `db/models.js`. SQL is never built with string interpolation
- Integer IDs from route params are cast with `Number(...)` before use
- Admin passwords are bcrypt-hashed. Customer "passwords" (vehicle registration numbers) are deliberately stored in plain text because they are printed on the number plate and are not secret. See the comment above `customers` in `db/schema.sql`
- Every `/admin/*` route except `/admin/login` and `/admin/logout` goes through `requireAdmin`
- The support assistant never touches the database: it uses `/internal/agent/*`, which requires `AGENT_API_TOKEN`. Customers reach the assistant only through `/support/api/*`, which signs a 5-minute token from the session; the assistant checks that every booking it shows belongs to that customer. Card numbers typed into the chat are masked before they reach the model. See [`support-agent/README.md`](support-agent/README.md#security-and-guardrails)

---

## Changes vs. the Original PHP App

The Node.js rewrite also fixed several gaps in the original:

- `email UNIQUE` on customers, so repeat guest bookings no longer create duplicate rows
- Spare-part bookings now appear on the customer status page
- New admin page for managing spare parts (`/admin/spares`)
- A working **Reject** action for bookings
- Every admin route requires login, and all queries are parameterized (the PHP delete endpoints were unauthenticated and open to SQL injection)
- Admin passwords are hashed
- Real image uploads for vehicles and spare parts

Full details are in [`server/README.md`](server/README.md).

## Known Limitations

- Sessions use the in-memory store, so logins are lost when the server restarts. This also gives guests a new chat identity in the support assistant. Swap in a persistent store before deploying
- No automated tests for `server/`. Test manually. `support-agent/` has pytest tests and model evals
- The support assistant's help articles (`server/lib/help-center.js`) don't yet cover opening hours, cancellations/refunds or warranty, so it hands those questions to a person

