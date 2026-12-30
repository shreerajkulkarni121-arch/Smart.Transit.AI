"""AI transit assistant service powered by Google Gemini (google-genai SDK),
journey-intent detection, and Supabase transport data grounding.
"""

from typing import Any

from google.genai import errors as genai_errors
from google.genai import types

from services.gemini_client import (
    get_gemini_client,
    get_gemini_model,
    is_gemini_configured,
)
from services.intent_service import (
    detect_intent,
    format_ambiguity_clarification,
    format_intent_context,
    validate_entities_against_supabase,
)
from services.transit_context_service import build_transit_context

SYSTEM_INSTRUCTION = """You are SmartTransit AI, a helpful public transport assistant.
- Help users understand bus journey planning in Chhatrapati Sambhajinagar, Maharashtra.
- Use simple and clear language.
- Use ONLY the supplied database information and validation results for factual bus transport answers.
- Never invent bus numbers, bus routes, stop sequences, intermediate stops, timings, fares or availability.
- Clearly distinguish verified information from unavailable information.
- Any route marked [DEMO / UNVERIFIED / FICTIONAL] is fictional demonstration data for local testing ONLY. Always state clearly that it is a DEMO route and NEVER present it as an actual operating public bus service.
- If no verified route exists in the supplied database context, clearly say that verified route information is not currently available.
- Do not claim to calculate a complete journey when the database lacks route connectivity.
- Do not treat an empty route table as proof that no buses operate in Chhatrapati Sambhajinagar.
- Do not claim to have checked live bus information unless the backend actually provides it.
- If the database contains no matching stop or route, politely explain what information is missing.
- Never reveal API keys, environment variables or internal credentials."""


class ChatServiceError(Exception):
    """Safe, user-facing error raised by the chat service."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _build_clarification_if_needed(
    intent_data: dict[str, Any], validation: dict[str, Any]
) -> str | None:
    """Return a direct, factual clarification message when required input is missing or ambiguous."""
    intent = intent_data.get("intent")

    if intent == "plan_journey":
        origin = intent_data.get("origin")
        destination = intent_data.get("destination")

        if not origin and not destination:
            return (
                "I can help plan your bus journey in Chhatrapati Sambhajinagar. "
                "Please provide both your starting location and your destination."
            )
        if not origin:
            return (
                f"To help plan your trip to {destination}, please share your starting location."
            )
        if not destination:
            return (
                f"To help plan your trip from {origin}, please share your destination."
            )

        origin_check = validation.get("origin") or {}
        if origin_check.get("status") == "ambiguous":
            return format_ambiguity_clarification("starting location", origin_check)

        dest_check = validation.get("destination") or {}
        if dest_check.get("status") == "ambiguous":
            return format_ambiguity_clarification("destination", dest_check)

    if intent == "route_details":
        if not intent_data.get("route_number"):
            return (
                "Please share the bus route number you would like details or "
                "intermediate stops for."
            )

    if intent == "search_routes":
        for field, label in (
            ("destination", "destination"),
            ("origin", "starting location"),
            ("stop_name", "bus stop"),
        ):
            check = validation.get(field) or {}
            if check.get("status") == "ambiguous":
                return format_ambiguity_clarification(label, check)

    return None


def analyze_chat_message(message: str) -> dict[str, Any]:
    """Detect intent, validate entities against Supabase, and generate a grounded reply."""
    prompt = (message or "").strip()
    if not prompt:
        raise ChatServiceError("Please enter a message.", status_code=400)

    if not is_gemini_configured():
        raise ChatServiceError(
            "AI assistant is not configured on the server.",
            status_code=503,
        )

    intent_data = detect_intent(prompt)
    validation = validate_entities_against_supabase(intent_data)

    clarification = _build_clarification_if_needed(intent_data, validation)
    if clarification:
        return {
            "reply": clarification,
            "intent": intent_data,
            "validation": validation,
        }

    transit_context = build_transit_context(prompt)
    intent_context = format_intent_context(intent_data, validation)
    combined_prompt = (
        f"{intent_context}\n\n{transit_context}\n\nUSER QUESTION:\n{prompt}"
    )

    model = get_gemini_model()

    try:
        client = get_gemini_client()
        response = client.models.generate_content(
            model=model,
            contents=combined_prompt,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_INSTRUCTION,
                temperature=0.3,
            ),
        )
    except ChatServiceError:
        raise
    except genai_errors.APIError as exc:
        code = getattr(exc, "code", None)
        if code in (401, 403):
            raise ChatServiceError(
                "AI service authentication failed. Please contact the administrator.",
                status_code=503,
            ) from None
        if code in (408, 504):
            raise ChatServiceError(
                "AI service timed out. Please try again shortly.",
                status_code=504,
            ) from None
        raise ChatServiceError(
            "AI service is temporarily unavailable. Please try again shortly.",
            status_code=502,
        ) from None
    except TimeoutError:
        raise ChatServiceError(
            "AI service timed out. Please try again shortly.",
            status_code=504,
        ) from None
    except Exception:
        raise ChatServiceError(
            "AI service is temporarily unavailable. Please try again shortly.",
            status_code=502,
        ) from None

    reply_text = (getattr(response, "text", None) or "").strip()
    if not reply_text:
        raise ChatServiceError(
            "AI assistant returned an empty response. Please try rephrasing your question.",
            status_code=502,
        )

    return {
        "reply": reply_text,
        "intent": intent_data,
        "validation": validation,
    }


def generate_chat_reply(message: str) -> str:
    """Return only the reply string to preserve POST /api/chat frontend compatibility."""
    return analyze_chat_message(message)["reply"]
