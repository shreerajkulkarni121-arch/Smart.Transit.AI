import re

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from database.supabase_client import get_supabase_client, is_supabase_configured
from services.app_config import annotate_route, is_demo_mode_enabled
from services.chat_service import ChatServiceError, generate_chat_reply

router = APIRouter()

_ADDRESS_NOISE_WORDS = {
    "chhatrapati", "sambhajinagar", "aurangabad", "district", "maharashtra",
    "india", "road", "highway", "bypass", "street", "lane", "colony", "nagar",
    "midc", "bus", "stop", "station", "near", "opposite", "current", "location",
    "the", "and", "for", "with", "from", "to", "in", "at", "of",
}


class ChatRequest(BaseModel):
    message: str


def _normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", " ", (text or "").lower())).strip()


def _extract_tokens(text: str) -> list[str]:
    norm = _normalize_text(text)
    tokens: list[str] = []
    seen: set[str] = set()
    for word in norm.split():
        if len(word) < 3 or word.isdigit() or word in _ADDRESS_NOISE_WORDS or word in seen:
            continue
        seen.add(word)
        tokens.append(word)
    return tokens


def _text_matches_stop(query: str, stop_name: str) -> bool:
    """Flexible matching between a user/GPS address string and a DB stop name."""
    norm_query = _normalize_text(query)
    norm_stop = _normalize_text(stop_name)
    if not norm_query or not norm_stop:
        return False

    # Direct containment either way (handles full GPS addresses containing a stop name)
    if norm_stop in norm_query or norm_query in norm_stop:
        return True

    # Meaningful token overlap (handles "Shendra" <-> "Shendra Stop", "Harsul" <-> "Harsul T-point Bus Stop")
    query_tokens = _extract_tokens(norm_query)
    stop_tokens = _extract_tokens(norm_stop)
    if not query_tokens or not stop_tokens:
        return False

    return bool(set(query_tokens) & set(stop_tokens))


def _route_matches_query(route: dict, origin: str, destination: str) -> bool:
    """Matches origin/destination against source, destination, and ordered intermediate stops
    in either direction."""
    stop_names = [
        route.get("source", ""),
        route.get("destination", ""),
        *[s.get("name", "") for s in route.get("stops", [])],
    ]
    unique_names = [n for n in dict.fromkeys(stop_names) if n]

    origin_clean = (origin or "").strip()
    dest_clean = (destination or "").strip()

    if origin_clean and dest_clean:
        origin_hits = {n for n in unique_names if _text_matches_stop(origin_clean, n)}
        dest_hits = {n for n in unique_names if _text_matches_stop(dest_clean, n)}
        if not origin_hits or not dest_hits:
            return False
        # Require at least one pair of distinct matched stops (supports both directions)
        return any(o != d for o in origin_hits for d in dest_hits) or len(origin_hits) == 1

    if origin_clean:
        return any(_text_matches_stop(origin_clean, n) for n in unique_names)

    if dest_clean:
        return any(_text_matches_stop(dest_clean, n) for n in unique_names)

    return True


def _attach_route_stops(client, routes: list[dict]) -> list[dict]:
    """Attach ordered stops and valid [lat, lng] coordinates from route_stops."""
    if not routes:
        return []

    route_ids = [r["id"] for r in routes if r.get("id") is not None]
    stops_by_route: dict[int, list[dict]] = {}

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
        for row in rs_resp.data if isinstance(rs_resp.data, list) else []:
            bs = row.get("bus_stops") or {}
            lat = bs.get("latitude")
            lng = bs.get("longitude")
            stops_by_route.setdefault(row["route_id"], []).append(
                {
                    "stop_id": row.get("stop_id"),
                    "stop_order": row.get("stop_order"),
                    "name": bs.get("name"),
                    "latitude": lat,
                    "longitude": lng,
                    "city": bs.get("city"),
                }
            )

    enriched: list[dict] = []
    for row in routes:
        ordered_stops = sorted(
            stops_by_route.get(row["id"], []),
            key=lambda s: s.get("stop_order") or 0,
        )
        coordinates = [
            [s["latitude"], s["longitude"]]
            for s in ordered_stops
            if isinstance(s.get("latitude"), (int, float))
            and isinstance(s.get("longitude"), (int, float))
        ]
        annotated = annotate_route(row)
        annotated["stops"] = ordered_stops
        annotated["coordinates"] = coordinates
        enriched.append(annotated)

    return enriched


@router.get("/stops")
def get_stops():
    if not is_supabase_configured():
        raise HTTPException(status_code=503, detail="Supabase is not configured.")
    client = get_supabase_client()
    response = (
        client.table("bus_stops")
        .select("id,name,latitude,longitude,city")
        .order("name")
        .execute()
    )
    rows = response.data if isinstance(response.data, list) else []
    return {"stops": rows, "count": len(rows)}


@router.get("/routes")
def get_routes(origin: str = "", destination: str = ""):
    if not is_supabase_configured():
        raise HTTPException(status_code=503, detail="Supabase is not configured.")
    demo_mode = is_demo_mode_enabled()
    client = get_supabase_client()
    query = (
        client.table("bus_routes")
        .select(
            "id,route_number,source,destination,description,city,verification_status,created_at"
        )
        .order("route_number")
    )
    if not demo_mode:
        query = query.eq("verification_status", "verified")
    response = query.execute()
    raw_rows = response.data if isinstance(response.data, list) else []
    all_routes = _attach_route_stops(client, raw_rows)

    has_filter = bool(origin.strip() or destination.strip())
    matched = (
        [r for r in all_routes if _route_matches_query(r, origin, destination)]
        if has_filter
        else all_routes
    )

    result = {
        "routes": matched,
        "count": len(matched),
        "demo_mode": demo_mode,
    }
    if demo_mode and has_filter and not matched:
        result["available_demo_routes"] = [r for r in all_routes if r.get("is_demo")]

    return result


@router.get("/routes/{route_id}/stops")
def get_route_stops(route_id: int):
    if not is_supabase_configured():
        raise HTTPException(status_code=503, detail="Supabase is not configured.")
    demo_mode = is_demo_mode_enabled()
    client = get_supabase_client()
    route_check = (
        client.table("bus_routes")
        .select("id,route_number,source,destination,verification_status")
        .eq("id", route_id)
        .execute()
    )
    if not route_check.data:
        raise HTTPException(status_code=404, detail="Bus route not found.")

    route_row = annotate_route(route_check.data[0])
    if not demo_mode and route_row["is_demo"]:
        raise HTTPException(status_code=404, detail="Bus route not found.")

    response = (
        client.table("route_stops")
        .select("id,route_id,stop_id,stop_order,bus_stops(id,name,latitude,longitude,city)")
        .eq("route_id", route_id)
        .order("stop_order")
        .execute()
    )
    rows = response.data if isinstance(response.data, list) else []
    return {"route": route_row, "stops": rows, "count": len(rows), "demo_mode": demo_mode}


@router.post("/chat")
def chat(request: ChatRequest):
    try:
        return {"reply": generate_chat_reply(request.message)}
    except ChatServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from None
