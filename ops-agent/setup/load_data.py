"""Create the schema, load data/sample/*.csv into tables, and create the booking_facts view.

    source .venv/bin/activate
    python -m setup.load_data

Safe to run again: it replaces only the three tables and the view it owns.
"""
import os
from pathlib import Path

from dotenv import load_dotenv

from agent.warehouse import DatabricksWarehouse, namespace
from data.schema import FACTS_SELECT, SAMPLE_DIR_NAME, TABLES

ROOT = Path(__file__).parent.parent


def pick_warehouse(client) -> str:
    if chosen := os.getenv("DATABRICKS_WAREHOUSE_ID"):
        return chosen
    found = list(client.warehouses.list())
    if not found:
        raise SystemExit("No SQL warehouse in this workspace. Create one under SQL Warehouses, then run this again.")
    found.sort(key=lambda w: not w.enable_serverless_compute)
    return found[0].id


def statements(ns: str, volume: str) -> list[str]:
    """Every SQL statement the load runs, in order."""
    catalog, schema = ns.split(".")
    out = [f"CREATE SCHEMA IF NOT EXISTS {ns} COMMENT 'Turbocharged demo. Bookings are invented sample data.'",
           f"CREATE VOLUME IF NOT EXISTS {ns}.{volume}"]
    for table, (comment, columns) in TABLES.items():
        spec = ", ".join(f"{c} {t} COMMENT '{_quote(d)}'" for c, (t, d) in columns.items())
        csv_schema = ", ".join(f"{c} {t}" for c, (t, _) in columns.items())
        out += [f"CREATE OR REPLACE TABLE {ns}.{table} ({spec}) COMMENT '{_quote(comment)}'",
                f"INSERT INTO {ns}.{table} SELECT {', '.join(columns)} FROM read_files("
                f"'/Volumes/{catalog}/{schema}/{volume}/{table}.csv', format => 'csv', header => true, "
                f"schema => '{csv_schema}')"]
    out.append(f"CREATE OR REPLACE VIEW {ns}.booking_facts "
               f"COMMENT 'SAMPLE DATA: one row per booking, with vehicle and part names.' AS "
               + FACTS_SELECT.format(ns=ns + ".", text="STRING"))
    return out


def _quote(text: str) -> str:
    return text.replace("'", "\\'")


def main() -> None:
    from databricks.sdk import WorkspaceClient

    load_dotenv(ROOT / ".env")
    client, ns, volume = WorkspaceClient(), namespace(), "sample_files"
    warehouse_id = pick_warehouse(client)
    db = DatabricksWarehouse(client, warehouse_id)
    print(f"Workspace {client.config.host}\nWarehouse {warehouse_id}\nTables    {ns}")

    schema_sql, volume_sql, *load_sql = statements(ns, volume)
    db.query(schema_sql)
    db.query(volume_sql)
    for table in TABLES:
        with open(ROOT / "data" / SAMPLE_DIR_NAME / f"{table}.csv", "rb") as f:
            client.files.upload(f"/Volumes/{ns.replace('.', '/')}/{volume}/{table}.csv", f, overwrite=True)
    for sql in load_sql:
        db.query(sql)

    for table in TABLES:
        with open(ROOT / "data" / SAMPLE_DIR_NAME / f"{table}.csv") as f:
            expected = sum(1 for _ in f) - 1
        loaded = db.query(f"SELECT COUNT(*) AS n FROM {ns}.{table}")[0]["n"]
        print(f"  {table}: {loaded} rows" + ("" if loaded == expected else f"  MISMATCH, expected {expected}"))
    print(f"\nPut this in .env and app.yaml:\n  DATABRICKS_WAREHOUSE_ID={warehouse_id}")


if __name__ == "__main__":
    main()
