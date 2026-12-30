"""Safe Apify authentication and connection check.

Loads APIFY_TOKEN from backend/.env, initializes ApifyClient, and calls
client.user("me").get() without running any scraping Actor.
Never prints or logs the API token.
"""

import os
import sys
from pathlib import Path

from apify_client import ApifyClient
from apify_client.errors import ApifyApiError
from dotenv import load_dotenv


def test_apify_connection() -> int:
    env_path = Path(__file__).resolve().parent.parent / ".env"
    load_dotenv(dotenv_path=env_path)

    token = os.getenv("APIFY_TOKEN", "").strip()
    if not token:
        print(
            "[ERROR] APIFY_TOKEN is missing or empty in backend/.env.\n"
            "Add your token to backend/.env (APIFY_TOKEN=your_token_here) "
            "and run this script again."
        )
        return 1

    try:
        client = ApifyClient(token=token)
        user_info = client.user().get()
        if not user_info:
            print("[ERROR] Apify connection failed: empty user response.")
            return 1

        if isinstance(user_info, dict):
            username = user_info.get("username")
        else:
            username = getattr(user_info, "username", None)
        username = username or "authenticated-user"
        print(f"[SUCCESS] Connected to Apify account: {username}")
        return 0
    except ApifyApiError as exc:
        print(
            f"[ERROR] Apify authentication/API error (status {getattr(exc, 'status_code', 'unknown')}): "
            "Please verify that APIFY_TOKEN in backend/.env is valid."
        )
        return 1
    except Exception as exc:
        print(f"[ERROR] Network or client error while connecting to Apify: {type(exc).__name__}")
        return 1


if __name__ == "__main__":
    sys.exit(test_apify_connection())
