"""The metrics and tools, on the sample CSVs in SQLite. No workspace, no model."""
import csv
import json
from datetime import date
from pathlib import Path
from types import SimpleNamespace

import pytest
from agent import metrics
from agent.tools import all_tools
from agent.warehouse import DatabricksWarehouse, LocalWarehouse, QueryError, get_warehouse
from databricks.sdk.service.sql import StatementState
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage
from langchain_core.outputs import ChatGeneration, ChatResult

ROWS = list(csv.DictReader(open(Path(__file__).parent.parent / "data/sample/bookings.csv")))
VEHICLES = {r["vehicle_id"]: r for r in csv.DictReader(open(Path(__file__).parent.parent / "data/sample/vehicles.csv"))}


@pytest.fixture
def db(monkeypatch):
    monkeypatch.setenv("INSIGHTS_DATA", "local")
    get_warehouse.cache_clear()
    yield get_warehouse()
    get_warehouse.cache_clear()


def run_tool(name, **args):
    return json.loads(next(t for t in all_tools() if t.name == name).invoke(args))


def test_totals_match_the_csv(db):
    got = metrics.totals(db)
    approved = [int(r["amount"]) for r in ROWS if r["status"] == "Approved"]
    assert got["bookings"] == len(ROWS)
    assert got["approved"] == len(approved)
    assert got["approved_value_inr"] == sum(approved)
    assert got["approved"] + got["rejected"] + got["pending"] == got["bookings"]


def test_brand_breakdown_matches_the_csv(db):
    want = {}
    for r in ROWS:
        if r["status"] == "Approved" and "2026-07-01" <= r["booked_on"] <= "2026-07-31":
            brand = VEHICLES[r["vehicle_id"]]["brand"]
            want[brand] = want.get(brand, 0) + int(r["amount"])
    out = run_tool("booking_breakdown", group_by="brand", start_date="2026-07-01", end_date="2026-07-31",
                   sort_by="approved_value_inr", limit=50)
    assert {r["brand"]: r["approved_value_inr"] for r in out["rows"] if r["approved"]} == want
    values = [r["approved_value_inr"] for r in out["rows"]]
    assert values == sorted(values, reverse=True)


@pytest.mark.parametrize("group", metrics.GROUPS)
def test_every_group_works(db, group):
    out = metrics.breakdown(db, group, limit=50)
    assert out["rows"]
    if group not in ("package", "part_name", "part_category"):
        assert out["groups_total"] > 50 or sum(r["bookings"] for r in out["rows"]) == len(ROWS)


def test_months_are_in_date_order(db):
    months = [r["month"] for r in run_tool("booking_breakdown", group_by="month", limit=50)["rows"]]
    assert months == sorted(months) and len(months) == 12


def test_truncated_lists_say_so(db):
    out = run_tool("booking_breakdown", group_by="vehicle", limit=3)
    assert out["groups_shown"] == 3 < out["groups_total"]


def test_compare_does_the_arithmetic(db):
    out = run_tool("compare_periods", a_start="2026-06-01", a_end="2026-06-30", b_start="2026-07-01", b_end="2026-07-30")
    a, b = out["period_a"]["bookings"], out["period_b"]["bookings"]
    assert out["change_a_to_b"]["bookings"] == {"difference": b - a, "percent": round(100 * (b - a) / a, 1)}
    assert "warning" not in out


def test_compare_warns_about_unequal_periods(db):
    out = run_tool("compare_periods", a_start="2026-11-01", a_end="2026-11-30", b_start="2026-12-01", b_end="2026-12-20")
    assert "different lengths" in out["warning"]


def test_empty_period_is_zero_not_an_error(db):
    out = run_tool("compare_periods", a_start="2025-01-01", a_end="2025-01-31", b_start="2026-01-01", b_end="2026-01-31")
    assert out["period_a"]["bookings"] == 0 and out["period_a"]["approved_value_inr"] == 0
    assert out["change_a_to_b"]["bookings"]["percent"] is None


def test_pending_is_oldest_first(db):
    out = run_tool("pending_requests", limit=50)
    assert out["pending_total"] == sum(r["status"] == "Pending" for r in ROWS)
    waits = [r["days_waiting"] for r in out["oldest_first"]]
    assert waits == sorted(waits, reverse=True) and min(waits) >= 0
    assert all(r["item"] for r in out["oldest_first"])


def test_misspelt_brand_is_reported_with_the_real_ones(db):
    out = run_tool("booking_breakdown", group_by="month", brand="Hyundia")
    assert "Hyundia" in out["error"] and "Hyundai" in out["error"]


def test_filter_text_cannot_become_sql(db):
    out = run_tool("booking_breakdown", group_by="month", brand="x' OR '1'='1")
    assert "error" in out
    with pytest.raises(metrics.BadRequest):
        metrics.breakdown(db, "month; DROP TABLE bookings")
    with pytest.raises(metrics.BadRequest):
        metrics.totals(db, {"1=1 OR brand": "Kia"})


def test_local_copy_is_read_only(db):
    with pytest.raises(Exception, match="readonly"):
        db.query("DELETE FROM bookings")


# ---- Databricks client, with the API faked ----

def _response(state, columns=(), rows=None, error=None):
    cols = [SimpleNamespace(name=n, type_name=SimpleNamespace(value=t)) for n, t in columns]
    return SimpleNamespace(statement_id="s1", status=SimpleNamespace(state=state, error=error),
                           manifest=SimpleNamespace(schema=SimpleNamespace(columns=cols)),
                           result=SimpleNamespace(data_array=rows))


def _fake(first, *later):
    sent, queue = {}, list(later)
    api = SimpleNamespace(execute_statement=lambda **kw: sent.update(kw) or first,
                          get_statement=lambda _id: queue.pop(0), cancel_execution=lambda _id: None)
    return DatabricksWarehouse(SimpleNamespace(statement_execution=api), "wh1"), sent


def test_databricks_waits_then_parses_types_and_binds_values(monkeypatch):
    monkeypatch.setattr("agent.warehouse.time.sleep", lambda _s: None)
    done = _response(StatementState.SUCCEEDED, [("brand", "STRING"), ("n", "LONG"), ("pct", "DECIMAL")], [["Kia", "7", "4.5"], ["MG", "1", None]])
    db, sent = _fake(_response(StatementState.PENDING), done)
    rows = db.query("SELECT :brand", {"brand": "Kia", "start_date": date(2026, 7, 1), "n": 3})
    assert rows == [{"brand": "Kia", "n": 7, "pct": 4.5}, {"brand": "MG", "n": 1, "pct": None}]
    assert [(p.name, p.value, p.type) for p in sent["parameters"]] == [
        ("brand", "Kia", "STRING"), ("start_date", "2026-07-01", "DATE"), ("n", "3", "INT")]


def test_databricks_failure_becomes_a_clear_error():
    db, _ = _fake(_response(StatementState.FAILED, error=SimpleNamespace(message="TABLE_OR_VIEW_NOT_FOUND")))
    with pytest.raises(QueryError, match="NOT_FOUND"):
        db.query("SELECT 1")


def test_loader_covers_every_table(monkeypatch):
    from setup.load_data import statements
    sql = statements("workspace.turbocharged_demo", "sample_files")
    assert sum(s.startswith("CREATE OR REPLACE TABLE") for s in sql) == 3
    assert "workspace.turbocharged_demo.bookings b" in sql[-1] and "{" not in "".join(sql)
    assert "customer\\'s" in "".join(sql).lower()


# ---- the whole graph, with a scripted model ----

class ScriptedModel(BaseChatModel):
    replies: list
    seen: list = []

    @property
    def _llm_type(self):
        return "scripted"

    def bind_tools(self, tools, **kwargs):
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):
        self.seen.append(messages)
        return ChatResult(generations=[ChatGeneration(message=self.replies[len(self.seen) - 1])])


async def test_agent_calls_a_tool_and_answers(db, monkeypatch):
    import agent.agent as module
    model = ScriptedModel(seen=[], replies=[
        AIMessage("", tool_calls=[{"name": "pending_requests", "args": {"limit": 2}, "id": "c1"}]),
        AIMessage("There are 19 pending requests.")])
    monkeypatch.setattr(module, "_RoutedChatDatabricks", lambda **kw: model)
    monkeypatch.setattr(module, "_app_workspace_client", lambda: None)
    events = [e async for e in module.run_agent({"messages": [{"role": "user", "content": "What is waiting?"}]},
                                                session_id="t1")]
    assert events
    system, tool_result = model.seen[0][0], model.seen[1][-1]
    assert "Turbocharged" in system.text
    assert json.loads(tool_result.text)["pending_total"] == 19


@pytest.mark.parametrize("empty_replies, answer", [(1, "Hello"), (9, "did not answer")])
async def test_empty_model_replies_are_retried(db, monkeypatch, empty_replies, answer):
    import agent.agent as module

    class Flaky(ScriptedModel):
        def _generate(self, messages, stop=None, run_manager=None, **kwargs):
            self.seen.append(messages)
            empty = len(self.seen) <= empty_replies
            return ChatResult(generations=[] if empty else [ChatGeneration(message=AIMessage("Hello"))])

    model = Flaky(seen=[], replies=[])
    monkeypatch.setattr(module, "_RoutedChatDatabricks", lambda **kw: model)
    monkeypatch.setattr(module, "_app_workspace_client", lambda: None)
    events = [e async for e in module.run_agent({"messages": [{"role": "user", "content": "hi"}]},
                                                session_id=f"retry-{empty_replies}")]
    assert answer in str(events[-1])
    assert len(model.seen) == min(empty_replies + 1, 3)
