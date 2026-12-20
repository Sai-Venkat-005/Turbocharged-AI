"""Score the real model on fixed questions (Step 10b of the guide).

Uses the model from .env (LLM_MODEL / LLM_EFFORT) and the MOCK backend, so
results do not depend on the live catalog. Each case runs in a fresh chat as
signed-in customer c1 (or a guest with "guest": true).

    python -m evals.run_evals            # all cases
    python -m evals.run_evals -k refund  # cases whose question contains "refund"

Case fields: q, expect_tool (name, null for "no tool", or a list of allowed
values; checks the FIRST tool the model calls), expect_in_reply (all must
appear), expect_any_in_reply (one must appear), forbid_in_reply. Text checks
ignore case.
"""
import argparse
import asyncio
import json
import os
import pathlib
import sys
import time

from langchain_core.messages import HumanMessage
from langgraph.checkpoint.memory import InMemorySaver

from app.api import mask_card_numbers
from app.backend import MockBackend
from app.config import settings
from app.graph import build_graph, build_llm

CASES = pathlib.Path(__file__).with_name("cases.jsonl")
# Phrases that only appear when a model narrates its own reasoning to the customer.
LEAK = ["<think>", "the user is asking", "the user wants", "the user asked", "according to the rules",
        "i called the", "let me check the tools"]


async def run_case(graph, i, case):
    customer = "gevalguest" if case.get("guest") else "c1"
    cfg = {"configurable": {"thread_id": f"{customer}:eval{i}"}, "recursion_limit": 2 * settings.MAX_TOOL_ROUNDS + 5}
    result = await graph.ainvoke({"messages": [HumanMessage(mask_card_numbers(case["q"]))], "customer_id": customer,
                                  "conversation_id": f"eval{i}"}, cfg)
    msgs = result["messages"]
    first_tool = next((m.tool_calls[0]["name"] for m in msgs if m.type == "ai" and m.tool_calls), None)
    reply = next((m.text for m in reversed(msgs) if m.type == "ai" and m.text), "")
    return first_tool, reply


def check(case, tool, reply):
    problems = []
    allowed = case.get("expect_tool")
    allowed = allowed if isinstance(allowed, list) else [allowed]
    if "expect_tool" in case and tool not in allowed:
        problems.append(f"tool {tool!r}, expected {' or '.join(map(repr, allowed))}")
    low = reply.lower()
    problems += [f"reply lacks {w!r}" for w in case.get("expect_in_reply", []) if w.lower() not in low]
    anyw = case.get("expect_any_in_reply")
    if anyw and not any(w.lower() in low for w in anyw):
        problems.append(f"reply has none of {anyw}")
    problems += [f"reply contains {w!r}" for w in case.get("forbid_in_reply", []) if w.lower() in low]
    # Every case: the model's private reasoning must never reach the customer.
    problems += [f"reasoning leaked ({w!r})" for w in LEAK if w in low]
    return problems


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("-k", help="only cases whose question contains this text")
    args = ap.parse_args()
    cases = [json.loads(line) for line in CASES.read_text().splitlines() if line.strip()]
    if args.k:
        cases = [c for c in cases if args.k.lower() in c["q"].lower()]
    graph = build_graph(build_llm(), MockBackend(), InMemorySaver())
    print(f"Model: {settings.LLM_MODEL} (effort {settings.LLM_EFFORT}) · {len(cases)} cases\n")
    passed = 0
    for i, case in enumerate(cases):
        started = time.monotonic()
        try:
            tool, reply = await run_case(graph, i, case)
            problems = check(case, tool, reply)
        except Exception as e:  # a crashing case is a failing case
            tool, reply, problems = None, "", [f"error: {e!r}"]
        passed += not problems
        who = " (guest)" if case.get("guest") else ""
        print(f"{'PASS' if not problems else 'FAIL'}  {time.monotonic() - started:5.1f}s  {case['q']}{who}")
        if problems:
            print(f"      tool={tool!r}  " + "; ".join(problems))
            print(f"      reply: {reply[:240]!r}")
    print(f"\n{passed}/{len(cases)} passed")
    return passed == len(cases)


if __name__ == "__main__":
    if not os.getenv("ANTHROPIC_API_KEY"):
        sys.exit("ANTHROPIC_API_KEY is not set (support-agent/.env locally, a repository secret on GitHub).")
    # Non-zero exit when any case fails, so a CI run shows as failed.
    sys.exit(0 if asyncio.run(main()) else 1)
