from typing import Annotated, TypedDict

from langchain_core.messages import AnyMessage
from langgraph.graph.message import add_messages


class SupportState(TypedDict):
    # add_messages appends new messages instead of overwriting the list
    messages: Annotated[list[AnyMessage], add_messages]
    # Set by the API from the verified token, never by the LLM:
    # 'c<customer id>' for a signed-in customer, 'g<hex>' for a guest.
    customer_id: str
    # The browser's chat id; with customer_id it addresses this thread, and
    # the support ticket stores it so staff replies reach the right chat.
    conversation_id: str
    # True once the chat has been handed to a person
    escalated: bool


def is_signed_in(customer_id: str) -> bool:
    return customer_id.startswith("c")
