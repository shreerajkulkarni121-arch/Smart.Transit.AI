"""Shared backend runtime configuration helpers."""

import os
from pathlib import Path

from dotenv import load_dotenv

_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=_ENV_PATH)


def is_demo_mode_enabled() -> bool:
    """Return True when DEMO_MODE is enabled in backend/.env."""
    value = os.getenv("DEMO_MODE", "false").strip().lower()
    return value in ("true", "1", "yes", "on")


def annotate_route(route: dict) -> dict:
    """Attach explicit verified vs demo flags without altering DB records."""
    is_verified = route.get("verification_status") == "verified"
    return {
        **route,
        "is_demo": not is_verified,
        "data_type": "verified" if is_verified else "demo",
    }
