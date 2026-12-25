"""Generate the SAMPLE business data the insights agent answers from.

Everything about customers and bookings here is invented. Only the catalog
(car models, parts, list prices) is real: it is read from the web app's local
SQLite file, and nothing else in that file is touched. The output has no names,
emails, phone numbers or registration numbers.

    .venv/bin/python -m data.generate      # rewrites data/sample/*.csv

The seed is fixed, so the same catalog always gives the same files.
"""
import csv
import random
import sqlite3
from datetime import date, timedelta
from pathlib import Path

HERE = Path(__file__).parent
OUT = HERE / "sample"
APP_DB = HERE.parent.parent / "server" / "data" / "turbocharged.db"

START, END = date(2026, 1, 1), date(2026, 12, 20)
BOOKINGS, CUSTOMERS = 1200, 420
AREAS = {"Abdullapurmet": 5, "Hayathnagar": 5, "LB Nagar": 4, "Vanasthalipuram": 4,
         "Ramoji Film City": 2, "Choutuppal": 2, "Ibrahimpatnam": 2, "Uppal": 1}
PACKAGES = [("Essential", 1.0, 50), ("Comprehensive", 1.6, 35), ("Premium Care", 2.3, 15)]
# Demand per month relative to average: busier before summer and in the monsoon.
SEASON = {1: .8, 2: .8, 3: 1.0, 4: 1.1, 5: 1.0, 6: 1.3, 7: 1.4, 8: 1.2, 9: 1.0, 10: 1.2, 11: 1.0, 12: 1.0}


def package_price(service_price: int, factor: float) -> int:
    """Same rounding as packagesFor() in server/lib/catalog.js."""
    return int(service_price * factor / 50 + 0.5) * 50 - 1


def read_catalog(path: Path):
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    vehicles = db.execute(
        """SELECT c.id, b.name, c.model, c.body_type, c.service_price, COALESCE(c.sales_units, 15000)
           FROM cars c JOIN brands b ON b.id = c.brand_id ORDER BY c.id""").fetchall()
    parts = db.execute("SELECT id, name, category, spare_cost FROM spares ORDER BY id").fetchall()
    fits: dict[int, list[int]] = {}
    for spare_id, car_id in db.execute("SELECT spare_id, car_id FROM spare_fitments ORDER BY 1, 2"):
        fits.setdefault(car_id, []).append(spare_id)
    db.close()
    return vehicles, parts, fits


def make_bookings(vehicles, parts, fits, seed: int = 2026):
    rng = random.Random(seed)
    price_of = {p[0]: p[3] for p in parts}
    days = [START + timedelta(d) for d in range((END - START).days + 1)]
    # Slow growth through the year, seasonality, and quiet Sundays.
    day_weights = [SEASON[d.month] * (1 + i / 500) * (.35 if d.weekday() == 6 else 1) for i, d in enumerate(days)]
    customers = [(f"C{n:04d}", rng.choices(vehicles, [v[5] for v in vehicles])[0],
                  rng.choices(list(AREAS), list(AREAS.values()))[0]) for n in range(1, CUSTOMERS + 1)]
    rows = []
    for booked_on in sorted(rng.choices(days, day_weights, k=BOOKINGS)):
        customer_id, vehicle, area = rng.choice(customers)
        is_part = bool(fits.get(vehicle[0])) and rng.random() < .3
        if is_part:
            part_id = rng.choice(fits[vehicle[0]])
            kind, package, amount = "spare", "", price_of[part_id]
        else:
            name, factor, _ = rng.choices(PACKAGES, [p[2] for p in PACKAGES])[0]
            kind, package, part_id, amount = "service", name, "", package_price(vehicle[4], factor)
        # Only recent requests can still be waiting for approval.
        if (END - booked_on).days <= 14 and rng.random() < .4:
            status = "Pending"
        else:
            status = "Rejected" if rng.random() < (.12 if is_part else .07) else "Approved"
        paid = status == "Approved" and rng.random() < .9 or status == "Pending" and rng.random() < .3
        rows.append([len(rows) + 1, customer_id, area, kind, vehicle[0], part_id, package, amount,
                     status, int(paid), booked_on.isoformat()])
    return rows


def write(name: str, header: list[str], rows) -> None:
    with open(OUT / f"{name}.csv", "w", newline="") as f:
        out = csv.writer(f, lineterminator="\n")
        out.writerow(header)
        out.writerows(rows)
    print(f"{name}: {len(rows)} rows")


def main() -> None:
    if not APP_DB.exists():
        raise SystemExit(f"{APP_DB} not found: run `npm run setup` in server/ first.")
    vehicles, parts, fits = read_catalog(APP_DB)
    OUT.mkdir(exist_ok=True)
    write("vehicles", ["vehicle_id", "brand", "model", "body_type", "service_price"], [v[:5] for v in vehicles])
    write("parts", ["part_id", "part_name", "category", "price"], parts)
    write("bookings", ["booking_id", "customer_id", "area", "kind", "vehicle_id", "part_id", "package", "amount",
                       "status", "has_payment_ref", "booked_on"], make_bookings(vehicles, parts, fits))


if __name__ == "__main__":
    main()
