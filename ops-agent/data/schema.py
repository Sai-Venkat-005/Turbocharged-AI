"""Tables shared by the Databricks loader and the local SQLite copy.

`booking_facts` is the one view the agent queries: a row per booking, with the
vehicle and part names joined in.
"""
SAMPLE_DIR_NAME = "sample"

# column -> (Databricks type, description). Descriptions become Unity Catalog comments.
TABLES = {
    "vehicles": ("Car models the workshop services (real catalog).", {
        "vehicle_id": ("INT", "Vehicle key"),
        "brand": ("STRING", "Car brand, e.g. Hyundai"),
        "model": ("STRING", "Car model, e.g. Creta"),
        "body_type": ("STRING", "Body type"),
        "service_price": ("INT", "Starting service price in INR"),
    }),
    "parts": ("Spare parts catalog (real catalog, indicative prices).", {
        "part_id": ("INT", "Part key"),
        "part_name": ("STRING", "Part name"),
        "category": ("STRING", "Part category, e.g. brakes"),
        "price": ("INT", "List price in INR"),
    }),
    "bookings": ("SAMPLE DATA: invented service bookings and part orders, not real customers.", {
        "booking_id": ("INT", "Booking key"),
        "customer_id": ("STRING", "Invented customer key; no personal details"),
        "area": ("STRING", "Customer area around Hyderabad"),
        "kind": ("STRING", "service = service package, spare = part order"),
        "vehicle_id": ("INT", "Customer's vehicle"),
        "part_id": ("INT", "Ordered part; empty for services"),
        "package": ("STRING", "Service package; empty for part orders"),
        "amount": ("INT", "Booking value in INR"),
        "status": ("STRING", "Pending, Approved or Rejected"),
        "has_payment_ref": ("INT", "1 if the customer submitted a payment reference"),
        "booked_on": ("DATE", "Date the booking was made"),
    }),
}

# {ns} is "catalog.schema." on Databricks and empty in SQLite. Runs on both.
FACTS_SELECT = """
SELECT b.booking_id, b.customer_id, b.area, b.kind, b.package, b.amount, b.status, b.has_payment_ref,
       b.booked_on, SUBSTR(CAST(b.booked_on AS {text}), 1, 7) AS month,
       v.brand, v.brand || ' ' || v.model AS vehicle, p.part_name, p.category AS part_category
FROM {ns}bookings b
JOIN {ns}vehicles v ON v.vehicle_id = b.vehicle_id
LEFT JOIN {ns}parts p ON p.part_id = b.part_id
"""
