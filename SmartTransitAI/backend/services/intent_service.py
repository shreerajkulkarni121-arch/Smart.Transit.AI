"""Journey-intent detection and Supabase entity validation for SmartTransit AI.

Uses Gemini (google-genai SDK) to classify user intent and extract entities
(origin, destination, route_number, stop_name) as strict JSON, then validates
every extracted stop and route number against real Supabase records.
"""

import json
import re
from typing import Any

from google.genai import types

from database.supabase_client import get_supabase_client, is_supabase_configured
from services.gemini_client import (
    get_gemini_client,
    get_gemini_model,
    is_gemini_configured,
)

ALLOWED_INTENTS = {
    "general_chat",
    "nearby_stops",
    "plan_journey",
    "search_routes",
    "route_details",
    "unknown",
}

INTENT_SYSTEM_INSTRUCTION = """You are an intent classifier and entity extractor for SmartTransit AI (Chhatrapati Sambhajinagar public bus transport).

Classify the user's message into EXACTLY ONE intent:
- "general_chat": greetings, thanks, general questions about what the assistant can do
- "nearby_stops": user wants to find bus stops near their current location
- "plan_journey": user wants to travel from an origin to a destination (even if one of them is missing)
- "search_routes": user wants to see buses/routes serving a destination, origin, or area
- "route_details": user asks about details or intermediate stops of a specific route number
- "unknown": unclear or unrelated to Chhatrapati Sambhajinagar bus transport

Extract these fields (use null if not explicitly mentioned; NEVER invent values):
- "origin": starting location/stop name or null
- "destination": ending location/stop name or null
- "route_number": route number/code string or null
- "stop_name": specific bus stop name queried or null

Return ONLY a valid JSON object with keys:
intent, origin, destination, route_number, stop_name"""


def _clean_entity(value: Any) -> str | None:
    if value is None:
        return None
    text = re.sub(r"\s+", " ", str(value)).strip()
    return text if text else None


def normalize_intent_payload(raw: dict[str, Any] | None) -> dict[str, Any]:
    """Ensure the intent payload always contains the exact allowed schema."""
    if not isinstance(raw, dict):
        return {
            "intent": "unknown",
            "origin": None,
            "destination": None,
            "route_number": None,
            "stop_name": None,
        }

    intent = str(raw.get("intent", "unknown")).strip().lower()
    if intent not in ALLOWED_INTENTS:
        intent = "unknown"

    return {
        "intent": intent,
        "origin": _clean_entity(raw.get("origin")),
        "destination": _clean_entity(raw.get("destination")),
        "route_number": _clean_entity(raw.get("route_number")),
        "stop_name": _clean_entity(raw.get("stop_name")),
    }


def detect_intent(message: str) -> dict[str, Any]:
    """Use Gemini to detect user intent and extract transit entities as JSON."""
    prompt = (message or "").strip()
    if not prompt or not is_gemini_configured():
        return normalize_intent_payload(None)

    try:
        client = get_gemini_client()
        model = get_gemini_model()
        response = client.models.generate_content(
            model=model,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=INTENT_SYSTEM_INSTRUCTION,
                response_mime_type="application/json",
                temperature=0.0,
            ),
        )
        raw_text = (getattr(response, "text", None) or "").strip()
        parsed = json.loads(raw_text)
        return normalize_intent_payload(parsed)
    except Exception:
        return normalize_intent_payload(None)


def _lookup_stops(client: Any, query: str) -> dict[str, Any]:
    resp = (
        client.table("bus_stops")
        .select("id,name,latitude,longitude,city")
        .ilike("name", f"%{query}%")
        .order("name")
        .limit(10)
        .execute()
    )
    matches = resp.data if isinstance(resp.data, list) else []

    if len(matches) == 0:
        return {"query": query, "status": "not_found", "matches": []}

    # Exact case-insensitive match takes priority if there is only one exact match
    exact = [m for m in matches if (m.get("name") or "").strip().lower() == query.lower()]
    if len(exact) == 1:
        return {"query": query, "status": "matched", "matches": exact}

    if len(matches) == 1:
        return {"query": query, "status": "matched", "matches": matches}

    return {"query": query, "status": "ambiguous", "matches": matches}


def _lookup_route(client: Any, route_number: str) -> dict[str, Any]:
    resp = (
        client.table("bus_routes")
        .select("id,route_number,source,destination,description,verification_status")
        .eq("route_number", route_number)
        .limit(5)
        .execute()
    )
    matches = resp.data if isinstance(resp.data, list) else []
    if not matches:
        return {"query": route_number, "status": "not_found", "matches": []}

    verified = [m for m in matches if m.get("verification_status") == "verified"]
    if verified:
        return {"query": route_number, "status": "verified", "matches": verified}

    return {"query": route_number, "status": "unverified", "matches": matches}


def validate_entities_against_supabase(intent_data: dict[str, Any]) -> dict[str, Any]:
    """Validate extracted stop names and route numbers against real Supabase rows."""
    validation: dict[str, Any] = {
        "database_available": False,
        "origin": None,
        "destination": None,
        "stop_name": None,
        "route_number": None,
    }

    needs_db = any(
        intent_data.get(k) for k in ("origin", "destination", "stop_name", "route_number")
    )
    if not needs_db:
        validation["database_available"] = is_supabase_configured()
        return validation

    if not is_supabase_configured():
        return validation

    try:
        client = get_supabase_client()
        validation["database_available"] = True

        for field in ("origin", "destination", "stop_name"):
            value = intent_data.get(field)
            if value:
                validation[field] = _lookup_stops(client, value)

        route_num = intent_data.get("route_number")
        if route_num:
            validation["route_number"] = _lookup_route(client, route_num)
    except Exception:
        validation["database_available"] = False

    return validation


def format_ambiguity_clarification(field_label: str, lookup: dict[str, Any]) -> str:
    """Build a friendly clarification prompt listing matching real DB stops."""
    options = []
    for m in lookup.get("matches", [])[:5]:
        options.append(
            f"- {m.get('name')} (ID {m.get('id')}, {m.get('latitude')}, {m.get('longitude')})"
        )
    options_text = "\n".join(options)
    return (
        f"I found multiple bus stops in Chhatrapati Sambhajinagar matching "
        f'"{lookup.get("query")}" for your {field_label}. Please clarify which one you mean:\n'
        f"{options_text}"
    )


def format_intent_context(
    intent_data: dict[str, Any], validation: dict[str, Any]
) -> str:
    """Summarize detected intent and Supabase validation results for Gemini."""
    lines = [
        "DETECTED INTENT & ENTITY VALIDATION:",
        f"- Intent: {intent_data.get('intent')}",
    ]
    for field in ("origin", "destination", "stop_name", "route_number"):
        val = intent_data.get(field)
        if not val:
            continue
        check = validation.get(field)
        if not check:
            lines.append(f"- {field}: {val} (not checked)")
            continue
        status = check.get("status")
        matches = check.get("matches", [])
        if status == "matched":
            m = matches[0]
            lines.append(
                f"- {field}: {val} -> MATCHED in Supabase: "
                f"{m.get('name')} (ID {m.get('id')}, {m.get('latitude')}, {m.get('longitude')})"
            )
        elif status == "ambiguous":
            names = ", ".join(f"{m.get('name')} (ID {m.get('id')})" for m in matches[:5])
            lines.append(f"- {field}: {val} -> AMBIGUOUS ({len(matches)} matches: {names})")
        elif status == "verified":
            lines.append(f"- {field}: {val} -> VERIFIED ROUTE in Supabase")
        elif status == "unverified":
            lines.append(
                f"- {field}: {val} -> Found in DB but UNVERIFIED (do not give as confirmed route)"
            )
        else:
            lines.append(f"- {field}: {val} -> NOT FOUND in Supabase")
    return "\n".join(lines)
