"""Single reusable Supabase client for the FastAPI backend.

Reads SUPABASE_URL and SUPABASE_KEY strictly from backend/.env.
Never prints or logs credentials.
"""

import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from supabase import Client, create_client

_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=_ENV_PATH)


def _get_backend_key() -> str:
    return (
        os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        or os.getenv("SUPABASE_KEY", "").strip()
    )


def is_supabase_configured() -> bool:
    url = os.getenv("SUPABASE_URL", "").strip()
    return bool(url and _get_backend_key())


@lru_cache(maxsize=1)
def get_supabase_client() -> Client:
    url = os.getenv("SUPABASE_URL", "").strip()
    key = _get_backend_key()

    if not url or not key:
        raise RuntimeError(
            "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_KEY) must be set in backend/.env."
        )

    return create_client(url, key)
