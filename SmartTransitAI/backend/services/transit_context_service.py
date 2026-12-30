"""Retrieves targeted Chhatrapati Sambhajinagar transport context from Supabase
for grounding Gemini chatbot responses.

- Uses filtered queries with sensible limits (avoids unnecessary full-table dumps).
- Only treats routes with verification_status == 'verified' as confirmed recommendations.
- Never invents routes, stops, sequences, fares, or timings.
- Handles Supabase errors gracefully without exposing credentials.
"""

import re
from typing import Any

from database.supabase_client import get_supabase_client, is_supabase_configured
from services.app_config import is_demo_mode_enabled

_STOP_WORDS = {
    "a", "an", "the", "is", "are", "was", "were", "be", "to", "from", "in",
    "on", "at", "for", "of", "and", "or", "by", "with", "about", "what", "which",
    "where", "when", "how", "can", "could", "tell", "me", "please", "give",
    "show", "list", "all", "any", "available", "there", "do", "does", "you",
    "have", "my", "bus", "buses", "route", "routes", "stop", "stops", "station",
    "timing", "timings", "time", "schedule", "fare", "fares", "ticket", "price",
    "between", "intermediate", "middle", "next", "go", "goes", "going", "travel",
    "get", "reach", "chhatrapati", "sambhajinagar", "aurangabad", "maharashtra",
    "city", "public", "transport", "hi", "hello", "hey", "thanks", "thank",
}


def extract_search_terms(message: str, max_terms: int = 5) -> list[str]:
    """Extract simple alphanumeric location/route keywords from a user query."""
    cleaned = re.sub(r"[^a-zA-Z0-9\s-]", " ", (message or "").lower())
    terms: list[str] = []
    seen: set[str] = set()
    for token in cleaned.split():
        token = token.strip("-")
        if len(token) < 3 or token in _STOP_WORDS or token in seen:
            continue
        seen.add(token)
        terms.append(token)
        if len(terms) >= max_terms:
            break
    return terms


def _is_general_stop_query(message: str) -> bool:
    lower = (message or "").lower()
    return any(
        phrase in lower
        for phrase in (
            "bus stop",
            "bus stops",
            "available stop",
            "which stop",
            "list stop",
            "what stop",
        )
    )


def fetch_relevant_transit_data(message: str) -> dict[str, Any]:
    """Fetch filtered stops, verified routes, and ordered route_stops from Supabase."""
    result: dict[str, Any] = {
        "database_available": False,
        "error": None,
        "bus_stops": [],
        "total_matching_stops": 0,
        "verified_routes": [],
        "route_stops": [],
    }

    if not is_supabase_configured():
        result["error"] = "Supabase is not configured on the server."
        return result

    terms = extract_search_terms(message)
    general_stops = _is_general_stop_query(message)

    try:
        client = get_supabase_client()
        result["database_available"] = True

        # 1. Filtered bus_stops query
        stops_query = client.table("bus_stops").select(
            "id,name,latitude,longitude,city"
        )
        if terms:
            or_filter = ",".join(f"name.ilike.%{t}%" for t in terms)
            stops_resp = stops_query.or_(or_filter).order("name").limit(15).execute()
            stops = stops_resp.data if isinstance(stops_resp.data, list) else []
        else:
            stops = []

        # If user asked generally about available stops and keyword filter found none,
        # return a capped sample ordered by name.
        if not stops and general_stops:
            sample_resp = (
                client.table("bus_stops")
                .select("id,name,latitude,longitude,city")
                .order("name")
                .limit(20)
                .execute()
            )
            stops = sample_resp.data if isinstance(sample_resp.data, list) else []

        result["bus_stops"] = stops
        result["total_matching_stops"] = len(stops)

        # 2. Filtered bus_routes query (verified only unless DEMO_MODE=true)
        demo_mode = is_demo_mode_enabled()
        routes_query = client.table("bus_routes").select(
            "id,route_number,source,destination,description,verification_status"
        )
        if not demo_mode:
            routes_query = routes_query.eq("verification_status", "verified")
        if terms:
            route_or = ",".join(
                f"{col}.ilike.%{t}%"
                for t in terms
                for col in ("route_number", "source", "destination", "description")
            )
            routes_resp = routes_query.or_(route_or).order("route_number").limit(10).execute()
        else:
            routes_resp = routes_query.order("route_number").limit(10).execute()

        matched_routes = routes_resp.data if isinstance(routes_resp.data, list) else []
        result["verified_routes"] = matched_routes
        result["demo_mode"] = demo_mode

        # 3. Ordered intermediate stops for matched routes
        if matched_routes:
            route_ids = [r["id"] for r in matched_routes if r.get("id") is not None]
            if route_ids:
                rs_resp = (
                    client.table("route_stops")
                    .select(
                        "route_id,stop_id,stop_order,bus_stops(id,name,latitude,longitude,city)"
                    )
                    .in_("route_id", route_ids)
                    .order("route_id")
                    .order("stop_order")
                    .execute()
                )
                result["route_stops"] = (
                    rs_resp.data if isinstance(rs_resp.data, list) else []
                )
    except Exception:
        result["database_available"] = False
        result["error"] = "Unable to retrieve transport records from the database right now."
        result["bus_stops"] = []
        result["verified_routes"] = []
        result["route_stops"] = []

    return result


def format_transit_context(data: dict[str, Any]) -> str:
    """Format retrieved Supabase data into a clean factual context block for Gemini."""
    if not data.get("database_available"):
        return (
            "DATABASE STATUS: Unavailable\n"
            "NOTE: Could not query the transport database. Do NOT invent bus stops, "
            "routes, sequences, fares, or timings."
        )

    lines: list[str] = ["DATABASE CONTEXT (Supabase — Chhatrapati Sambhajinagar):"]

    # Bus stops section
    stops = data.get("bus_stops", [])
    if stops:
        lines.append(f"\nMATCHING BUS STOPS ({len(stops)} shown):")
        for s in stops:
            lines.append(
                f"- Stop ID {s.get('id')}: {s.get('name')} | "
                f"Lat: {s.get('latitude')}, Lng: {s.get('longitude')} | "
                f"City: {s.get('city')}"
            )
    else:
        lines.append("\nMATCHING BUS STOPS: None matched this query.")

    # Verified routes section
    routes = data.get("verified_routes", [])
    route_stops = data.get("route_stops", [])
    stops_by_route: dict[Any, list[dict[str, Any]]] = {}
    for rs in route_stops:
        stops_by_route.setdefault(rs.get("route_id"), []).append(rs)

    if routes:
        verified_only = [r for r in routes if r.get("verification_status") == "verified"]
        demo_only = [r for r in routes if r.get("verification_status") != "verified"]

        if verified_only:
            lines.append(f"\nVERIFIED BUS ROUTES ({len(verified_only)} found):")
            for r in verified_only:
                rid = r.get("id")
                desc = f" | Description: {r.get('description')}" if r.get("description") else ""
                lines.append(
                    f"- Route ID {rid}: Route {r.get('route_number')} | "
                    f"From: {r.get('source')} -> To: {r.get('destination')} | "
                    f"Status: verified{desc}"
                )
                seq = stops_by_route.get(rid, [])
                if seq:
                    ordered = sorted(seq, key=lambda x: x.get("stop_order", 0))
                    seq_text = " -> ".join(
                        f"#{rs.get('stop_order')} {(rs.get('bus_stops') or {}).get('name', 'Unknown')}"
                        for rs in ordered
                    )
                    lines.append(f"  Ordered Stops: {seq_text}")
                else:
                    lines.append("  Ordered Stops: Not available in database.")

        if demo_only:
            lines.append(
                f"\nFICTIONAL DEMO ROUTES ({len(demo_only)} found — DEMO_MODE=true; "
                "NOT real public bus services, for testing/demonstration ONLY):"
            )
            for r in demo_only:
                rid = r.get("id")
                desc = f" | Description: {r.get('description')}" if r.get("description") else ""
                lines.append(
                    f"- [DEMO / UNVERIFIED / FICTIONAL] Route ID {rid}: Route {r.get('route_number')} | "
                    f"From: {r.get('source')} -> To: {r.get('destination')} | "
                    f"Status: unverified (demo){desc}"
                )
                seq = stops_by_route.get(rid, [])
                if seq:
                    ordered = sorted(seq, key=lambda x: x.get("stop_order", 0))
                    seq_text = " -> ".join(
                        f"#{rs.get('stop_order')} {(rs.get('bus_stops') or {}).get('name', 'Unknown')}"
                        for rs in ordered
                    )
                    lines.append(f"  Demo Ordered Stops: {seq_text}")
                else:
                    lines.append("  Demo Ordered Stops: Not available.")
    else:
        lines.append(
            "\nVERIFIED BUS ROUTES: No verified routes matched or exist in the database right now. "
            "(Note: An empty route table means verified route data has not been added yet, "
            "NOT that no buses operate in the city.)"
        )

    lines.append(
        "\nUNAVAILABLE IN DATABASE: Live bus tracking, departure timings, timetables, and fares "
        "are NOT stored in this database."
    )
    return "\n".join(lines)


def build_transit_context(message: str) -> str:
    data = fetch_relevant_transit_data(message)
    return format_transit_context(data)
