"""Unit tests for DEMO_MODE flag and route annotation."""

import os
import unittest
from unittest.mock import patch

from services.app_config import annotate_route, is_demo_mode_enabled
from services.transit_context_service import format_transit_context


class TestDemoMode(unittest.TestCase):
    def test_is_demo_mode_enabled_reads_env(self):
        with patch.dict(os.environ, {"DEMO_MODE": "true"}):
            self.assertTrue(is_demo_mode_enabled())
        with patch.dict(os.environ, {"DEMO_MODE": "false"}):
            self.assertFalse(is_demo_mode_enabled())
        with patch.dict(os.environ, {"DEMO_MODE": "0"}):
            self.assertFalse(is_demo_mode_enabled())

    def test_annotate_route_marks_verified_and_demo_distinctly(self):
        demo = annotate_route(
            {"id": 7, "route_number": "DEMO-101", "verification_status": "unverified"}
        )
        self.assertTrue(demo["is_demo"])
        self.assertEqual(demo["data_type"], "demo")

        verified = annotate_route(
            {"id": 1, "route_number": "R-1", "verification_status": "verified"}
        )
        self.assertFalse(verified["is_demo"])
        self.assertEqual(verified["data_type"], "verified")

    def test_format_transit_context_labels_demo_routes_as_fictional(self):
        text = format_transit_context(
            {
                "database_available": True,
                "bus_stops": [],
                "verified_routes": [
                    {
                        "id": 7,
                        "route_number": "DEMO-101",
                        "source": "Railway Station",
                        "destination": "Shendra Stop",
                        "verification_status": "unverified",
                    }
                ],
                "route_stops": [],
            }
        )
        self.assertIn("FICTIONAL DEMO ROUTES", text)
        self.assertIn("DEMO / UNVERIFIED / FICTIONAL", text)
        self.assertIn("NOT real public bus services", text)


if __name__ == "__main__":
    unittest.main()
