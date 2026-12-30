"""Safe read-only Supabase connection verification for the backend.

Verifies credentials against the Supabase Auth settings endpoint without
creating tables, modifying data, or printing any secret keys.
"""

import os
import sys
from pathlib import Path

import httpx
from dotenv import load_dotenv

# Ensure backend root is importable when executed directly
BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from database.supabase_client import get_supabase_client, is_supabase_configured


def verify_supabase_connection() -> int:
    load_dotenv(dotenv_path=BACKEND_ROOT / ".env")

    if not is_supabase_configured():
        print("[ERROR] SUPABASE_URL or SUPABASE_KEY is missing in backend/.env.")
        return 1

    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    key = os.getenv("SUPABASE_KEY", "").strip()

    try:
        # Confirm SDK client initializes cleanly
        _client = get_supabase_client()

        # Perform a safe read-only ping against Supabase Auth health endpoint
        # (works with both modern sb_publishable_ and legacy anon/service keys).
        resp = httpx.get(
            f"{url}/auth/v1/health",
            headers={"apikey": key},
            timeout=10.0,
        )
        if resp.status_code == 200:
            print("[SUCCESS] Backend connected to Supabase (Auth health reachable, HTTP 200).")
            return 0

        print(f"[ERROR] Supabase returned HTTP {resp.status_code}. Check SUPABASE_URL/SUPABASE_KEY.")
        return 1
    except Exception as exc:
        print(f"[ERROR] Failed to connect to Supabase: {type(exc).__name__}")
        return 1


if __name__ == "__main__":
    sys.exit(verify_supabase_connection())
