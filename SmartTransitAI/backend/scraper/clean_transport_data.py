"""Transport data cleaning, validation, and organisation pipeline for SmartTransit AI.

Reads raw JSON transport data (when available), validates coordinates, names,
route references, and sequences, detects exact and possible duplicate stops,
preserves source metadata and verification status, and outputs structured JSON
files plus a data quality report ready for Phase 7 (Supabase).
"""

import argparse
import hashlib
import json
import math
import re
import sys
from collections import Counter
from datetime import datetime, timezone
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any


ALLOWED_VERIFICATION_STATUSES = {"verified", "unverified"}


def normalize_whitespace(value: Any) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value)).strip()


def normalize_stop_name(name: Any) -> str:
    cleaned = normalize_whitespace(name)
    if not cleaned:
        return ""
    # Preserve acronyms while tidying casing
    return " ".join(
        word if word.isupper() and len(word) > 1 else word.capitalize()
        for word in cleaned.split(" ")
    )


def parse_coordinate(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num):
        return None
    return num


def is_valid_lat_lng(lat: Any, lng: Any) -> tuple[bool, float | None, float | None]:
    parsed_lat = parse_coordinate(lat)
    parsed_lng = parse_coordinate(lng)
    if parsed_lat is None or parsed_lng is None:
        return False, None, None
    if not (-90.0 <= parsed_lat <= 90.0 and -180.0 <= parsed_lng <= 180.0):
        return False, None, None
    return True, round(parsed_lat, 6), round(parsed_lng, 6)


def haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def resolve_verification_status(raw_status: Any) -> str:
    """Never promotes unverified or unknown records to verified."""
    normalized = normalize_whitespace(raw_status).lower()
    if normalized == "verified":
        return "verified"
    return "unverified"


def make_internal_id(prefix: str, seed: str) -> str:
    digest = hashlib.sha1(seed.encode("utf-8")).hexdigest()[:10]
    return f"{prefix}_{digest}"


def extract_raw_groups(raw_payload: Any) -> tuple[list[dict], list[dict], list[dict]]:
    """Supports either a dict with typed lists or a flat list of typed records."""
    if isinstance(raw_payload, dict):
        stops = raw_payload.get("bus_stops", [])
        routes = raw_payload.get("bus_routes", [])
        route_stops = raw_payload.get("route_stops", [])
        if not all(isinstance(x, list) for x in (stops, routes, route_stops)):
            raise ValueError(
                "JSON object fields 'bus_stops', 'bus_routes', and 'route_stops' must be lists."
            )
        return stops, routes, route_stops

    if isinstance(raw_payload, list):
        stops, routes, route_stops = [], [], []
        for item in raw_payload:
            if not isinstance(item, dict):
                raise ValueError("Every item in raw JSON list must be an object.")
            record_type = normalize_whitespace(item.get("record_type", "")).lower()
            if record_type in ("bus_route", "route"):
                routes.append(item)
            elif record_type in ("route_stop", "stop_sequence"):
                route_stops.append(item)
            else:
                stops.append(item)
        return stops, routes, route_stops

    raise ValueError("Raw JSON root must be a list or an object.")


def clean_transport_payload(raw_payload: Any) -> dict[str, Any]:
    raw_stops, raw_routes, raw_route_stops = extract_raw_groups(raw_payload)
    total_raw = len(raw_stops) + len(raw_routes) + len(raw_route_stops)

    bus_stops: list[dict] = []
    bus_routes: list[dict] = []
    route_stops: list[dict] = []
    rejected_records: list[dict] = []

    missing_fields: Counter[str] = Counter()
    records_by_source: Counter[str] = Counter()
    invalid_coordinates_count = 0
    duplicate_records_count = 0
    possible_duplicate_stops: list[dict] = []

    seen_stop_exact: set[tuple] = set()
    seen_stop_ids: set[str] = set()
    seen_route_exact: set[tuple] = set()
    seen_route_ids: set[str] = set()
    seen_route_stop_exact: set[tuple] = set()

    # 1. Clean Bus Stops
    for raw in raw_stops:
        if not isinstance(raw, dict):
            rejected_records.append(
                {
                    "record_type": "bus_stop",
                    "raw_record": raw,
                    "rejection_reason": "invalid_record_type",
                    "verification_status": "rejected",
                }
            )
            continue

        source_url = normalize_whitespace(raw.get("source_url")) or None
        collected_at = normalize_whitespace(raw.get("collected_at")) or None
        records_by_source[source_url or "unknown_source"] += 1

        stop_name = normalize_stop_name(raw.get("stop_name") or raw.get("name"))
        if not stop_name:
            missing_fields["stop_name"] += 1
            rejected_records.append(
                {
                    "record_type": "bus_stop",
                    "raw_record": raw,
                    "rejection_reason": "missing_stop_name",
                    "source_url": source_url,
                    "collected_at": collected_at,
                    "verification_status": "rejected",
                }
            )
            continue

        raw_lat = raw.get("latitude", raw.get("lat"))
        raw_lng = raw.get("longitude", raw.get("lng", raw.get("lon")))
        valid_coords, lat, lng = is_valid_lat_lng(raw_lat, raw_lng)
        if not valid_coords:
            if raw_lat is None or raw_lng is None:
                missing_fields["coordinates"] += 1
                reason = "missing_coordinates"
            else:
                invalid_coordinates_count += 1
                reason = "invalid_coordinates"
            rejected_records.append(
                {
                    "record_type": "bus_stop",
                    "raw_record": raw,
                    "rejection_reason": reason,
                    "source_url": source_url,
                    "collected_at": collected_at,
                    "verification_status": "rejected",
                }
            )
            continue

        exact_key = (stop_name.lower(), lat, lng, source_url or "")
        if exact_key in seen_stop_exact:
            duplicate_records_count += 1
            continue
        seen_stop_exact.add(exact_key)

        original_id = normalize_whitespace(raw.get("stop_id") or raw.get("id")) or None
        stop_id = original_id or make_internal_id(
            "stop", f"{stop_name.lower()}|{lat}|{lng}"
        )
        verification_status = resolve_verification_status(
            raw.get("verification_status")
        )

        # Detect possible duplicate bus stops (similar name & close coordinates)
        for existing in bus_stops:
            name_ratio = SequenceMatcher(
                None, stop_name.lower(), existing["stop_name"].lower()
            ).ratio()
            dist_m = haversine_meters(
                lat, lng, existing["latitude"], existing["longitude"]
            )
            if name_ratio >= 0.85 and dist_m <= 50.0:
                possible_duplicate_stops.append(
                    {
                        "stop_id": stop_id,
                        "stop_name": stop_name,
                        "matches_stop_id": existing["stop_id"],
                        "matches_stop_name": existing["stop_name"],
                        "name_similarity": round(name_ratio, 2),
                        "distance_meters": round(dist_m, 1),
                    }
                )
                break

        stop_record = {
            "stop_id": stop_id,
            "stop_name": stop_name,
            "latitude": lat,
            "longitude": lng,
            "source_url": source_url,
            "collected_at": collected_at,
            "verification_status": verification_status,
        }
        if original_id is None:
            stop_record["id_generated"] = True
        else:
            stop_record["source_stop_id"] = original_id

        bus_stops.append(stop_record)
        seen_stop_ids.add(stop_id)

    # 2. Clean Bus Routes (never inferred from bus stops alone)
    for raw in raw_routes:
        if not isinstance(raw, dict):
            rejected_records.append(
                {
                    "record_type": "bus_route",
                    "raw_record": raw,
                    "rejection_reason": "invalid_record_type",
                    "verification_status": "rejected",
                }
            )
            continue

        source_url = normalize_whitespace(raw.get("source_url")) or None
        collected_at = normalize_whitespace(raw.get("collected_at")) or None
        records_by_source[source_url or "unknown_source"] += 1

        route_name = normalize_whitespace(raw.get("route_name") or raw.get("name"))
        original_route_id = (
            normalize_whitespace(raw.get("route_id") or raw.get("id")) or None
        )
        if not route_name:
            missing_fields["route_name"] += 1
            rejected_records.append(
                {
                    "record_type": "bus_route",
                    "raw_record": raw,
                    "rejection_reason": "missing_route_name",
                    "source_url": source_url,
                    "collected_at": collected_at,
                    "verification_status": "rejected",
                }
            )
            continue

        exact_key = (route_name.lower(), original_route_id or "", source_url or "")
        if exact_key in seen_route_exact:
            duplicate_records_count += 1
            continue
        seen_route_exact.add(exact_key)

        route_id = original_route_id or make_internal_id(
            "route", f"{route_name.lower()}|{source_url or ''}"
        )
        verification_status = resolve_verification_status(
            raw.get("verification_status")
        )

        route_record = {
            "route_id": route_id,
            "route_name": route_name,
            "source_url": source_url,
            "collected_at": collected_at,
            "verification_status": verification_status,
        }
        if original_route_id is None:
            route_record["id_generated"] = True
        else:
            route_record["source_route_id"] = original_route_id

        bus_routes.append(route_record)
        seen_route_ids.add(route_id)

    # 3. Clean Route Stops (validate route_id, stop_id, and stop_sequence)
    for raw in raw_route_stops:
        if not isinstance(raw, dict):
            rejected_records.append(
                {
                    "record_type": "route_stop",
                    "raw_record": raw,
                    "rejection_reason": "invalid_record_type",
                    "verification_status": "rejected",
                }
            )
            continue

        source_url = normalize_whitespace(raw.get("source_url")) or None
        records_by_source[source_url or "unknown_source"] += 1

        route_id = normalize_whitespace(raw.get("route_id"))
        stop_id = normalize_whitespace(raw.get("stop_id"))
        raw_seq = raw.get("stop_sequence")

        if not route_id:
            missing_fields["route_id"] += 1
            rejected_records.append(
                {
                    "record_type": "route_stop",
                    "raw_record": raw,
                    "rejection_reason": "missing_route_id",
                    "verification_status": "rejected",
                }
            )
            continue

        if not stop_id:
            missing_fields["stop_id"] += 1
            rejected_records.append(
                {
                    "record_type": "route_stop",
                    "raw_record": raw,
                    "rejection_reason": "missing_stop_id",
                    "verification_status": "rejected",
                }
            )
            continue

        if raw_seq is None or isinstance(raw_seq, bool):
            missing_fields["stop_sequence"] += 1
            rejected_records.append(
                {
                    "record_type": "route_stop",
                    "raw_record": raw,
                    "rejection_reason": "missing_route_sequence",
                    "verification_status": "rejected",
                }
            )
            continue

        try:
            stop_sequence = int(raw_seq)
            if stop_sequence < 1:
                raise ValueError("stop_sequence must be >= 1")
        except (TypeError, ValueError):
            rejected_records.append(
                {
                    "record_type": "route_stop",
                    "raw_record": raw,
                    "rejection_reason": "invalid_route_sequence",
                    "verification_status": "rejected",
                }
            )
            continue

        if route_id not in seen_route_ids:
            rejected_records.append(
                {
                    "record_type": "route_stop",
                    "raw_record": raw,
                    "rejection_reason": "invalid_route_reference",
                    "verification_status": "rejected",
                }
            )
            continue

        if stop_id not in seen_stop_ids:
            rejected_records.append(
                {
                    "record_type": "route_stop",
                    "raw_record": raw,
                    "rejection_reason": "invalid_stop_reference",
                    "verification_status": "rejected",
                }
            )
            continue

        exact_key = (route_id, stop_id, stop_sequence)
        if exact_key in seen_route_stop_exact:
            duplicate_records_count += 1
            continue
        seen_route_stop_exact.add(exact_key)

        route_stops.append(
            {
                "route_id": route_id,
                "stop_id": stop_id,
                "stop_sequence": stop_sequence,
                "verification_status": resolve_verification_status(
                    raw.get("verification_status")
                ),
            }
        )

    valid_records = bus_stops + bus_routes + route_stops
    verified_count = sum(
        1 for r in valid_records if r["verification_status"] == "verified"
    )
    unverified_count = sum(
        1 for r in valid_records if r["verification_status"] == "unverified"
    )

    cleaned_at = datetime.now(timezone.utc).isoformat()

    quality_report = {
        "cleaned_at": cleaned_at,
        "total_raw_records": total_raw,
        "valid_records": len(valid_records),
        "rejected_records": len(rejected_records),
        "duplicate_records": duplicate_records_count,
        "possible_duplicate_stops": possible_duplicate_stops,
        "missing_fields": dict(missing_fields),
        "invalid_coordinates": invalid_coordinates_count,
        "unverified_records": unverified_count,
        "verification_breakdown": {
            "verified": verified_count,
            "unverified": unverified_count,
            "rejected": len(rejected_records),
        },
        "records_by_source": dict(records_by_source),
    }

    transport_cleaned = {
        "cleaned_at": cleaned_at,
        "summary": {
            "bus_stops": len(bus_stops),
            "bus_routes": len(bus_routes),
            "route_stops": len(route_stops),
            "rejected_records": len(rejected_records),
        },
        "bus_stops": bus_stops,
        "bus_routes": bus_routes,
        "route_stops": route_stops,
    }

    return {
        "transport_cleaned": transport_cleaned,
        "bus_stops": bus_stops,
        "bus_routes": bus_routes,
        "route_stops": route_stops,
        "rejected_records": rejected_records,
        "data_quality_report": quality_report,
    }


def clean_file(input_path: Path, output_dir: Path) -> dict[str, Any]:
    if not input_path.exists():
        raise FileNotFoundError(f"Raw transport data file not found: {input_path}")

    raw_text = input_path.read_text(encoding="utf-8")
    if not raw_text.strip():
        raw_payload: Any = []
    else:
        raw_payload = json.loads(raw_text)

    outputs = clean_transport_payload(raw_payload)
    output_dir.mkdir(parents=True, exist_ok=True)

    file_map = {
        "transport_cleaned.json": outputs["transport_cleaned"],
        "bus_stops.json": outputs["bus_stops"],
        "bus_routes.json": outputs["bus_routes"],
        "route_stops.json": outputs["route_stops"],
        "rejected_records.json": outputs["rejected_records"],
        "data_quality_report.json": outputs["data_quality_report"],
    }

    for filename, data in file_map.items():
        (output_dir / filename).write_text(
            json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8"
        )

    return outputs


def main() -> int:
    default_data_dir = Path(__file__).resolve().parent.parent / "data"
    parser = argparse.ArgumentParser(
        description="Clean and validate SmartTransit AI raw transport JSON data."
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=default_data_dir / "raw_transport_data.json",
        help="Path to raw JSON transport file.",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=default_data_dir,
        help="Directory to write cleaned JSON files and data_quality_report.json.",
    )
    args = parser.parse_args()

    try:
        outputs = clean_file(args.input, args.output_dir)
    except FileNotFoundError as exc:
        print(f"[INFO] {exc}")
        return 1
    except (json.JSONDecodeError, ValueError) as exc:
        print(f"[ERROR] Invalid raw JSON input: {exc}")
        return 1

    report = outputs["data_quality_report"]
    print(
        f"[SUCCESS] Cleaned {report['total_raw_records']} raw records -> "
        f"{report['valid_records']} valid, {report['rejected_records']} rejected, "
        f"{report['duplicate_records']} duplicates."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
