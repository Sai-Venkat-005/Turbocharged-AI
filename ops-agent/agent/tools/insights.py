"""The tools the model can call. All of them only read."""
import json
from collections.abc import Callable
from datetime import date
from typing import Any, Literal

from langchain_core.tools import tool

from agent import metrics
from agent.warehouse import QueryError, get_warehouse

GroupBy = Literal["month", "brand", "vehicle", "kind", "package", "part_name", "part_category", "area", "status"]
SortBy = Literal["bookings", "approved_value_inr", "avg_approved_value_inr", "rejection_rate_pct"]


def _run(work: Callable[[], Any]) -> str:
    """Tell the model what went wrong instead of ending the chat."""
    try:
        return json.dumps(work(), default=str)
    except (metrics.BadRequest, QueryError) as error:
        return json.dumps({"error": str(error)})


def _filters(**values: str | None) -> dict[str, str]:
    return {k: v for k, v in values.items() if v}


@tool
def business_overview() -> str:
    """Overall totals, and the first and latest booking dates in the data.
    Call this first when a question uses relative dates such as "last month" or "this year":
    count back from latest_booking, not from today's date."""
    return _run(lambda: metrics.overview(get_warehouse()))


@tool
def booking_breakdown(
    group_by: GroupBy,
    start_date: date | None = None,
    end_date: date | None = None,
    kind: Literal["service", "spare"] | None = None,
    status: Literal["Pending", "Approved", "Rejected"] | None = None,
    brand: str | None = None,
    vehicle: str | None = None,
    package: Literal["Essential", "Comprehensive", "Premium Care"] | None = None,
    part_category: str | None = None,
    area: str | None = None,
    sort_by: SortBy = "bookings",
    limit: int = 10,
) -> str:
    """Bookings, approved value and rejection rate, split by one dimension, highest first
    (months are in date order). Dates are YYYY-MM-DD and inclusive.
    kind: service = service packages, spare = spare part orders. vehicle is brand + model,
    e.g. "Hyundai Creta". Use limit=50 when you need every group."""
    filters = _filters(kind=kind, status=status, brand=brand, vehicle=vehicle, package=package,
                       part_category=part_category, area=area)
    return _run(lambda: metrics.breakdown(get_warehouse(), group_by, filters, start_date, end_date, sort_by, limit))


@tool
def compare_periods(
    a_start: date,
    a_end: date,
    b_start: date,
    b_end: date,
    kind: Literal["service", "spare"] | None = None,
    brand: str | None = None,
    area: str | None = None,
) -> str:
    """Compare period b with an earlier period a: totals for both, and the change from a to b
    already calculated. Dates are YYYY-MM-DD and inclusive. Use periods of equal length; the
    latest month is usually incomplete, so compare it with the same days of the month before."""
    filters = _filters(kind=kind, brand=brand, area=area)
    return _run(lambda: metrics.compare(get_warehouse(), (a_start, a_end), (b_start, b_end), filters))


@tool
def pending_requests(limit: int = 10) -> str:
    """Bookings still waiting for approval, oldest first, with days waiting and whether the
    customer has submitted a payment reference."""
    return _run(lambda: metrics.pending(get_warehouse(), limit))
