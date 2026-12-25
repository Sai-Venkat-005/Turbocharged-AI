# Turbocharged support agent

The customer-support assistant behind the "Ask us" chat on the Turbocharged
site. It is a separate Python service (LangGraph + FastAPI, port 8100) that the
Express app in `server/` calls over HTTP. It never touches the app's database,
and browsers never reach it directly.

```
Browser ──cookie──▶ server/ /support/api/*   ──JWT, SSE───▶ support-agent :8100 ──▶ Claude Haiku 5.5
Admin   ──session─▶ server/ /admin/support   ──X-Agent-Key─▶      │                  (Anthropic API)
                    server/ /internal/agent/* ◀─service token──────┘
                    (bookings, cars, parts, help articles, tickets)
```

Built from the "Customer support AI agent with LangGraph" guide, adapted to
this app:

| Guide | Here |
|---|---|
| Order lookup | `get_my_bookings`, `get_booking_status`: service bookings and part orders, ownership-checked against the signed-in customer |
| (none) | `get_service_packages`: the three packages and their prices for a car model |
| (none) | `find_parts`: parts that fit a model, with variant notes ("diesel variants only") and order links |
| Help-center search | `search_help_center`: articles in `server/lib/help-center.js` |
| Escalation + `interrupt()` | Same graph; tickets live in the app's `support_tickets` table and staff reply at **/admin/support** |
| JWT issued by your app | The app uses cookie sessions, so `server/routes/support.js` proxies each chat request and signs a 5-minute token (`sub` = `c<customer id>` or `g<guest id>`) |
| React widget | Vanilla JS (`server/public/js/support-chat.js`), because the site has no build step |
| Postgres checkpointer | Postgres when `DATABASE_URL` is set, otherwise a SQLite file (`data/checkpoints.sqlite`), so chats survive restarts |
| Qwen3 on Ollama | Claude Haiku 5.5 (see [Model](#model)) |

## What it does

- **Anyone** can ask about service prices for their car, which parts fit it,
  how booking and payment work, the workshop's location and contact details,
  and which brands are serviced.
- **Logged-in customers** can also ask about their own bookings and part orders.
  Guests are asked to log in; the bot cannot look up a booking for a guest.
- **A person takes over** for refunds, cancellations, rescheduling, discounts,
  payment problems, complaints, or when the customer asks for one. The bot
  opens a ticket with a summary, the chat pauses, and staff reply from
  `/admin/support`. Ticking "close" on a reply hands the chat back to the bot.
  Guests are asked for a name and phone number before the handoff.
- The bot answers policy questions **only from the help articles**. Opening
  hours, cancellation/refund rules, warranty and pick-up/drop have no article
  yet, so those questions go to a person. Add an article to
  `server/lib/help-center.js` once the workshop confirms the policy.

## Layout

```
support-agent/
├── app/
│   ├── config.py      # settings from .env / environment
│   ├── state.py       # graph state: messages, customer_id, conversation_id, escalated
│   ├── backend.py     # HttpBackend (calls server/'s internal API) + MockBackend (tests, evals)
│   ├── tools.py       # the six tools the model can call
│   ├── graph.py       # system prompt, model, nodes and routing, human handoff
│   └── api.py         # FastAPI: auth, SSE streaming, history, staff endpoints, card masking
├── tests/             # pytest, scripted fake model, no LLM or network
├── evals/             # cases.jsonl + run_evals.py: score the real model
├── requirements.txt   # pinned versions
├── Dockerfile
└── .env.example
```

## Run it locally

Needs Python 3.10+ (3.13 tested) and an Anthropic API key. If you don't have
`uv`, install it with `python3 -m pip install --user uv`.

```bash
cd support-agent
uv venv --python 3.13 .venv && uv pip install --python .venv/bin/python -r requirements.txt
cp .env.example .env        # then fill in the key and the three shared secrets
.venv/bin/uvicorn app.api:app --port 8100
```

Then start `server/` (`npm start`) and open http://localhost:8000; the chat
button is at the bottom right.

### Settings

The three shared secrets must have the **same value** on both sides. Generate
each with `openssl rand -hex 32`.

| support-agent/.env | server/.env | Used for |
|---|---|---|
| `JWT_SECRET` | `SUPPORT_JWT_SECRET` | server/ signs a token per chat request; the agent verifies it |
| `APP_API_TOKEN` | `AGENT_API_TOKEN` | the agent's tools call server/'s internal API (empty = mock data) |
| `AGENT_CONSOLE_KEY` | `AGENT_CONSOLE_KEY` | /admin/support reads transcripts and posts staff replies |

Also set `SUPPORT_AGENT_URL=http://localhost:8100` in `server/.env` and restart
the Express app. The chat button and the admin Support page only appear when
it is set.

| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | none | Anthropic API key; never commit it |
| `LLM_MODEL` | `claude-haiku-5-5` | Claude model ID |
| `LLM_EFFORT` | `low` | `low` / `medium` / `high`; raise it if tool choice slips |
| `LLM_MAX_TOKENS` | `4096` | per call; thinking counts toward it |
| `CHECKPOINT_SQLITE_PATH` | `data/checkpoints.sqlite` | chat memory file; empty = in memory |
| `DATABASE_URL` | empty | Postgres for chat memory (production, several replicas) |
| `APP_API_BASE_URL` | `http://localhost:8000/internal/agent` | where server/'s internal API lives |
| `MAX_TOOL_ROUNDS` | `6` | caps tool calls per message |
| `CORS_ORIGINS` | empty | only if browsers call the agent directly (they don't by default) |

### Model

Claude Haiku 5.5 through the Anthropic API (`langchain-anthropic`), with
effort `low` and prompt caching on (top-level `cache_control`), so the fixed
prompt and earlier messages are billed at the cache-read rate. The model takes
no `temperature`: Haiku 5.5 rejects sampling parameters.

**Cost.** Billing is pay-as-you-go from credits in the Claude Console
(platform.claude.com), at $0.10 per million input tokens, $0.50 per million
output tokens and $0.01 per million cached tokens. A measured 5-message chat
cost about $0.001, so expect roughly $1–30 a month at 10–200 chats a day. Set a
monthly spend limit in the Console. Messages sent while a person has the chat
never reach the model and cost nothing.

**Why not a local model.** The guide's default is Qwen3 on Ollama. On the
development machine (8 GB M1), `qwen3:4b` took 15–80 s per reply and wrote its
reasoning into the replies, so it was dropped for Haiku (1–4 s per reply).

## Test

```bash
.venv/bin/python -m pytest -q          # 10 plumbing tests: scripted model, no LLM, free
.venv/bin/python -m evals.run_evals    # 18 cases on the real model (costs well under a cent)
.venv/bin/python -m evals.run_evals -k refund   # only cases whose question contains "refund"
```

Last eval run: **18/18 passed** on `claude-haiku-5-5`, effort `low`, 1–4 s per
case. The cases cover booking status and ownership, prices, parts and engine
variants, help questions, refusing to invent opening hours, handoffs, guests,
prompt injection, and card numbers. Every case also fails if the model's
reasoning leaks into the reply. Evals use mock data, so they don't depend on
the live catalog.

Grow `evals/cases.jsonl` from real chats: every bad answer becomes a case.
Re-run the evals after any prompt, tool or model change. `run_evals` exits 1
if any case fails or `ANTHROPIC_API_KEY` is missing.

### On GitHub Actions

`.github/workflows/support-agent-evals.yml` runs the tests and then the evals on
GitHub. It reads the key from the **`ANTHROPIC_API_KEY` repository secret**
(Settings → Secrets and variables → Actions), never from a file.

- Start it from the **Actions** tab → *Support agent evals* → **Run workflow**.
  Optionally type a filter (for example `refund`) to run only matching cases.
- It runs only when started by hand, so it never spends credits on its own,
  only people with write access can start it, and pull requests from forks
  never receive the secret.
- The PASS/FAIL table appears on the run's summary page. The job fails if any
  case fails.

## Security and guardrails

| Risk | Control | Where |
|---|---|---|
| Reading another customer's booking | `customer_id` comes from the verified token, injected into tools (the model can't choose it); ownership check on every lookup | `tools.py` |
| Opening another customer's chat | Thread id built server-side as `customer_id:conversation_id` | `api.py` |
| Forged or replayed chat requests | HS256 token with `aud` and a 5-minute expiry, signed by server/ per request; chat endpoints accept JSON only (CSRF-safe with the cookie) | `api.py`, `server/routes/support.js` |
| Card numbers typed into chat | 13–19-digit runs are replaced with `[card number removed]` before the model, the saved chat or the logs see them | `api.py` |
| Prompt injection | System prompt rule; tools only read, and the one write (a ticket) is low-risk | `graph.py` |
| Runaway tool loops and cost | `recursion_limit` from `MAX_TOOL_ROUNDS`; `max_tokens`; 20 messages a minute per chat | `api.py`, `graph.py`, `server/routes/support.js` |
| Oversized or malformed input | Pydantic limits: message 1–2,000 characters, ids by pattern | `api.py` |
| Fake staff replies | `X-Agent-Key` on the staff endpoints; only `/admin/support` (behind the admin login) holds it | `api.py` |
| Refunds, cancellations, changes | Not available to the bot; always handed to a person | `tools.py`, `graph.py` |

## API

| Method | Path | Caller |
|---|---|---|
| POST | `/v1/chat/stream` | server/ proxy (Bearer JWT). SSE events: `token`, `tool`, `handoff`, `done`, `error` |
| POST | `/v1/chat` | same, as one JSON reply |
| GET | `/v1/chat/{conversation_id}/history` | server/ proxy |
| GET | `/v1/agent/threads/{customer_id}/{conversation_id}` | admin console (`X-Agent-Key`): transcript and status |
| POST | `/v1/agent/threads/{customer_id}/{conversation_id}/reply` | admin console: `{reply, close}`. Resumes a waiting chat, or adds a follow-up while staff have it; 409 once it is back with the bot |
| GET | `/healthz` | load balancer |

Each chat turn logs one line: thread id, tools used, latency, and whether it
was escalated.

## Deploy notes

- `docker build -t turbocharged-support-agent .` (listens on 8100). Keep it off
  the public internet: only `server/` needs to reach it.
- The image runs one worker, which serves many chats at once. The default SQLite
  file allows only that: several workers starting together fail with "database is
  locked". Use Postgres (`DATABASE_URL`) for more than one replica or worker
  (`WEB_CONCURRENCY=2`).
- Put the API key and the three shared secrets in your platform's secret store,
  never in the image.
- If a proxy sits between the browser and `server/`, turn off response
  buffering for `/support/api/chat/stream` (nginx: `proxy_buffering off`) and
  allow an idle timeout of at least 60 s.

## Known limitations

- `server/` keeps sessions in memory, so restarting it logs everyone out and
  gives guests a new chat identity. A guest waiting for a staff reply would no
  longer see it (staff still see the ticket). Use a persistent session store
  before going live.
- Staff replies reach the customer by polling every 4 seconds, not by push.
- Chat memory grows with every message and nothing deletes old threads yet.
  Schedule a cleanup of threads older than your retention period.
- Help search is keyword-based. If it misses too often, move to embeddings; the
  tool's signature stays the same.
