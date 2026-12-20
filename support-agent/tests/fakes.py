"""A scripted chat model: returns pre-written messages in order, so graph and
API tests are fast, free and deterministic. With stream=True it emits text
word by word, like a hosted model streaming tokens."""
import json
from typing import Any

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, AIMessageChunk
from langchain_core.outputs import ChatGeneration, ChatGenerationChunk, ChatResult


def say(text: str) -> AIMessage:
    return AIMessage(text)


def call(name: str, call_id: str, **args) -> AIMessage:
    return AIMessage("", tool_calls=[{"name": name, "args": args, "id": call_id, "type": "tool_call"}])


class ScriptedModel(BaseChatModel):
    responses: list[AIMessage]
    stream_words: bool = False
    calls: int = 0
    seen: list[Any] = []  # the messages each call received

    @property
    def _llm_type(self) -> str:
        return "scripted"

    def bind_tools(self, tools, **kwargs):
        return self

    def _next(self, messages) -> AIMessage:
        if self.calls >= len(self.responses):
            raise AssertionError(f"model called {self.calls + 1} times; only {len(self.responses)} scripted")
        self.seen.append(messages)
        msg = self.responses[self.calls]
        self.calls += 1
        return msg

    def _generate(self, messages, stop=None, run_manager=None, **kwargs) -> ChatResult:
        return ChatResult(generations=[ChatGeneration(message=self._next(messages))])

    def _stream(self, messages, stop=None, run_manager=None, **kwargs):
        msg = self._next(messages)
        if msg.tool_calls or not self.stream_words:
            chunk = AIMessageChunk(content=msg.content, tool_call_chunks=[
                {"name": c["name"], "args": json.dumps(c["args"]), "id": c["id"], "index": i}
                for i, c in enumerate(msg.tool_calls)])
            yield ChatGenerationChunk(message=chunk)
            return
        words = msg.content.split(" ")
        for i, w in enumerate(words):
            piece = w if i == len(words) - 1 else w + " "
            gen = ChatGenerationChunk(message=AIMessageChunk(content=piece))
            if run_manager:
                run_manager.on_llm_new_token(piece, chunk=gen)
            yield gen
