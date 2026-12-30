"""Automated unit tests for backend/scraper/clean_transport_data.py.

Uses clearly labelled synthetic test fixtures only (no real transit data).
"""

import json
import tempfile
import unittest
from pathlib import Path

from scraper.clean_transport_data import clean_file, clean_transport_payload


class TestCleanTransportData(unittest.TestCase):
    def test_1_valid_bus_stop(self):
        payload = {
            "bus_stops": [
                {
                    "stop_id": "synth_stop_1",
                    "stop_name": "  synthetic   central   stand  ",
                    "latitude": 19.8762,
                    "longitude": 75.3433,
                    "source_url": "https://example.invalid/stops",
                    "collected_at": "2026-12-30T08:00:00Z",
                    "verification_status": "unverified",
                }
            ]
        }
        result = clean_transport_payload(payload)
        self.assertEqual(len(result["bus_stops"]), 1)
        self.assertEqual(len(result["rejected_records"]), 0)
        stop = result["bus_stops"][0]
        self.assertEqual(stop["stop_name"], "Synthetic Central Stand")
        self.assertEqual(stop["latitude"], 19.8762)
        self.assertEqual(stop["longitude"], 75.3433)

    def test_2_invalid_coordinates(self):
        payload = {
            "bus_stops": [
                {"stop_name": "Bad Lat", "latitude": 120.5, "longitude": 75.34},
                {"stop_name": "Bad Lng", "latitude": 19.87, "longitude": "not-a-number"},
                {"stop_name": "Missing Coords", "latitude": None, "longitude": 75.34},
            ]
        }
        result = clean_transport_payload(payload)
        self.assertEqual(len(result["bus_stops"]), 0)
        self.assertEqual(len(result["rejected_records"]), 3)
        self.assertEqual(result["data_quality_report"]["invalid_coordinates"], 2)
        self.assertEqual(
            result["data_quality_report"]["missing_fields"]["coordinates"], 1
        )

    def test_3_missing_stop_name(self):
        payload = {
            "bus_stops": [
                {"stop_name": "   ", "latitude": 19.8762, "longitude": 75.3433}
            ]
        }
        result = clean_transport_payload(payload)
        self.assertEqual(len(result["bus_stops"]), 0)
        self.assertEqual(len(result["rejected_records"]), 1)
        self.assertEqual(
            result["rejected_records"][0]["rejection_reason"], "missing_stop_name"
        )

    def test_4_duplicate_records(self):
        payload = {
            "bus_stops": [
                {
                    "stop_name": "Synthetic Hub",
                    "latitude": 19.8762,
                    "longitude": 75.3433,
                    "source_url": "https://example.invalid/feed",
                },
                {
                    "stop_name": "  synthetic   hub ",
                    "latitude": 19.8762,
                    "longitude": 75.3433,
                    "source_url": "https://example.invalid/feed",
                },
            ]
        }
        result = clean_transport_payload(payload)
        self.assertEqual(len(result["bus_stops"]), 1)
        self.assertEqual(result["data_quality_report"]["duplicate_records"], 1)

    def test_5_missing_route_sequence(self):
        payload = {
            "bus_stops": [
                {"stop_id": "s1", "stop_name": "Stop One", "latitude": 19.87, "longitude": 75.34}
            ],
            "bus_routes": [
                {"route_id": "r1", "route_name": "Synthetic Route 1"}
            ],
            "route_stops": [
                {"route_id": "r1", "stop_id": "s1"}
            ],
        }
        result = clean_transport_payload(payload)
        self.assertEqual(len(result["route_stops"]), 0)
        self.assertEqual(len(result["rejected_records"]), 1)
        self.assertEqual(
            result["rejected_records"][0]["rejection_reason"],
            "missing_route_sequence",
        )

    def test_6_invalid_json_input(self):
        with tempfile.TemporaryDirectory() as tmp:
            bad_file = Path(tmp) / "bad.json"
            bad_file.write_text("{not valid json", encoding="utf-8")
            with self.assertRaises(json.JSONDecodeError):
                clean_file(bad_file, Path(tmp) / "out")

    def test_7_empty_input(self):
        with tempfile.TemporaryDirectory() as tmp:
            empty_file = Path(tmp) / "empty.json"
            empty_file.write_text("", encoding="utf-8")
            result = clean_file(empty_file, Path(tmp) / "out")
            self.assertEqual(result["data_quality_report"]["total_raw_records"], 0)
            self.assertEqual(result["data_quality_report"]["valid_records"], 0)
            self.assertTrue((Path(tmp) / "out" / "data_quality_report.json").exists())

    def test_8_preservation_of_source_information(self):
        payload = {
            "bus_stops": [
                {
                    "stop_id": "osm_node_999",
                    "stop_name": "Synthetic Gate",
                    "latitude": 19.88,
                    "longitude": 75.35,
                    "source_url": "https://example.invalid/osm/999",
                    "collected_at": "2026-12-30T09:15:00Z",
                }
            ]
        }
        result = clean_transport_payload(payload)
        stop = result["bus_stops"][0]
        self.assertEqual(stop["source_stop_id"], "osm_node_999")
        self.assertEqual(stop["source_url"], "https://example.invalid/osm/999")
        self.assertEqual(stop["collected_at"], "2026-12-30T09:15:00Z")

    def test_9_correct_separation_of_rejected_records(self):
        payload = {
            "bus_stops": [
                {"stop_name": "Valid Stop", "latitude": 19.88, "longitude": 75.35},
                {"stop_name": "Broken Stop", "latitude": 999, "longitude": 75.35},
            ]
        }
        result = clean_transport_payload(payload)
        self.assertEqual(len(result["bus_stops"]), 1)
        self.assertEqual(len(result["rejected_records"]), 1)
        self.assertEqual(result["rejected_records"][0]["verification_status"], "rejected")

    def test_10_unverified_data_not_promoted_to_verified(self):
        payload = {
            "bus_stops": [
                {
                    "stop_name": "Unverified Stop",
                    "latitude": 19.88,
                    "longitude": 75.35,
                    "verification_status": "unverified",
                },
                {
                    "stop_name": "Missing Status Stop",
                    "latitude": 19.89,
                    "longitude": 75.36,
                },
            ]
        }
        result = clean_transport_payload(payload)
        for stop in result["bus_stops"]:
            self.assertEqual(stop["verification_status"], "unverified")
        # Mapped bus stops do not create operating bus routes
        self.assertEqual(len(result["bus_routes"]), 0)
        self.assertEqual(
            result["data_quality_report"]["verification_breakdown"]["verified"], 0
        )
        self.assertEqual(
            result["data_quality_report"]["verification_breakdown"]["unverified"], 2
        )


if __name__ == "__main__":
    unittest.main()
