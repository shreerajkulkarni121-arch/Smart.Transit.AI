/**
 * Transit data store for Chhatrapati Sambhajinagar, Maharashtra, India.
 *
 * IMPORTANT:
 * - Verified bus stops, routes, fares, and timetables are currently empty
 *   until connected to a verified backend / GTFS feed.
 * - Do NOT invent real bus stops, coordinates, fares, or schedules.
 * - Any sample entries below are strictly marked as DEMONSTRATION DATA
 *   for UI preview purposes only.
 */

export const CITY_INFO = {
  name: 'Chhatrapati Sambhajinagar',
  state: 'Maharashtra',
  country: 'India',
  // Approximate city center for map initialization only
  center: [19.8762, 75.3433],
  defaultZoom: 13,
};

// Verified transit datasets (populated from backend API once connected)
export const VERIFIED_STOPS = [];
export const VERIFIED_ROUTES = [];
export const VERIFIED_TIMETABLES = [];

/**
 * Generates clearly labeled demonstration journey options when no verified
 * backend route data is available yet.
 */
export function buildDemoJourneyOptions(origin, destination) {
  const from = origin?.trim() || 'Origin (Not specified)';
  const to = destination?.trim() || 'Destination (Not specified)';

  return [
    {
      id: 'demo-route-fast',
      isDemo: true,
      name: 'Demonstration Option A — Direct Corridor',
      mode: 'City Bus (Demo)',
      origin: from,
      destination: to,
      durationLabel: 'Estimated (Demo): ~25–35 min',
      durationMinutes: 30,
      fareLabel: 'Unavailable (Demo)',
      fareAmount: null,
      demoFareRank: 2,
      transfers: null,
      transfersLabel: 'Unavailable (Demo)',
      walkingLabel: 'Estimated (Demo): ~400 m',
      walkingMeters: 400,
      verified: false,
      notes: 'Demonstration placeholder only. Connect verified route & fare data to see real schedules.',
    },
    {
      id: 'demo-route-cheap',
      isDemo: true,
      name: 'Demonstration Option B — Economy Route',
      mode: 'City Bus (Demo)',
      origin: from,
      destination: to,
      durationLabel: 'Estimated (Demo): ~40–50 min',
      durationMinutes: 45,
      fareLabel: 'Unavailable (Demo · Lowest Tier)',
      fareAmount: null,
      demoFareRank: 1,
      transfers: 1,
      transfersLabel: '1 transfer (Demo)',
      walkingLabel: 'Estimated (Demo): ~650 m',
      walkingMeters: 650,
      verified: false,
      notes: 'Demonstration placeholder only. Ranked first under Cheapest filter for UI preview.',
    },
    {
      id: 'demo-route-walk',
      isDemo: true,
      name: 'Demonstration Option C — Minimal Walking',
      mode: 'City Bus (Demo)',
      origin: from,
      destination: to,
      durationLabel: 'Estimated (Demo): ~38–48 min',
      durationMinutes: 42,
      fareLabel: 'Unavailable (Demo)',
      fareAmount: null,
      demoFareRank: 3,
      transfers: 1,
      transfersLabel: '1 transfer (Demo)',
      walkingLabel: 'Estimated (Demo): ~200 m',
      walkingMeters: 200,
      verified: false,
      notes: 'Demonstration placeholder only. Ranked first under Least Walking filter for UI preview.',
    },
  ];
}
