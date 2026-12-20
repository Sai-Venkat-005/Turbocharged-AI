"""HTTP tests: SSE streaming, handoff, staff replies and auth, through FastAPI."""
import json
import time

import jwt
import pytest
from fastapi.testclient import TestClient
from langgraph.checkpoint.memory import InMemorySaver

from app.api import create_app
from app.backend import MockBackend
from app.config import settings
from app.graph import build_graph
from tests.fakes import ScriptedModel, call, say


def token(sub, secret=None, aud="support-agent"):
    return jwt.encode({"sub": sub, "aud": aud, "exp": int(time.time()) + 60}, secret or settings.JWT_SECRET,
                      algorithm="HS256")


def auth(sub):
    return {"Authorization": f"Bearer {token(sub)}"}


def sse(response):
    events = []
    for block in response.text.replace("\r\n", "\n").split("\n\n"):
        name, data = "message", ""
        for line in block.split("\n"):
            if line.startswith("event:"):
                name = line[6:].strip()
            elif line.startswith("data:"):
                data += line[5:].strip()
        if data:
            events.append((name, json.loads(data)))
    return events


@pytest.fixture
def setup():
    backend = MockBackend()
    model = ScriptedModel(stream_words=True, responses=[
        call("get_my_bookings", "t1"),
        say("Booking #12 is Approved and #14 is Pending."),
        call("escalate_to_human", "esc1", reason="reschedule", summary="Wants to move booking #12."),
    ])
    graph = build_graph(model, backend, InMemorySaver())
    with TestClient(create_app(graph)) as client:
        yield client, backend


def test_api_chat_stream_and_handoff(setup):
    client, backend = setup
    body = {"conversation_id": "conv-1", "message": "How are my bookings?"}

    assert client.post("/v1/chat/stream", json=body).status_code == 401
    assert client.post("/v1/chat/stream", json=body, headers={"Authorization": f"Bearer {token('c1', 'x' * 32)}"}).status_code == 401
    assert client.post("/v1/chat/stream", json=body, headers={"Authorization": f"Bearer {token('c1', aud='other')}"}).status_code == 401

    r = client.post("/v1/chat/stream", json=body, headers=auth("c1"))
    events = sse(r)
    names = [e for e, _ in events]
    assert ("tool", {"tools": ["get_my_bookings"]}) in events
    tokens = [d["text"] for e, d in events if e == "token"]
    assert len(tokens) > 3 and "".join(tokens) == "Booking #12 is Approved and #14 is Pending."
    assert names[-1] == "done" and events[-1][1] == {"escalated": False, "awaiting_human": False}

    r = client.post("/v1/chat/stream", json={"conversation_id": "conv-1", "message": "Move #12 to Friday"},
                    headers=auth("c1"))
    events = sse(r)
    assert [e for e, _ in events if e == "handoff"] and "ticket #100" in dict(events)["handoff"]["text"]
    assert events[-1] == ("done", {"escalated": True, "awaiting_human": True})

    # Staff: key required, transcript, reply, follow-up without a customer message, close
    path = "/v1/agent/threads/c1/conv-1"
    assert client.get(path).status_code == 401
    staff = {"X-Agent-Key": settings.AGENT_CONSOLE_KEY}
    thread = client.get(path, headers=staff).json()
    assert [m["role"] for m in thread["messages"]] == ["user", "assistant", "user", "assistant"]
    r = client.post(f"{path}/reply", json={"reply": "Friday 10am works."}, headers=staff)
    assert r.json() == {"ok": True, "escalated": True, "awaiting_human": False}
    r = client.post(f"{path}/reply", json={"reply": "See you then!", "close": True}, headers=staff)
    assert r.json() == {"ok": True, "escalated": False, "awaiting_human": False}
    assert client.post(f"{path}/reply", json={"reply": "late"}, headers=staff).status_code == 409

    hist = client.get("/v1/chat/conv-1/history", headers=auth("c1")).json()
    assert [m["text"] for m in hist["messages"] if m["role"] == "human_agent"] == ["Friday 10am works.", "See you then!"]
    assert len(backend.tickets) == 1

    # Another customer sending the same conversation id sees nothing of it
    assert client.get("/v1/chat/conv-1/history", headers=auth("c2")).json()["messages"] == []


def test_input_validation(setup):
    client, _ = setup
    assert client.post("/v1/chat/stream", json={"conversation_id": "../x", "message": "hi"}, headers=auth("c1")).status_code == 422
    assert client.post("/v1/chat/stream", json={"conversation_id": "a", "message": "x" * 2001}, headers=auth("c1")).status_code == 422
    assert client.post("/v1/chat/stream", json={"conversation_id": "a", "message": "   "}, headers=auth("c1")).status_code == 422
    bad = jwt.encode({"sub": "admin:1", "aud": "support-agent", "exp": int(time.time()) + 60}, settings.JWT_SECRET, algorithm="HS256")
    assert client.get("/v1/chat/a/history", headers={"Authorization": f"Bearer {bad}"}).status_code == 401


def test_card_numbers_never_reach_the_model():
    from app.api import mask_card_numbers
    assert mask_card_numbers("card 4111 1111 1111 1111 ok") == "card [card number removed] ok"
    assert mask_card_numbers("4111-1111-1111-1111") == "[card number removed]"
    # Phone numbers, UPI/UTR ids and registration numbers are kept
    for keep in ["98480 12345", "UTR 412345678901", "TS08EX1234", "booking #12"]:
        assert mask_card_numbers(keep) == keep
