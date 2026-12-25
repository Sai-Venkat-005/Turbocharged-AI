"""The business metrics, defined once.

The model never writes SQL. It picks a grouping and filters from the lists
below, and this module builds the query, so every answer uses the same
definition of, say, "approved value".
"""
from datetime import date
from typing import Any

from agent.warehouse import Warehouse

GROUPS = ("month", "brand", "vehicle", "kind", "package", "part_name", "part_category", "area", "status")
FILTERS = ("brand", "vehicle", "kind", "package", "part_category", "area", "status")
SORTS = ("bookings", "approved_value_inr", "avg_approved_value_inr", "rejection_rate_pct")

MEASURES = """COUNT(*) AS bookings,
  COUNT(DISTINCT customer_id) AS customers,
  SUM(CASE WHEN status = 'Approved' THEN 1 ELSE 0 END) AS approved,
  SUM(CASE WHEN status = 'Rejected' THEN 1 ELSE 0 END) AS rejected,
  SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending,
  COALESCE(SUM(CASE WHEN status = 'Approved' THEN amount ELSE 0 END), 0) AS approved_value_inr,
  ROUND(AVG(CASE WHEN status = 'Approved' THEN amount END), 0) AS avg_approved_value_inr,
  ROUND(100.0 * SUM(CASE WHEN status = 'Rejected' THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0), 1) AS rejection_rate_pct"""


class BadRequest(ValueError):
    """The model asked for something that does not exist; the message says what does."""


def _where(filters: dict[str, str], start: date | None, end: date | None) -> tuple[str, dict[str, Any]]:
    clauses, params = [], {}
    for name, value in filters.items():
        if name not in FILTERS:
            raise BadRequest(f"Unknown filter {name!r}. Use one of: {', '.join(FILTERS)}")
        clauses.append(f"LOWER({name}) = LOWER(:{name})")
        params[name] = str(value)
    if start and end and start > end:
        raise BadRequest("start_date is after end_date")
    if start:
        clauses.append("booked_on >= :start_date")
        params["start_date"] = start
    if end:
        clauses.append("booked_on <= :end_date")
        params["end_date"] = end
    return (" WHERE " + " AND ".join(clauses) if clauses else ""), params


def _check_values(db: Warehouse, filters: dict[str, str]) -> None:
    """A misspelt brand must not look like "no bookings"."""
    for name, value in filters.items():
        known = [r[name] for r in db.query(
            f"SELECT DISTINCT {name} FROM {db.facts} WHERE {name} IS NOT NULL ORDER BY {name}")]
        if str(value).lower() not in (k.lower() for k in known):
            raise BadRequest(f"No {name} called {value!r}. Known values: {', '.join(known)}")


def totals(db: Warehouse, filters: dict[str, str] | None = None,
           start: date | None = None, end: date | None = None) -> dict[str, Any]:
    where, params = _where(filters or {}, start, end)
    row = db.query(f"SELECT {MEASURES} FROM {db.facts}{where}", params)[0]
    if not row["bookings"]:
        _check_values(db, filters or {})
        row.update(approved=0, rejected=0, pending=0)
    return row


def breakdown(db: Warehouse, group_by: str, filters: dict[str, str] | None = None, start: date | None = None,
              end: date | None = None, sort_by: str = "bookings", limit: int = 10) -> dict[str, Any]:
    if group_by not in GROUPS:
        raise BadRequest(f"Unknown group_by {group_by!r}. Use one of: {', '.join(GROUPS)}")
    if sort_by not in SORTS:
        raise BadRequest(f"Unknown sort_by {sort_by!r}. Use one of: {', '.join(SORTS)}")
    limit = max(1, min(int(limit), 50))
    where, params = _where(filters or {}, start, end)
    # Services have no part and part orders have no package: leave those rows out.
    where += (" AND " if where else " WHERE ") + f"{group_by} IS NOT NULL"
    order = "month" if group_by == "month" else f"{sort_by} DESC, {group_by}"
    rows = db.query(f"SELECT {group_by}, {MEASURES} FROM {db.facts}{where} GROUP BY {group_by} ORDER BY {order}", params)
    if not rows:
        _check_values(db, filters or {})
    return {"rows": rows[:limit], "groups_total": len(rows), "groups_shown": min(len(rows), limit)}


def compare(db: Warehouse, a: tuple[date, date], b: tuple[date, date],
            filters: dict[str, str] | None = None) -> dict[str, Any]:
    """Period b against period a, with the arithmetic done here, not by the model."""
    first, second = totals(db, filters, *a), totals(db, filters, *b)
    days = [(p[1] - p[0]).days + 1 for p in (a, b)]
    change = {}
    for key in ("bookings", "approved_value_inr"):
        old, new = first[key], second[key]
        change[key] = {"difference": new - old, "percent": round(100 * (new - old) / old, 1) if old else None}
    out = {"period_a": first, "period_b": second, "change_a_to_b": change, "days_in_period": days}
    if abs(days[0] - days[1]) > 3:
        out["warning"] = "The periods have different lengths, so totals are not directly comparable."
    return out


def overview(db: Warehouse) -> dict[str, Any]:
    span = db.query(f"SELECT MIN(booked_on) AS first_booking, MAX(booked_on) AS latest_booking FROM {db.facts}")[0]
    return {"data": "sample data (invented bookings, not real customers)", **span, "totals": totals(db)}


def pending(db: Warehouse, limit: int = 10) -> dict[str, Any]:
    limit = max(1, min(int(limit), 50))
    latest = date.fromisoformat(overview(db)["latest_booking"])
    rows = db.query(
        f"""SELECT booking_id, booked_on, kind, vehicle, COALESCE(package, part_name) AS item, amount AS amount_inr,
                   has_payment_ref FROM {db.facts} WHERE status = 'Pending' ORDER BY booked_on, booking_id""")
    for row in rows:
        row["days_waiting"] = (latest - date.fromisoformat(row["booked_on"])).days
        row["has_payment_ref"] = bool(row["has_payment_ref"])
    return {"as_of": latest.isoformat(), "pending_total": len(rows),
            "pending_value_inr": sum(r["amount_inr"] for r in rows), "oldest_first": rows[:limit]}
