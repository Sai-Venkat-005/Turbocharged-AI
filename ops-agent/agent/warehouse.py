"""Runs the agent's read-only queries.

- Databricks (default): a SQL warehouse, through the Statement Execution API.
- INSIGHTS_DATA=local: the same sample CSVs in an in-memory SQLite database, so
  the tools can be tested without a workspace.

Values are always bound as `:name` parameters, never pasted into the SQL.
"""
import csv
import os
import re
import sqlite3
import time
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Any, Protocol

from data.schema import FACTS_SELECT, SAMPLE_DIR_NAME, TABLES

QUERY_TIMEOUT_S = 90  # a stopped serverless warehouse needs a few seconds to start


class QueryError(RuntimeError):
    pass


class Warehouse(Protocol):
    facts: str  # the name of the booking_facts view

    def query(self, sql: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]]: ...


def namespace() -> str:
    """`catalog.schema` holding the tables; both parts must be plain identifiers."""
    parts = [os.getenv("INSIGHTS_CATALOG", "workspace"), os.getenv("INSIGHTS_SCHEMA", "turbocharged_demo")]
    for part in parts:
        if not re.fullmatch(r"[A-Za-z0-9_]+", part):
            raise QueryError(f"Invalid catalog or schema name: {part!r}")
    return ".".join(parts)


class LocalWarehouse:
    facts = "booking_facts"

    def __init__(self) -> None:
        self.db = sqlite3.connect(":memory:", check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        folder = Path(__file__).parent.parent / "data" / SAMPLE_DIR_NAME
        for table, (_, columns) in TABLES.items():
            types = ", ".join(f"{c} {'INTEGER' if t == 'INT' else 'TEXT'}" for c, (t, _) in columns.items())
            self.db.execute(f"CREATE TABLE {table} ({types})")
            with open(folder / f"{table}.csv", newline="") as f:
                rows = [[row[c] or None for c in columns] for row in csv.DictReader(f)]
            self.db.executemany(f"INSERT INTO {table} VALUES ({', '.join('?' * len(columns))})", rows)
        self.db.execute("CREATE VIEW booking_facts AS " + FACTS_SELECT.format(ns="", text="TEXT"))
        self.db.execute("PRAGMA query_only = ON")

    def query(self, sql: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        bound = {k: v.isoformat() if isinstance(v, date) else v for k, v in (params or {}).items()}
        return [dict(row) for row in self.db.execute(sql, bound).fetchall()]


class DatabricksWarehouse:
    def __init__(self, client: Any, warehouse_id: str) -> None:
        self.client = client
        self.warehouse_id = warehouse_id
        self.facts = f"{namespace()}.booking_facts"

    def query(self, sql: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        from databricks.sdk.service.sql import (
            Disposition, ExecuteStatementRequestOnWaitTimeout, Format, StatementParameterListItem, StatementState,
        )

        bound = [StatementParameterListItem(name=k, value=str(v), type=_sql_type(v)) for k, v in (params or {}).items()]
        api = self.client.statement_execution
        result = api.execute_statement(
            statement=sql, warehouse_id=self.warehouse_id, parameters=bound, wait_timeout="30s",
            on_wait_timeout=ExecuteStatementRequestOnWaitTimeout.CONTINUE,
            disposition=Disposition.INLINE, format=Format.JSON_ARRAY,
        )
        deadline = time.monotonic() + QUERY_TIMEOUT_S - 30
        while result.status.state in (StatementState.PENDING, StatementState.RUNNING):
            if time.monotonic() > deadline:
                api.cancel_execution(result.statement_id)
                raise QueryError("The SQL warehouse took too long to answer. Try again in a minute.")
            time.sleep(1)
            result = api.get_statement(result.statement_id)
        if result.status.state != StatementState.SUCCEEDED:
            error = result.status.error
            raise QueryError(error.message if error else f"Query ended as {result.status.state}")
        columns = result.manifest.schema.columns or []
        rows = (result.result.data_array if result.result else None) or []
        return [{c.name: _parse(v, c.type_name) for c, v in zip(columns, row, strict=True)} for row in rows]


def _sql_type(value: Any) -> str:
    return "INT" if isinstance(value, int) else "DATE" if isinstance(value, date) else "STRING"


def _parse(value: str | None, type_name: Any) -> Any:
    """JSON_ARRAY results carry every value as a string."""
    kind = getattr(type_name, "value", type_name)
    if value is None:
        return None
    if kind in ("INT", "LONG", "SHORT", "BYTE"):
        return int(value)
    if kind in ("DOUBLE", "FLOAT", "DECIMAL"):
        return float(value)
    return value


@lru_cache(maxsize=1)
def get_warehouse() -> Warehouse:
    if os.getenv("INSIGHTS_DATA", "databricks") == "local":
        return LocalWarehouse()
    warehouse_id = os.getenv("DATABRICKS_WAREHOUSE_ID", "")
    if not warehouse_id:
        raise QueryError("DATABRICKS_WAREHOUSE_ID is not set. Run `python -m setup.load_data` to find it.")
    from databricks_agentkit import workspace_client
    return DatabricksWarehouse(workspace_client(), warehouse_id)
