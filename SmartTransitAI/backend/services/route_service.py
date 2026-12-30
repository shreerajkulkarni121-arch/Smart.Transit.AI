def find_routes(origin: str, destination: str) -> list[dict]:
    """Placeholder for transit route search."""
    if not origin or not destination:
        return []
    return [
        {
            "id": 1,
            "name": "Express Line",
            "origin": origin,
            "destination": destination,
            "duration": "--",
        }
    ]
