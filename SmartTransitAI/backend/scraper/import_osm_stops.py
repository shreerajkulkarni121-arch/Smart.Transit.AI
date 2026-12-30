"""Fetch Chhatrapati Sambhajinagar bus stops/stations from OpenStreetMap Overpass API,
clean them using clean_transport_data.py, and optionally import into Supabase.

By default this script runs in DRY-RUN mode (no database writes).
Pass --commit to actually insert validated records into Supabase `bus_stops`.
"""

import argparse
import json
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from database.supabase_client import get_supabase_client, is_supabase_configured
from scraper.clean_transport_data import clean_file, haversine_meters, normalize_stop_name

CITY_NAME = "Chhatrapati Sambhajinagar"
OVERPASS_URL = "https://overpass-api.de/api/interpreter"

# Bounding box covering Chhatrapati Sambhajinagar city & nearby suburbs
# (south, west, north, east)
SOUTH, WEST, NORTH, EAST = 19.72, 75.15, 20.02, 75.55

DATA_DIR = BACKEND_ROOT / "data"
RAW_OUTPUT_PATH = DATA_DIR / "raw_transport_data.json"
IMPORT_REPORT_PATH = DATA_DIR / "osm_import_report.json"


def is_within_city_bbox(lat: float, lng: float) -> bool:
    return SOUTH <= lat <= NORTH and WEST <= lng <= EAST


def fetch_osm_bus_stops() -> list[dict[str, Any]]:
    query = (
        "[out:json][timeout:30];"
        "("
        f'node["highway"="bus_stop"]({SOUTH},{WEST},{NORTH},{EAST});'
        f'way["highway"="bus_stop"]({SOUTH},{WEST},{NORTH},{EAST});'
        f'node["amenity"="bus_station"]({SOUTH},{WEST},{NORTH},{EAST});'
        f'way["amenity"="bus_station"]({SOUTH},{WEST},{NORTH},{EAST});'
        f'node["public_transport"="platform"]["bus"="yes"]({SOUTH},{WEST},{NORTH},{EAST});'
        f'way["public_transport"="platform"]["bus"="yes"]({SOUTH},{WEST},{NORTH},{EAST});'
        f'node["public_transport"="stop_position"]["bus"="yes"]({SOUTH},{WEST},{NORTH},{EAST});'
        ");"
        "out center;"
    )

    data = urllib.parse.urlencode({"data": query}).encode("utf-8")
    req = urllib.request.Request(
        OVERPASS_URL,
        data=data,
        headers={
            "Accept": "application/json",
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "SmartTransitAI/0.1 (Chhatrapati Sambhajinagar Transit Research)",
        },
        method="POST",
    )

    with urllib.request.urlopen(req, timeout=45) as resp:
        payload = json.loads(resp.read().decode("utf-8"))

    return payload.get("elements", [])


def transform_osm_elements_to_raw(elements: list[dict[str, Any]]) -> dict[str, Any]:
    collected_at = datetime.now(timezone.utc).isoformat()
    raw_stops: list[dict[str, Any]] = []

    for el in elements:
        el_type = el.get("type")
        el_id = el.get("id")
        if not el_type or not el_id:
            continue

        if el_type == "node":
            lat, lng = el.get("lat"), el.get("lon")
        else:
            center = el.get("center") or {}
            lat, lng = center.get("lat"), center.get("lon")

        tags = el.get("tags") or {}
        raw_name = tags.get("name") or tags.get("name:en") or ""
        # Do NOT invent missing stop names — let clean_transport_data.py reject unnamed ones cleanly
        stop_name = raw_name.strip() if isinstance(raw_name, str) else ""

        raw_stops.append(
            {
                "stop_id": f"osm_{el_type}_{el_id}",
                "stop_name": stop_name,
                "latitude": lat,
                "longitude": lng,
                "city": CITY_NAME,
                "source_url": f"https://www.openstreetmap.org/{el_type}/{el_id}",
                "collected_at": collected_at,
                "verification_status": "unverified",
            }
        )

    return {"bus_stops": raw_stops, "bus_routes": [], "route_stops": []}


def filter_and_deduplicate_for_city(
    cleaned_stops: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    kept: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []

    for stop in cleaned_stops:
        lat = stop["latitude"]
        lng = stop["longitude"]
        norm_name = normalize_stop_name(stop["stop_name"]).lower()

        if not is_within_city_bbox(lat, lng):
            skipped.append({**stop, "skip_reason": "outside_city_bbox"})
            continue

        is_dup = False
        for existing in kept:
            ex_name = normalize_stop_name(existing["name"]).lower()
            dist_m = haversine_meters(lat, lng, existing["latitude"], existing["longitude"])
            if norm_name == ex_name and dist_m <= 50.0:
                is_dup = True
                break
            if dist_m <= 15.0:
                is_dup = True
                break

        if is_dup:
            skipped.append({**stop, "skip_reason": "duplicate_near_coordinate"})
            continue

        kept.append(
            {
                "name": stop["stop_name"],
                "latitude": lat,
                "longitude": lng,
                "city": CITY_NAME,
                "source_url": stop.get("source_url"),
                "stop_id": stop.get("stop_id"),
            }
        )

    return kept, skipped


def check_supabase_bus_stops_table() -> tuple[bool, str, list[dict[str, Any]]]:
    if not is_supabase_configured():
        return False, "Supabase credentials missing in backend/.env.", []

    try:
        client = get_supabase_client()
        resp = client.table("bus_stops").select("id,name,latitude,longitude,city").execute()
        rows = resp.data if isinstance(resp.data, list) else []
        return True, f"Table accessible ({len(rows)} existing rows).", rows
    except Exception as exc:
        return False, f"Failed to query Supabase bus_stops table: {exc}", []


def insert_into_supabase(
    candidates: list[dict[str, Any]], existing_rows: list[dict[str, Any]]
) -> tuple[int, int]:
    client = get_supabase_client()

    existing_keys = {
        (
            normalize_stop_name(r.get("name", "")).lower(),
            round(float(r["latitude"]), 5),
            round(float(r["longitude"]), 5),
            (r.get("city") or "").strip().lower(),
        )
        for r in existing_rows
        if r.get("latitude") is not None and r.get("longitude") is not None
    }

    to_insert = []
    skipped_existing = 0

    for item in candidates:
        key = (
            normalize_stop_name(item["name"]).lower(),
            round(float(item["latitude"]), 5),
            round(float(item["longitude"]), 5),
            item["city"].strip().lower(),
        )
        if key in existing_keys:
            skipped_existing += 1
            continue
        existing_keys.add(key)
        to_insert.append(
            {
                "name": item["name"],
                "latitude": item["latitude"],
                "longitude": item["longitude"],
                "city": item["city"],
            }
        )

    if to_insert:
        client.table("bus_stops").insert(to_insert).execute()

    return len(to_insert), skipped_existing


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch, clean, and import OSM bus stops into Supabase.")
    parser.add_argument(
        "--commit",
        action="store_true",
        help="Actually insert cleaned records into Supabase bus_stops (default is dry-run).",
    )
    parser.add_argument(
        "--use-existing-raw",
        action="store_true",
        help="Reuse existing backend/data/raw_transport_data.json instead of refetching Overpass.",
    )
    args = parser.parse_args()

    DATA_DIR.mkdir(parents=True, exist_ok=True)

    if args.use_existing_raw and RAW_OUTPUT_PATH.exists():
        raw_payload = json.loads(RAW_OUTPUT_PATH.read_text(encoding="utf-8"))
        fetched_count = len(raw_payload.get("bus_stops", []))
        print(f"[INFO] Loaded {fetched_count} raw records from {RAW_OUTPUT_PATH}")
    else:
        print("[INFO] Fetching mapped bus stops/stations from OpenStreetMap Overpass API...")
        elements = fetch_osm_bus_stops()
        fetched_count = len(elements)
        raw_payload = transform_osm_elements_to_raw(elements)
        RAW_OUTPUT_PATH.write_text(
            json.dumps(raw_payload, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        print(f"[SUCCESS] Fetched {fetched_count} OSM elements -> saved to {RAW_OUTPUT_PATH}")

    outputs = clean_file(RAW_OUTPUT_PATH, DATA_DIR)
    cleaned_stops = outputs["bus_stops"]
    clean_report = outputs["data_quality_report"]

    ready_stops, extra_skipped = filter_and_deduplicate_for_city(cleaned_stops)

    table_ok, table_msg, existing_rows = check_supabase_bus_stops_table()
    print(f"[INFO] Supabase bus_stops check: {table_msg}")

    inserted_count = 0
    skipped_existing_count = 0
    if args.commit:
        if not table_ok:
            print(f"[ERROR] Cannot insert: {table_msg}")
            return 1
        inserted_count, skipped_existing_count = insert_into_supabase(
            ready_stops, existing_rows
        )
        print(
            f"[SUCCESS] Inserted {inserted_count} new records into Supabase "
            f"(skipped {skipped_existing_count} already existing)."
        )
    else:
        print("[DRY-RUN] No records inserted into Supabase. Re-run with --commit to insert.")

    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "city": CITY_NAME,
        "source": "OpenStreetMap Overpass API",
        "mode": "commit" if args.commit else "dry_run",
        "total_fetched": fetched_count,
        "after_clean_transport_data": len(cleaned_stops),
        "rejected_by_cleaner": clean_report["rejected_records"],
        "cleaner_duplicates": clean_report["duplicate_records"],
        "skipped_outside_or_nearby_dup": len(extra_skipped),
        "ready_for_supabase": len(ready_stops),
        "supabase_table_accessible": table_ok,
        "supabase_existing_rows_before": len(existing_rows),
        "inserted_into_supabase": inserted_count,
        "skipped_already_in_supabase": skipped_existing_count,
        "sample_ready_stops": [
            {
                "name": s["name"],
                "latitude": s["latitude"],
                "longitude": s["longitude"],
                "city": s["city"],
            }
            for s in ready_stops[:5]
        ],
    }

    IMPORT_REPORT_PATH.write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
