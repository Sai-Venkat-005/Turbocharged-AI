"""Tools the model can call. The docstrings are part of the prompt: the model
reads them to decide when to call each tool, so they are written as instructions.

customer_id is injected from graph state (InjectedState), never chosen by the
model, so it cannot look up another customer's bookings by changing an argument.
"""
from typing import Annotated

from langchain_core.tools import tool
from langgraph.prebuilt import InjectedState

from .state import is_signed_in

ESCALATE_TOOL_NAME = "escalate_to_human"

NOT_SIGNED_IN = (
    "The customer is not logged in, so their bookings cannot be shown. Ask them to log in at /account "
    "with their email and vehicle registration number, then ask again."
)


def _booking_line(b: dict) -> str:
    payment = "payment ID submitted" if b.get("payment_submitted") else "no payment ID submitted yet"
    vehicle = f" for {b['vehicle']}" if b.get("vehicle") else ""
    amount = f", {b['amount']}" if b.get("amount") else ""
    placed = str(b.get("booked_on", ""))[:10]
    # booked_on is when the request was made; the app stores no appointment slot,
    # so say so, or the model presents the timestamp as a service time.
    return (f"Booking #{b['id']}: {b['item']}{vehicle}{amount}. Status: {b['status']}; {payment}. "
            f"Request placed on {placed} (no appointment time is recorded; the workshop confirms timing).")


def make_tools(backend):
    @tool
    async def get_my_bookings(customer_id: Annotated[str, InjectedState("customer_id")]) -> str:
        """List the customer's recent service bookings and spare-part orders, newest first, with
        status (Pending, Approved or Rejected) and whether a payment transaction ID was submitted.
        Use when the customer asks about "my booking", "my order", an appointment or a payment
        without giving a booking number."""
        if not is_signed_in(customer_id):
            return NOT_SIGNED_IN
        rows = await backend.list_bookings(customer_id)
        if not rows:
            return "This account has no bookings yet. Book a service from /cars or order a part from /spares."
        return "\n".join(_booking_line(b) for b in rows) + "\nStatus details: /status"

    @tool
    async def get_booking_status(
        booking_id: str,
        customer_id: Annotated[str, InjectedState("customer_id")],
    ) -> str:
        """Look up one booking or part order by its booking number (for example "#12" or "12").
        Use when the customer gives a booking number."""
        if not is_signed_in(customer_id):
            return NOT_SIGNED_IN
        booking_id = booking_id.strip().lstrip("#").strip()
        booking = await backend.get_booking(booking_id)
        # Ownership check: the model cannot see or choose customer_id
        if booking is None or booking["customer_ref"] != customer_id:
            return (f"No booking #{booking_id} was found on this account. Ask the customer to check the number, "
                    "or use get_my_bookings to list their bookings.")
        return _booking_line(booking) + "\nStatus details: /status"

    @tool
    async def get_service_packages(car: str) -> str:
        """Find a car model the workshop services and list its three service packages (Essential,
        Comprehensive, Premium Care) with prices and what each includes. Use for service prices,
        what a package includes, or whether we service a model. `car`: the brand and/or model as
        the customer wrote it, e.g. "Hyundai Creta" or "swift". Ask which car first if unknown."""
        cars = await backend.find_cars(car)
        if not cars:
            return (f"No model matching '{car}' is in the catalog. Ask the customer to check the name, "
                    "point them to /cars, or offer to connect them to the team.")
        out = []
        for c in cars[:3]:
            pkgs = "\n".join(f"- {p['name']}: {p['price']} ({', '.join(p['includes'])})" for p in c["packages"])
            out.append(f"{c['name']} ({c['body_type']}; {c['fuel_types']}). Book at {c['url']}\n{pkgs}")
        if len(cars) > 1:
            out.append("Several models matched: confirm which one the customer means.")
        return "\n\n".join(out)

    @tool
    async def find_parts(car: str, part: str = "") -> str:
        """Find spare parts that fit a specific car model, with price, fitment notes and a link to
        order. Use when the customer asks for a part, its price, or whether a part fits their car.
        `car`: brand and/or model, e.g. "Kia Seltos". `part`: what they need, e.g. "brake pads",
        "oil filter", "wiper"; leave empty to list every part for the car. Ask which car first if
        unknown. Some parts fit only one engine variant: say so and ask petrol/diesel if it matters."""
        result = await backend.find_parts(car, part)
        if not result.get("car"):
            if not car:
                return "Ask the customer which car the part is for."
            return (f"No model matching '{car}' is in the catalog. Ask the customer to check the name, "
                    "or point them to the parts finder at /spares.")
        c, parts = result["car"], result["parts"]
        if not parts:
            return (f"No {part or 'parts'} listed for the {c['name']}. Offer the parts finder at {c['url']} "
                    "or to pass the request to the team.")
        lines = [f"Parts that fit the {c['name']} (engines: {c.get('engines') or 'n/a'}):"]
        for p in parts:
            note = f" [{p['fit_note']}]" if p.get("fit_note") else ""
            lines.append(f"- {p['name']}{note}: {p['price']}. Order: {p['url']}")
        lines.append(f"All parts for this car: {c['url']}")
        return "\n".join(lines)

    @tool
    async def search_help_center(query: str) -> str:
        """Search the workshop's help articles: location, phone and email, how to book, how to pay
        (UPI / bank transfer + transaction ID), booking statuses, logging in, part fitment,
        services offered and brands serviced. Answer how-to and policy questions only from
        what this returns."""
        hits = await backend.search_help_center(query)
        if not hits:
            return ("No help article matched. Do not guess; say you don't have that information and "
                    "offer to connect the customer to the team.")
        return "\n\n".join(f"[{h['title']}] ({h['url']})\n{h['body']}" for h in hits)

    @tool(ESCALATE_TOOL_NAME)
    async def escalate_to_human(reason: str, summary: str) -> str:
        """Hand the conversation to a person at the workshop.
        Use when the customer asks for a person, is upset or complaining, wants to cancel,
        reschedule or change a booking, wants a refund, discount or exception, reports a payment
        problem, or when the tools cannot answer after one try.
        `reason`: a few words. `summary`: 1-3 sentences a person can act on, including the car,
        booking number and any name or phone number the customer gave."""
        return "escalated"  # never runs: the graph routes this call to human_handoff

    return [get_my_bookings, get_booking_status, get_service_packages, find_parts,
            search_help_center, escalate_to_human]
