"""Unit tests for journey-intent detection, normalization, and clarification logic."""

import unittest

from services.chat_service import _build_clarification_if_needed
from services.intent_service import (
    ALLOWED_INTENTS,
    format_ambiguity_clarification,
    normalize_intent_payload,
)


class TestIntentService(unittest.TestCase):
    def test_all_six_allowed_intents(self):
        expected = {
            "general_chat",
            "nearby_stops",
            "plan_journey",
            "search_routes",
            "route_details",
            "unknown",
        }
        self.assertEqual(ALLOWED_INTENTS, expected)
        for intent in expected:
            res = normalize_intent_payload({"intent": intent})
            self.assertEqual(res["intent"], intent)

    def test_invalid_intent_falls_back_to_unknown(self):
        res = normalize_intent_payload({"intent": "book_flight", "origin": "   "})
        self.assertEqual(res["intent"], "unknown")
        self.assertIsNone(res["origin"])

    def test_missing_origin_asks_for_origin(self):
        intent_data = normalize_intent_payload(
            {"intent": "plan_journey", "destination": "Shendra"}
        )
        msg = _build_clarification_if_needed(intent_data, {})
        self.assertIsNotNone(msg)
        self.assertIn("starting location", msg.lower())
        self.assertIn("Shendra", msg)

    def test_missing_destination_asks_for_destination(self):
        intent_data = normalize_intent_payload(
            {"intent": "plan_journey", "origin": "Railway Station"}
        )
        msg = _build_clarification_if_needed(intent_data, {})
        self.assertIsNotNone(msg)
        self.assertIn("destination", msg.lower())
        self.assertIn("Railway Station", msg)

    def test_missing_route_number_for_route_details(self):
        intent_data = normalize_intent_payload({"intent": "route_details"})
        msg = _build_clarification_if_needed(intent_data, {})
        self.assertIsNotNone(msg)
        self.assertIn("route number", msg.lower())

    def test_ambiguous_stop_asks_user_to_clarify(self):
        intent_data = normalize_intent_payload(
            {
                "intent": "plan_journey",
                "origin": "Agrasen Chowk",
                "destination": "Airport",
            }
        )
        validation = {
            "origin": {
                "query": "Agrasen Chowk",
                "status": "ambiguous",
                "matches": [
                    {"id": 4, "name": "Agrasen Chowk", "latitude": 19.874518, "longitude": 75.362663},
                    {"id": 24, "name": "Agrasen Chowk", "latitude": 19.874955, "longitude": 75.361283},
                ],
            },
            "destination": {
                "query": "Airport",
                "status": "matched",
                "matches": [{"id": 15, "name": "Airport"}],
            },
        }
        msg = _build_clarification_if_needed(intent_data, validation)
        self.assertIsNotNone(msg)
        self.assertIn("clarify", msg.lower())
        self.assertIn("ID 4", msg)
        self.assertIn("ID 24", msg)

    def test_format_ambiguity_clarification(self):
        text = format_ambiguity_clarification(
            "destination",
            {
                "query": "CIDCO",
                "matches": [
                    {"id": 18, "name": "CIDCO", "latitude": 19.874081, "longitude": 75.367249},
                    {"id": 19, "name": "CIDCO Bus Station", "latitude": 19.877, "longitude": 75.368},
                ],
            },
        )
        self.assertIn("CIDCO Bus Station", text)


if __name__ == "__main__":
    unittest.main()
