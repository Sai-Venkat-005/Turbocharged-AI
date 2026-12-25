# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**Turbocharged** — A multi-brand car service platform for Turbocharged Car Care Center (NH-65, Abdullapurmet, Rangareddy, Telangana). Customers pick their car (brand → model), book a service package, and order spare parts that are mapped to the exact vehicles they fit; admins approve bookings and manage the vehicle and parts catalog. It must work well in both mobile and desktop browsers.

The app is built with Node.js/Express/SQLite (`server/`). It began as a PHP/MySQL app; that legacy code has been removed from the repo (it remains in git history before the decommission commit) — do not reintroduce it.

## Running the Project (server/)

**Prerequisites:** Node.js 18–24 (use 22, see `server/.nvmrc`). Node 25+ has no prebuilt `better-sqlite3` binary and the source build fails.

```bash
cd server
npm install
cp .env.example .env
npm run setup      # creates & seeds the SQLite database
npm start

npm run db:reset   # delete the local DB and re-seed (needed after schema changes)
```

- Customer portal: `http://localhost:8000/`
- Admin: `http://localhost:8000/admin/login` (default: `admin` / `admin`, set in `.env`)

Full architecture, directory layout, and the list of deliberate behavior
changes vs. the original PHP version are documented in `server/README.md` — read that
first before making changes here.

## Support assistant (support-agent/)

`support-agent/` is a separate Python 3.13 service (LangGraph + FastAPI, port
8100) that powers the "Ask us" chat widget. See `support-agent/README.md`.

```bash
cd support-agent
.venv/bin/uvicorn app.api:app --port 8100   # needs ANTHROPIC_API_KEY in .env (Claude Haiku 5.5)
.venv/bin/python -m pytest -q               # plumbing tests, no LLM
.venv/bin/python -m evals.run_evals         # score the real model
```

- It never touches the SQLite DB: its tools call `server/routes/agent-api.js`
  (`/internal/agent/*`, Bearer `AGENT_API_TOKEN`).
- Customers reach it only through `server/routes/support.js` (`/support/api/*`),
  which signs a 5-minute HS256 JWT from the session (`sub` = `c<customer id>` or
  `g<guest id>`) and proxies the SSE stream.
- Handoffs create `support_tickets` rows; staff answer at `/admin/support`
  (the app calls the agent with `X-Agent-Key`).
- Help articles the bot may quote live in `server/lib/help-center.js`. Only
  add facts the workshop has confirmed; topics without an article are escalated.
- Model: Claude Haiku 5.5 (`LLM_MODEL`, effort `low`, prompt caching on), key in
  `support-agent/.env` as `ANTHROPIC_API_KEY`. Haiku 5.5 rejects `temperature`,
  so don't add sampling parameters. Local Ollama models were tried and removed
  (too slow on the 8 GB dev Mac, and they leaked reasoning into replies).
- After changing the prompt, a tool or the model, run the evals and add a case
  to `evals/cases.jsonl` for any bad answer found. They can also run on GitHub:
  `.github/workflows/support-agent-evals.yml` (manual trigger only, key from
  the `ANTHROPIC_API_KEY` repository secret). Keep any workflow that uses the
  secret off `pull_request_target` and off automatic triggers.
- The widget, `/admin/support` and the internal API are off unless
  `SUPPORT_AGENT_URL` + `SUPPORT_JWT_SECRET` (+ `AGENT_API_TOKEN`) are set in
  `server/.env`; the secrets must match `support-agent/.env`.

## Owner insights agent (ops-agent/)

`ops-agent/` is a learning/demo LangGraph agent for Databricks (Agent Bricks CLI,
Databricks Apps). It is not connected to `server/`. See `ops-agent/README.md`.

```bash
cd ops-agent && source .venv/bin/activate   # sign-in needs the databricks CLI, which is in .venv/bin
python -m pytest -q                         # offline tests on the sample CSVs
python -m evals.run_evals                   # real model on Databricks, uses quota
```

- Bookings and customers in `data/sample/` are invented (`data/generate.py`, fixed
  seed); only the catalog is real. Never load real customer details into it.
- The model never writes SQL: it chooses from the lists in `agent/metrics.py`,
  which builds parameterized queries that must run on both Databricks SQL and SQLite.
- Tools are read-only. A tool that changes something must be added to
  `REQUIRE_APPROVAL` in `agent/agent.py`.
- `runtime/` and `ui/` come from the Databricks template; keep edits there small.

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
│   ├── schema.sql          # SQLite schema (admins, customers, brands, cars, spares, spare_fitments, bookings, messages, support_tickets)
│   ├── db.js                # connection; applies schema.sql on every boot, refuses a pre-v2 DB file
│   ├── migrate.js / reset.js  # npm run db:migrate / db:reset
│   ├── seed.js                # npm run db:seed — admin account + catalog
│   ├── models.js              # all prepared-statement queries, grouped by entity
│   └── catalog/
│       ├── vehicles.js        # brands, models, engine families, platforms, body shells, sales ranks
│       ├── parts.js           # generates parts + fitments from vehicles.js
│       ├── fetch-images.js    # npm run catalog:images — Wikimedia Commons photos + credits
│       └── image-credits.json # per-car photo record: Wikimedia attribution, or `source: own`
├── lib/catalog.js          # service packages, part categories, formatting helpers
├── lib/help-center.js      # help articles the support assistant answers from
├── lib/support-agent.js    # JWT signing, chat identity, staff-console calls
├── middleware/
│   ├── auth.js             # requireCustomer / requireAdmin / exposeSessionToViews
│   └── upload.js            # multer config for car/spare image uploads
├── routes/
│   ├── customer.js           # public site + customer account + booking flow
│   ├── admin.js                # admin login + dashboard + CRUD + /admin/support
│   ├── support.js              # /support/api/*: chat proxy to support-agent (JWT + SSE)
│   └── agent-api.js            # /internal/agent/*: JSON API the agent's tools call
├── views/                      # EJS templates, one per page
│   ├── partials/                  # head (design system), header/footer, admin-header/footer, icon, car-card, …
│   └── admin/
└── public/                        # static assets: css/, js/, uploads/cars/, uploads/spares/
```

**Page structure pattern (customer views):** each EJS view opens with
`<%- include('partials/header', { pageTitle }) %>`, has its Tailwind-styled
`<main>` content, and closes with `<%- include('partials/footer') %>`.
Admin views use `partials/admin-header` / `partials/admin-footer` instead,
which render the admin nav and enforce nothing themselves — auth is enforced
by the `requireAdmin` middleware in `routes/admin.js`, applied to every route
below `/admin/login` and `/admin/logout`.

## UI / Styling

- **CSS framework:** Tailwind CSS via CDN (Play CDN) — no build step
- **Design system lives in `views/partials/head.ejs`**: Tailwind config (Geist / Geist Mono fonts, `ink-*` near-black surfaces, `accent` orange `#ff6a2b`) and component classes defined once with `@apply` in a `<style type="text/tailwindcss">` block. Use them instead of long utility strings:
  `.btn-primary` `.btn-secondary` `.btn-ghost` `.btn-danger` (+ `.btn-sm` / `.btn-lg`), `.input` `.select` `.label`, `.card` `.card-hover`, `.chip` `.chip-active`, `.tag`, `.spec`, `.eyebrow`, `.alert-error` `.alert-success`, `.status-Pending|Approved|Rejected`, `.container-x`
- **Light / dark theme:** dark by default; `partials/theme-toggle.ejs` switches and remembers it (localStorage, script in `head.ejs`). Theme-aware colours (`white`, `zinc-*`, `ink-*`, `accent-300/400`, pale `red/emerald/amber/sky`) are CSS variables that flip under `html.light`, so plain utilities like `text-white` / `bg-ink-900` adapt automatically. Use `text-snow` for text that must stay white (on accent fills), and wrap photos or other always-dark surfaces in `.on-dark`.
- Brand assets: `public/img/logo-mark.png` (logo icon, also the favicon) and `public/img/hero.webp` (home hero visual)
- Icons: `include('partials/icon', { name, cls })` (inline SVG line icons) — no emoji in the UI
- Mobile-first: bottom tab bar on small screens (in `partials/footer.ejs`), horizontal scroll rows, 2-column car grid on phones
- Every page works without JS; `public/js/main.js` only enhances (brand → model finder, instant filters on `/cars`, package price sync). The support chat widget (`public/js/support-chat.js`) is JS-only; without JS customers still have `/message` and `/contact`
- Static files are cached for 7 days. A script that changes between deploys must be included as `src="/js/x.js?v=<%= assetVersion %>"` (`app.locals.assetVersion` changes on every restart), as `support-chat.js` is

## Catalog & fitment

- Vehicle data is in `db/catalog/vehicles.js`. Popular ranks come from public H1 2026 India sales data; `trending: true` marks new launches / fastest growers.
- Car photos are the workshop's own images (1600×1000 JPEGs at `public/uploads/cars/<slug>.jpg`, marked `"source": "own"` in `image-credits.json`, shown without a credit line) or, where none exists, Wikimedia Commons photos from `npm run catalog:images`, credited on the car page. `catalog:images` never touches `own` entries. Do not copy photos or listings from car or parts portals (CarDekho, Boodmo, …): they are not licensed for reuse.
- Parts are generated in `db/catalog/parts.js`: engine consumables are shared by engine family, brakes/filters by platform, glass/mirrors by body shell (badge-twins only), lamps/bumpers are model-specific. A part may only be ordered for a vehicle in its `spare_fitments`.
- Seed prices are indicative and OEM part numbers are blank on purpose; admins edit them.

## SQL / Security

- **All DB queries are parameterized** via `better-sqlite3` prepared statements in `db/models.js` — never build SQL with string interpolation
- Integer IDs from route params are cast with `Number(...)` before use
- Admin passwords are bcrypt-hashed (`bcryptjs`). Customer "passwords" (vehicle registration numbers) are intentionally stored in plain text — see the comment above the `customers` table in `db/schema.sql` for why
- Every `/admin/*` route except `/admin/login` and `/admin/logout` goes through `requireAdmin`

## Key Flows

**Customer auth:** `email` + `reg_no` (vehicle registration number used as password, compared case-insensitively; stored upper-case) → checked against `customers` table
**Admin auth:** `uname` + `pass` → checked against `admins` table (bcrypt), session stores `req.session.admin = { id, username }`
**Booking:** a `bookings` row is inserted with `status = 'Pending'` and `kind` = `service` (car + package + amount, from `/cars/:slug`) or `spare` (part + the customer's vehicle, which must be in the part's fitment, from `/spares/:id`); admin uses `/admin/requests` to Approve, Reject, or Delete
**Payment:** Transaction ID stored on the customer's latest pending booking via `POST /pay`
**Support chat:** widget → `/support/api/chat/stream` → support-agent; on escalation a `support_tickets` row is opened and the chat pauses until staff reply (or close) at `/admin/support/:id`

## Code Patterns

- Plain Express + EJS — no React/Next, no ORM, prepared statements only
- Error/success feedback uses view locals (`error`, `success`) rendered as styled Tailwind alert divs — no JavaScript `alert()` calls on the customer or admin pages (destructive admin actions use a small `confirm()` via `public/js/admin.js` instead)
- No automated tests for `server/` — manual testing required (`support-agent/` has pytest tests and model evals)
