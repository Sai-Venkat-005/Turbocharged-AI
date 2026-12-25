# Owner insights agent (Databricks)

A chat assistant for the workshop owner: "Which brands bring the most value?",
"How does this month compare with last month?", "What is waiting for approval?"
It is separate from the web app and from the customer chat in `support-agent/`.

This is a learning and demo project. **The bookings and customers are invented**;
only the car and parts catalog is real. No personal details are stored.

```
Browser ─▶ Databricks App: chat page + LangGraph agent ─▶ GPT-OSS 120B (Databricks model serving)
                                   │
                                   └─ tools ─▶ SQL warehouse ─▶ booking_facts view (Unity Catalog)
```

## How it works

- **Four read-only tools** (`agent/tools/insights.py`): overall totals, a breakdown by
  month/brand/vehicle/package/part/area, a comparison of two periods, and pending requests.
- **The model never writes SQL.** It picks a metric, a grouping and filters from fixed lists;
  `agent/metrics.py` builds the query and binds the values as parameters. "Approved value"
  therefore means the same thing in every answer, and percentages are calculated in code.
- **A misspelt brand gives an error listing the real ones**, not "no bookings".
- **Least privilege:** the deployed app may only `SELECT` from the demo schema.
- "Approved value" is not confirmed payment, and there is no cost data, so the agent
  is told not to talk about profit.

## Layout

```
ops-agent/
├── agent/
│   ├── agent.py            # system prompt, model, graph (from the Databricks template)
│   ├── metrics.py          # metric definitions and query building
│   ├── warehouse.py        # Databricks SQL warehouse client + local SQLite copy
│   └── tools/insights.py   # the four tools
├── data/
│   ├── generate.py         # makes the sample CSVs (fixed seed)
│   ├── schema.py           # tables, column descriptions, booking_facts view
│   └── sample/*.csv
├── setup/
│   ├── load_data.py        # creates the schema and loads the CSVs
│   └── grant_access.py     # lets the deployed app read them
├── evals/run_evals.py      # asks the real model, checks answers against the data
├── tests/                  # no workspace or model needed
├── runtime/, ui/           # server and chat page (from the Databricks template)
└── agent.toml, app.yaml    # deployment settings
```

## Set up

Needs Python 3.11+ (3.13 tested), the [Databricks CLI](https://docs.databricks.com/aws/en/dev-tools/cli/install)
and a workspace with Databricks Apps and a SQL warehouse. The CLI must be on your PATH: on this Mac it is
in `.venv/bin`, so activate the environment first in every new terminal.

```bash
cd ops-agent
python3.13 -m venv .venv
.venv/bin/pip install uv
.venv/bin/uv sync
source .venv/bin/activate            # puts agentbricks and uv on your PATH

databricks auth login --host https://<your-workspace-url> --profile turbocharged
agentbricks login --profile turbocharged

cp .env.example .env
python -m setup.load_data            # prints the warehouse id: put it in .env and app.yaml
```

**Run it locally** (the page is on this Mac, the model and data on Databricks):

```bash
agentbricks dev --app-port 8200      # http://localhost:8200 (the web app uses 8000)
```

**Deploy it:**

```bash
agentbricks deploy
python -m setup.grant_access         # once, after the first deploy
```

**Before and after a demo** (a running app uses quota even when nobody is using it):

```bash
agentbricks deployments start agent-bricks-turbo-insights
agentbricks deployments get agent-bricks-turbo-insights      # status and URL
agentbricks deployments stop agent-bricks-turbo-insights
```

Every question to the deployed app is traced: in Databricks, open **Experiments** and choose
`/Shared/agentbricks_traces/turbo-insights` to see each model call, tool call and timing.

**Remove everything:** `agentbricks deployments delete agent-bricks-turbo-insights`, then drop the
`workspace.turbocharged_demo` schema in Catalog Explorer.

## Test

```bash
python -m pytest -q                  # free, offline
python -m evals.run_evals            # calls the real model on Databricks; uses some of your quota
```

Run the evals after changing the prompt, a tool or the model. A small open model does not answer the
same way every time, so run them more than once. They check the figures, not every remark around them.

## Notes

- **Model:** GPT-OSS 120B, an open model hosted by Databricks. The demo workspace offers no Claude
  models (checked 2026-12-23). Change it with `INSIGHTS_MODEL`; it must be on Databricks'
  [function-calling list](https://docs.databricks.com/aws/en/machine-learning/model-serving/function-calling).
- **Free Edition** is for non-commercial use, stops apps after 24 hours
  (`agentbricks deployments start agent-bricks-turbo-insights` restarts it), and has daily limits.
- **Security scan:** Databricks reports 12 "SQL built with an f-string" findings on deploy (reviewed
  2026-12-24, no real injection found). Only fixed names from `agent/metrics.py` and `data/schema.py`, and the checked
  catalog/schema setting, go into the SQL text; values are bound as parameters, and
  `tests/test_insights.py` tries an injection. Review new findings instead of assuming they are the same.
- No memory or session store is used, so a chat is lost when the app restarts.
- The Agent Bricks CLI is in beta, so its version is pinned in `pyproject.toml`. `agentbricks deploy` does not
  upload `uv.lock`, so the deployed app picks its own versions of the other packages.
