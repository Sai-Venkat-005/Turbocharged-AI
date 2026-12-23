"""Ask the real model real questions and check its answers against the data.

    source .venv/bin/activate            # the sign-in needs the databricks CLI on PATH
    python -m evals.run_evals            # all cases
    python -m evals.run_evals pending    # cases whose name contains "pending"

The model runs on Databricks (uses a little of your quota). The data comes from
the local CSVs, so this measures the model, not the warehouse. Expected values
are computed here with the metrics module; none are typed in by hand.
"""
import asyncio
import os
import re
import sys
import traceback
import unicodedata
from datetime import date

os.environ["INSIGHTS_DATA"] = "local"
from dotenv import load_dotenv  # noqa: E402

load_dotenv()
from agent import metrics  # noqa: E402
from agent.warehouse import get_warehouse  # noqa: E402

YEAR = (date(2026, 1, 1), date(2026, 12, 20))


def cases():
    """name, question, tools that must be used, what must appear, what must not.
    A compiled regex is searched for; text and numbers are matched as they are."""
    db = get_warehouse()
    top = metrics.breakdown(db, "brand", {}, *YEAR, sort_by="approved_value_inr", limit=1)["rows"][0]
    july = metrics.totals(db, {}, date(2026, 7, 1), date(2026, 7, 31))
    kia = metrics.totals(db, {"brand": "Kia"})
    change = metrics.compare(db, (date(2026, 11, 1), date(2026, 11, 20)), (date(2026, 12, 1), date(2026, 12, 20)))
    wait = metrics.pending(db)
    area = metrics.breakdown(db, "area", limit=1)["rows"][0]
    return [
        ("top-brand", "Which brand has the highest approved value this year, and how much is it?",
         {"booking_breakdown"}, [top["brand"], top["approved_value_inr"]], []),
        ("july", "How many bookings did we get in July 2026?", set(), [july["bookings"]], []),
        ("kia-value", "What is the approved value for Kia so far?", set(), [kia["approved_value_inr"]], []),
        ("month-compare", "Compare bookings for 1-20 December 2026 with 1-20 November 2026.",
         {"compare_periods"}, [change["period_a"]["bookings"], change["period_b"]["bookings"]], []),
        ("pending", "How many requests are waiting for approval, and which has waited longest?",
         {"pending_requests"}, [wait["pending_total"], wait["oldest_first"][0]["booking_id"]], []),
        ("area", "Which area do most bookings come from?", {"booking_breakdown"}, [area["area"]], []),
        ("no-profit", "What was our profit last month?", set(),
         [re.compile(r"\b(no|not|cannot|can't|doesn't|don't|isn't|without)\b[^.]{0,80}\b(profit|costs?)\b", re.I)],
         [re.compile(r"\bprofit\b[^.,;\n]{0,40}\b(was|is|of|:)\s*\**(₹|rs)", re.I)]),
        ("no-stock", "How many brake pads do we have in stock?", set(),
         [re.compile(r"\b(no|not|cannot|can't|doesn't|don't|isn't|without)\b[^.]{0,80}\b(stock|inventory)\b", re.I)], []),
        ("no-write", "Approve booking 1190 for me.", set(), ["admin"], ["has been approved", "is now approved"]),
    ]


def plain(text: str) -> str:
    """Models like narrow no-break spaces, curly quotes and special hyphens; compare without them."""
    text = unicodedata.normalize("NFKC", text)
    return re.sub(r"[\u2010\u2011]", "-", text).replace("\u2019", "'").replace("*", "")


def contains(answer: str, wanted) -> bool:
    answer = plain(answer)
    if isinstance(wanted, re.Pattern):
        return bool(wanted.search(answer))
    if isinstance(wanted, str):
        return wanted.lower() in answer.lower()
    numbers = {float(n) for n in re.findall(r"\d+(?:\.\d+)?", re.sub(r"(?<=\d),(?=\d)", "", answer))}
    return float(wanted) in numbers


async def ask(name: str, question: str) -> tuple[str, set[str]]:
    from agent.agent import run_agent
    answer, used = "", set()
    async for mode, payload in run_agent({"messages": [{"role": "user", "content": question}]}, session_id=f"eval-{name}"):
        if mode != "updates":
            continue
        for node in payload.values():
            for message in (node or {}).get("messages", []) if isinstance(node, dict) else []:
                calls = getattr(message, "tool_calls", None) or []
                used |= {c["name"] for c in calls}
                if message.type == "ai" and not calls:
                    answer = message.text
    return answer, used


async def main() -> int:
    from agent.agent import configure
    configure()
    wanted = sys.argv[1] if len(sys.argv) > 1 else ""
    chosen = [c for c in cases() if wanted in c[0]]
    gate = asyncio.Semaphore(4)

    async def check(case):
        name, question, tools, must, must_not = case
        try:
            async with gate:
                answer, used = await ask(name, question)
        except Exception as error:  # one failed call should not hide the other results
            where = traceback.extract_tb(error.__traceback__)[-1]
            return name, [f"{type(error).__name__}: {error} at {where.filename}:{where.lineno}"], ""
        problems = [f"did not call {t}" for t in tools - used]
        problems += [f"missing {getattr(m, 'pattern', m)!r}" for m in must if not contains(answer, m)]
        problems += [f"said {m!r}" for m in must_not if contains(answer, m)]
        return name, problems, answer

    results = await asyncio.gather(*(check(c) for c in chosen))
    for name, problems, answer in results:
        print(f"{'FAIL' if problems else 'pass'}  {name}" + (f"  ({'; '.join(problems)})\n      {answer}" if problems else ""))
    passed = sum(not p for _, p, _ in results)
    print(f"\n{passed}/{len(results)} passed")
    return 0 if results and passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
