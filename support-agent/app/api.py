"""HTTP API. Customers reach it only through server/ (routes/support.js), which
signs a short-lived JWT per request; staff reach it through /admin/support,
which sends the X-Agent-Key.

Run: uvicorn app.api:app --port 8100
"""
import hmac
import json
import logging
import os
import re
import time
from contextlib import asynccontextmanager

import jwt
from fastapi import Depends, FastAPI, Header, HTTPException, Path
from fastapi.middleware.cors import CORSMiddleware
from langchain_core.messages import AIMessage, HumanMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.errors import GraphRecursionError
from langgraph.types import Command
from pydantic import BaseModel, Field, field_validator
from sse_starlette.sse import EventSourceResponse

from .backend import HttpBackend, MockBackend
from .config import settings
from .graph import build_graph, build_llm

log = logging.getLogger("support_agent")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

FALLBACK = ("Sorry, something went wrong on my side. Please try again, or call the workshop on "
            "95159 25928.")
CUSTOMER_ID = r"^[cg][A-Za-z0-9]{1,40}$"

# 13-19 digits, optionally grouped by spaces or dashes: card-number length.
# Phone numbers (10), UPI/UTR transaction IDs (12) and booking numbers pass.
_CARD = re.compile(r"(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)")


def mask_card_numbers(text: str) -> str:
    """Keep card numbers out of the model, the checkpoints and the logs."""
    return _CARD.sub("[card number removed]", text)
CONVERSATION_ID = r"^[A-Za-z0-9_-]{1,64}$"


class ChatIn(BaseModel):
    conversation_id: str = Field(pattern=CONVERSATION_ID)
    message: str = Field(min_length=1, max_length=2000)

    @field_validator("message")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("message is empty")
        return mask_card_numbers(v.strip())


class AgentReplyIn(BaseModel):
    reply: str = Field(min_length=1, max_length=4000)
    close: bool = False


@asynccontextmanager
async def _checkpointer():
    if settings.DATABASE_URL:
        from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
        async with AsyncPostgresSaver.from_conn_string(settings.DATABASE_URL) as saver:
            await saver.setup()  # creates checkpoint tables; safe to repeat
            yield saver
    elif settings.CHECKPOINT_SQLITE_PATH:
        from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
        os.makedirs(os.path.dirname(settings.CHECKPOINT_SQLITE_PATH) or ".", exist_ok=True)
        async with AsyncSqliteSaver.from_conn_string(settings.CHECKPOINT_SQLITE_PATH) as saver:
            await saver.setup()
            yield saver
    else:
        yield InMemorySaver()


def create_app(graph=None) -> FastAPI:
    """graph: inject a prebuilt graph (tests). None = build from settings."""

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if graph is not None:
            app.state.graph = graph
            yield
            return
        if not os.getenv("ANTHROPIC_API_KEY"):
            log.warning("ANTHROPIC_API_KEY is not set: every chat will fail until it is added to support-agent/.env")
        if len(settings.JWT_SECRET) < 32:
            log.warning("JWT_SECRET is shorter than 32 characters: set the same long secret as SUPPORT_JWT_SECRET in server/.env")
        backend = HttpBackend() if settings.APP_API_TOKEN else MockBackend()
        if not settings.APP_API_TOKEN:
            log.warning("APP_API_TOKEN is not set: answering from MOCK data, not the Turbocharged app")
        async with _checkpointer() as saver:
            app.state.graph = build_graph(build_llm(), backend, saver)
            log.info("support agent ready: model=%s effort=%s checkpointer=%s", settings.LLM_MODEL,
                     settings.LLM_EFFORT, type(saver).__name__)
            yield
        if isinstance(backend, HttpBackend):
            await backend.aclose()

    app = FastAPI(title="Turbocharged support agent", lifespan=lifespan)
    if settings.CORS_ORIGINS:
        app.add_middleware(CORSMiddleware, allow_origins=settings.CORS_ORIGINS,
                           allow_methods=["GET", "POST"], allow_headers=["Authorization", "Content-Type"])

    # ------------------------------------------------------------ auth

    def current_customer(authorization: str = Header("")) -> str:
        """Verify the JWT server/ signs per request; the customer id is `sub`."""
        try:
            token = authorization.removeprefix("Bearer ").strip()
            claims = jwt.decode(token, settings.JWT_SECRET, algorithms=["HS256"], audience="support-agent",
                                options={"require": ["exp", "sub"]})
        except Exception:
            raise HTTPException(401, "Invalid or missing token")
        sub = str(claims["sub"])
        if not re.match(CUSTOMER_ID, sub):
            raise HTTPException(401, "Invalid token subject")
        return sub

    def require_agent(x_agent_key: str = Header("")):
        if not hmac.compare_digest(x_agent_key, settings.AGENT_CONSOLE_KEY):
            raise HTTPException(401, "Invalid agent key")

    def thread_config(customer_id: str, conversation_id: str) -> dict:
        # Namespacing by customer means nobody can open another customer's thread
        return {"configurable": {"thread_id": f"{customer_id}:{conversation_id}"},
                "recursion_limit": 2 * settings.MAX_TOOL_ROUNDS + 5}

    # ------------------------------------------------------------ helpers

    async def _status(cfg) -> dict:
        snap = await app.state.graph.aget_state(cfg)
        return {"escalated": bool(snap.values.get("escalated")), "awaiting_human": bool(snap.interrupts)}

    async def _history(cfg) -> dict:
        snap = await app.state.graph.aget_state(cfg)
        out = []
        for m in snap.values.get("messages", []):
            if m.type == "human":
                out.append({"role": "user", "text": m.text})
            elif m.type == "ai" and m.text:
                out.append({"role": "human_agent" if m.name == "human_agent" else "assistant", "text": m.text})
        return {"messages": out, "escalated": bool(snap.values.get("escalated")),
                "awaiting_human": bool(snap.interrupts)}

    def _inputs(body: ChatIn, customer_id: str) -> dict:
        return {"messages": [HumanMessage(body.message)], "customer_id": customer_id,
                "conversation_id": body.conversation_id}

    # ------------------------------------------------------------ customer endpoints

    @app.post("/v1/chat/stream")
    async def chat_stream(body: ChatIn, customer_id: str = Depends(current_customer)):
        cfg = thread_config(customer_id, body.conversation_id)
        inputs = _inputs(body, customer_id)

        async def events():
            started, tools_used = time.monotonic(), []
            try:
                async for mode, chunk in app.state.graph.astream(inputs, cfg, stream_mode=["messages", "updates"]):
                    if mode == "messages":
                        msg, meta = chunk
                        # only the model's text, not tool-call fragments
                        if (meta.get("langgraph_node") == "agent" and msg.type in ("AIMessageChunk", "ai")
                                and msg.text and not getattr(msg, "tool_calls", None)):
                            yield {"event": "token", "data": json.dumps({"text": msg.text})}
                    elif mode == "updates":
                        for node, update in chunk.items():
                            if not isinstance(update, dict):
                                continue  # __interrupt__ and empty updates
                            if node == "tools":
                                names = [m.name for m in update.get("messages", [])]
                                tools_used.extend(names)
                                yield {"event": "tool", "data": json.dumps({"tools": names})}
                            elif node == "human_handoff":
                                tools_used.append("escalate_to_human")
                                yield {"event": "handoff",
                                       "data": json.dumps({"text": update["messages"][-1].text})}
            except GraphRecursionError:
                log.warning("recursion limit thread=%s", cfg["configurable"]["thread_id"])
                yield {"event": "token", "data": json.dumps({"text": FALLBACK})}
            except Exception:
                log.exception("chat failed thread=%s", cfg["configurable"]["thread_id"])
                yield {"event": "error", "data": json.dumps({"text": FALLBACK})}
                return
            status = await _status(cfg)
            log.info("turn thread=%s tools=%s latency=%.2fs escalated=%s", cfg["configurable"]["thread_id"],
                     ",".join(tools_used) or "-", time.monotonic() - started, status["escalated"])
            yield {"event": "done", "data": json.dumps(status)}

        return EventSourceResponse(events(), headers={"X-Accel-Buffering": "no"})

    @app.post("/v1/chat")
    async def chat(body: ChatIn, customer_id: str = Depends(current_customer)):
        cfg = thread_config(customer_id, body.conversation_id)
        try:
            result = await app.state.graph.ainvoke(_inputs(body, customer_id), cfg)
            last = result["messages"][-1]
            reply = last.text if last.type == "ai" else ""
        except GraphRecursionError:
            reply = FALLBACK
        return {"reply": reply, **await _status(cfg)}

    @app.get("/v1/chat/{conversation_id}/history")
    async def history(conversation_id: str = Path(pattern=CONVERSATION_ID),
                      customer_id: str = Depends(current_customer)):
        return await _history(thread_config(customer_id, conversation_id))

    # ------------------------------------------------------------ staff endpoints

    @app.get("/v1/agent/threads/{customer_id}/{conversation_id}", dependencies=[Depends(require_agent)])
    async def agent_thread(customer_id: str = Path(pattern=CUSTOMER_ID),
                           conversation_id: str = Path(pattern=CONVERSATION_ID)):
        return await _history(thread_config(customer_id, conversation_id))

    @app.post("/v1/agent/threads/{customer_id}/{conversation_id}/reply", dependencies=[Depends(require_agent)])
    async def agent_reply(body: AgentReplyIn, customer_id: str = Path(pattern=CUSTOMER_ID),
                          conversation_id: str = Path(pattern=CONVERSATION_ID)):
        cfg = thread_config(customer_id, conversation_id)
        snap = await app.state.graph.aget_state(cfg)
        if snap.interrupts:
            # The customer is waiting: resume the paused run with the reply.
            await app.state.graph.ainvoke(Command(resume=body.model_dump()), cfg)
        elif snap.values.get("escalated"):
            # Staff already replied and the customer has not written since: add a
            # follow-up (or close the chat) without waiting for them.
            update = {"messages": [AIMessage(body.reply, name="human_agent")]}
            if body.close:
                update["escalated"] = False
            await app.state.graph.aupdate_state(cfg, update, as_node="human_reply")
        else:
            raise HTTPException(409, "This conversation is not with a human")
        return {"ok": True, **await _status(cfg)}

    @app.get("/healthz")
    async def healthz():
        return {"ok": True}

    return app


app = create_app()
