"""Graph tests with a scripted model and the mock backend: no LLM, no web app."""
import pytest
from langchain_core.messages import HumanMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command

from app.backend import MockBackend
from app.graph import build_graph
from tests.fakes import ScriptedModel, call, say


def make(responses, backend=None):
    backend = backend or MockBackend()
    model = ScriptedModel(responses=responses)
    graph = build_graph(model, backend, InMemorySaver())
    return graph, backend, model


def cfg(customer="c1", conv="conv1"):
    return {"configurable": {"thread_id": f"{customer}:{conv}"}, "recursion_limit": 17}


def ask(text, customer="c1", conv="conv1"):
    return {"messages": [HumanMessage(text)], "customer_id": customer, "conversation_id": conv}


def tool_results(result):
    return [m.content for m in result["messages"] if m.type == "tool"]


@pytest.mark.asyncio
async def test_booking_lookup_uses_tool():
    graph, _, model = make([call("get_booking_status", "t1", booking_id="#12"),
                            say("Your Comprehensive service, booking #12, is Approved.")])
    result = await graph.ainvoke(ask("What's the status of booking #12?"), cfg())
    assert "Status: Approved" in tool_results(result)[0]
    assert result["messages"][-1].content.endswith("is Approved.")
    # The tool result reached the model before it answered
    assert any(m.type == "tool" for m in model.seen[1])


@pytest.mark.asyncio
async def test_customer_cannot_read_someone_elses_booking():
    graph, _, _ = make([call("get_booking_status", "t1", booking_id="20"), say("I couldn't find that one.")])
    result = await graph.ainvoke(ask("Status of booking 20?", customer="c1"), cfg("c1"))
    out = tool_results(result)[0]
    assert "No booking #20 was found on this account" in out
    assert "Maruti Swift" not in out


@pytest.mark.asyncio
async def test_guest_is_asked_to_log_in_for_bookings():
    graph, _, model = make([call("get_my_bookings", "t1"), say("Please log in at /account first.")])
    result = await graph.ainvoke(ask("Where is my booking?", customer="gabc123"), cfg("gabc123"))
    assert "not logged in" in tool_results(result)[0]
    # The guest prompt asks for contact details before escalating
    assert "guest" in model.seen[0][0].content


@pytest.mark.asyncio
async def test_parts_show_fitment_notes_and_packages_show_prices():
    graph, _, _ = make([call("find_parts", "t1", car="Creta", part="oil filter"),
                        call("get_service_packages", "t2", car="hyundai creta"),
                        say("Done.")])
    result = await graph.ainvoke(ask("Oil filter and service price for my Creta?"), cfg())
    parts, packages = tool_results(result)
    assert "[1.5 CRDi diesel variants only]" in parts and "/spares/31?car=hyundai-creta" in parts
    assert "Brake" not in parts
    assert "Premium Care: ₹9,199" in packages and "/cars/hyundai-creta" in packages


@pytest.mark.asyncio
async def test_help_center_search():
    graph, _, _ = make([call("search_help_center", "t1", query="how to pay upi"), say("Pay by UPI…")])
    result = await graph.ainvoke(ask("How do I pay?"), cfg())
    assert "[Paying for a booking or part order] (/pay)" in tool_results(result)[0]


@pytest.mark.asyncio
async def test_escalation_pauses_then_human_replies_then_hands_back():
    backend = MockBackend()
    graph, _, model = make([
        call("escalate_to_human", "esc1", reason="refund", summary="Wants a refund for booking #12."),
        say("Happy to help with anything else."),
    ], backend)
    c = cfg()

    await graph.ainvoke(ask("I want a refund for booking 12"), c)
    snap = await graph.aget_state(c)
    assert snap.values["escalated"] and snap.interrupts
    assert "ticket #100" in snap.values["messages"][-1].content
    assert len(backend.tickets) == 1
    ticket = next(iter(backend.tickets.values()))
    assert ticket["conversation_id"] == "conv1" and ticket["customer_id"] == "c1"

    # A person replies; the chat stays with them
    await graph.ainvoke(Command(resume={"reply": "Hi, this is Ravi. Checking now.", "close": False}), c)
    snap = await graph.aget_state(c)
    assert snap.values["messages"][-1].name == "human_agent" and snap.values["escalated"]
    assert not snap.interrupts

    # The customer's follow-up goes to the person, not the bot
    await graph.ainvoke(ask("Thanks, how long will it take?"), c)
    snap = await graph.aget_state(c)
    assert snap.interrupts and model.calls == 1

    # The person closes; the bot takes over again
    await graph.ainvoke(Command(resume={"reply": "Refund approved, 3 days.", "close": True}), c)
    assert not (await graph.aget_state(c)).values["escalated"]
    result = await graph.ainvoke(ask("Great, anything else I should do?"), c)
    assert result["messages"][-1].content == "Happy to help with anything else."
    assert len(backend.tickets) == 1  # exactly one ticket despite resumes


@pytest.mark.asyncio
async def test_threads_are_isolated():
    graph, _, _ = make([say("Hello A"), say("Hello B")])
    await graph.ainvoke(ask("I'm A", conv="a"), cfg(conv="a"))
    await graph.ainvoke(ask("I'm B", conv="b"), cfg(conv="b"))
    a = (await graph.aget_state(cfg(conv="a"))).values["messages"]
    assert [m.content for m in a] == ["I'm A", "Hello A"]
