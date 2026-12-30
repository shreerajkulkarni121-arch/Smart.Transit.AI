"""Single reusable Google Gemini client configuration for SmartTransit AI.

Reads GEMINI_API_KEY (and optional GEMINI_MODEL) strictly from backend/.env.
Never hardcodes, prints, or logs API credentials.
"""

import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from google import genai

_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=_ENV_PATH)

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash"


def get_gemini_model() -> str:
    return os.getenv("GEMINI_MODEL", "").strip() or DEFAULT_GEMINI_MODEL


def is_gemini_configured() -> bool:
    return bool(os.getenv("GEMINI_API_KEY", "").strip())


@lru_cache(maxsize=1)
def get_gemini_client() -> genai.Client:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY must be set in backend/.env.")
    return genai.Client(api_key=api_key)
