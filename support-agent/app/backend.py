"""Adapter to the Turbocharged web app's internal API (server/routes/agent-api.js).

HttpBackend calls the real app with a service token; MockBackend holds sample
data so tests and evals run without the app. The service picks HttpBackend as
soon as APP_API_TOKEN is set.
"""
from __future__ import annotations

from typing import Protocol

import httpx

from .config import settings


class Backend(Protocol):
    async def list_bookings(self, customer_id: str) -> list[dict]: ...
    async def get_booking(self, booking_id: str) -> dict | None: ...
    async def find_cars(self, query: str) -> list[dict]: ...
    async def find_parts(self, car: str, part: str) -> dict: ...
    async def search_help_center(self, query: str) -> list[dict]: ...
    async def create_ticket(self, idempotency_key: str, customer_id: str, conversation_id: str,
                            reason: str, summary: str) -> str: ...


class HttpBackend:
    def __init__(self, base_url: str | None = None, token: str | None = None, transport=None):
        self.client = httpx.AsyncClient(
            base_url=base_url or settings.APP_API_BASE_URL,
            headers={"Authorization": f"Bearer {token or settings.APP_API_TOKEN}"},
            timeout=10.0,
            transport=transport,
        )

    async def _get(self, path: str, **params):
        r = await self.client.get(path, params=params or None)
        if r.status_code == 404:
            return None
        r.raise_for_status()
        return r.json()

    async def list_bookings(self, customer_id):
        return await self._get(f"/customers/{customer_id}/bookings") or []

    async def get_booking(self, booking_id):
        if not booking_id.isdigit():
            return None
        return await self._get(f"/bookings/{booking_id}")

    async def find_cars(self, query):
        return await self._get("/cars", q=query) or []

    async def find_parts(self, car, part):
        return await self._get("/parts", car=car, q=part) or {"car": None, "parts": []}

    async def search_help_center(self, query):
        return await self._get("/help/search", q=query) or []

    async def create_ticket(self, idempotency_key, customer_id, conversation_id, reason, summary):
        r = await self.client.post(
            "/tickets",
            headers={"Idempotency-Key": idempotency_key},
            json={"customer_id": customer_id, "conversation_id": conversation_id,
                  "reason": reason, "summary": summary},
        )
        r.raise_for_status()
        return str(r.json()["ticket_id"])

    async def aclose(self):
        await self.client.aclose()


# ---------------------------------------------------------------- mock data

_PACKAGES = [
    {"name": "Essential", "price": "₹3,999",
     "includes": ["Engine oil + oil filter", "Multi-point inspection", "Fluid top-ups", "Exterior wash"]},
    {"name": "Comprehensive", "price": "₹6,399",
     "includes": ["Everything in Essential", "Air + cabin filter", "Brake clean & adjust", "Wheel alignment & balancing"]},
    {"name": "Premium Care", "price": "₹9,199",
     "includes": ["Everything in Comprehensive", "Spark plugs / fuel filter", "Full AC service", "Interior deep clean"]},
]


class MockBackend:
    """In-memory stand-in for the web app, shaped like its real responses."""

    def __init__(self):
        self.bookings = {
            "12": {"id": 12, "customer_ref": "c1", "kind": "service", "item": "Comprehensive service",
                   "vehicle": "Hyundai Creta", "amount": "₹6,399", "status": "Approved",
                   "payment_submitted": True, "booked_on": "2026-12-15 09:30:00"},
            "14": {"id": 14, "customer_ref": "c1", "kind": "spare", "item": "Front Brake Pad Set — Creta / Seltos platform",
                   "vehicle": "Hyundai Creta", "amount": "₹2,449", "status": "Pending",
                   "payment_submitted": False, "booked_on": "2026-12-19 18:05:00"},
            "20": {"id": 20, "customer_ref": "c2", "kind": "service", "item": "Essential service",
                   "vehicle": "Maruti Swift", "amount": "₹2,999", "status": "Rejected",
                   "payment_submitted": True, "booked_on": "2026-12-18 11:00:00"},
        }
        self.cars = {
            "creta": {"name": "Hyundai Creta", "url": "/cars/hyundai-creta", "body_type": "SUV",
                      "fuel_types": "Petrol · Diesel · EV", "engines": "1.5 MPi petrol | 1.5 CRDi diesel",
                      "packages": _PACKAGES},
        }
        self.parts = {
            "creta": [
                {"id": 137, "name": "Front Brake Pad Set — Creta / Seltos platform", "category": "Brakes",
                 "price": "₹2,449", "fit_note": None, "url": "/spares/137?car=hyundai-creta"},
                {"id": 27, "name": "Engine Oil Filter — Hyundai/Kia 1.5 MPi petrol", "category": "Filters",
                 "price": "₹449", "fit_note": "1.5 MPi petrol variants only", "url": "/spares/27?car=hyundai-creta"},
                {"id": 31, "name": "Engine Oil Filter — Hyundai/Kia 1.5 CRDi diesel", "category": "Filters",
                 "price": "₹799", "fit_note": "1.5 CRDi diesel variants only", "url": "/spares/31?car=hyundai-creta"},
            ],
        }
        self.articles = [
            {"title": "Paying for a booking or part order", "url": "/pay",
             "body": "Pay the amount shown on the payment page by UPI or bank transfer, then paste the "
                     "transaction / UTR ID on that page. The workshop verifies every payment before confirming."},
            {"title": "Workshop location and contact details", "url": "/contact",
             "body": "NH-65, Abdullapurmet, Rangareddy, Telangana 501512. Call 95159 25928 or email "
                     "teamturbocharged@gmail.com. Walk-ins are welcome."},
            {"title": "Logging in and creating an account", "url": "/account",
             "body": "Log in with your email address and your vehicle registration number."},
        ]
        self.tickets: dict[str, dict] = {}

    async def list_bookings(self, customer_id):
        return [b for b in self.bookings.values() if b["customer_ref"] == customer_id]

    async def get_booking(self, booking_id):
        return self.bookings.get(booking_id)

    def _car_key(self, text):
        return next((k for k in self.cars if k in text.lower()), None)

    async def find_cars(self, query):
        key = self._car_key(query)
        return [self.cars[key]] if key else []

    async def find_parts(self, car, part):
        key = self._car_key(car)
        if not key:
            return {"car": None, "parts": []}
        words = [w.rstrip("s") for w in part.lower().split() if len(w) > 2]
        parts = [p for p in self.parts[key]
                 if not words or any(w in f"{p['name']} {p['category']}".lower() for w in words)]
        return {"car": {"name": self.cars[key]["name"], "url": "/spares?car=hyundai-creta",
                        "engines": self.cars[key]["engines"]}, "parts": parts}

    async def search_help_center(self, query):
        q = set(query.lower().split())
        return [a for a in self.articles if q & set(f"{a['title']} {a['body']}".lower().replace(",", " ").split())]

    async def create_ticket(self, idempotency_key, customer_id, conversation_id, reason, summary):
        if idempotency_key not in self.tickets:
            self.tickets[idempotency_key] = {"id": str(100 + len(self.tickets)), "customer_id": customer_id,
                                             "conversation_id": conversation_id, "reason": reason, "summary": summary}
        return self.tickets[idempotency_key]["id"]
