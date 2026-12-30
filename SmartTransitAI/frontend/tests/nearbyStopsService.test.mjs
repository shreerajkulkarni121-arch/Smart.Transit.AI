import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDistanceMeters,
  fetchOverpassNearbyStops,
  findNearbyLocalStops,
  getNearbyBusStops,
  parseOverpassElements,
} from '../src/services/nearbyStopsService.js';

const SAMBHAJINAGAR_CENTER = { lat: 19.8762, lng: 75.3433 };

test('1 & 2. Valid GPS coordinates & Haversine nearby stop calculation', () => {
  const stops = [
    { id: 's1', name: 'Near Stop', lat: 19.88, lng: 75.345 }, // ~460 m
    { id: 's2', name: 'Far Stop', lat: 19.95, lng: 75.4 }, // > 5 km
  ];

  const nearby = findNearbyLocalStops(SAMBHAJINAGAR_CENTER, stops, 2000);
  assert.equal(nearby.length, 1);
  assert.equal(nearby[0].id, 's1');
  assert.ok(nearby[0].distanceMeters > 300 && nearby[0].distanceMeters < 700);
});

test('3. Distance sorting returns closest stops first', () => {
  const stops = [
    { id: 'farther', name: 'Stop B', lat: 19.886, lng: 75.3433 }, // ~1.09 km
    { id: 'closest', name: 'Stop A', lat: 19.8775, lng: 75.3433 }, // ~145 m
  ];

  const nearby = findNearbyLocalStops(SAMBHAJINAGAR_CENTER, stops, 2000);
  assert.deepEqual(
    nearby.map((s) => s.id),
    ['closest', 'farther']
  );
  assert.ok(nearby[0].distanceMeters < nearby[1].distanceMeters);
});

test('4. No nearby stops returns empty array when all stops exceed radius', () => {
  const stops = [{ id: 'far', name: 'Distant Stop', lat: 18.5204, lng: 73.8567 }];
  const nearby = findNearbyLocalStops(SAMBHAJINAGAR_CENTER, stops, 2000);
  assert.deepEqual(nearby, []);
});

test('5. Invalid GPS coordinates throw a clear error and invalid stop coords are skipped', async () => {
  await assert.rejects(
    () => getNearbyBusStops({ userLocation: { lat: 999, lng: 75.34 } }),
    /Valid GPS coordinates are required/
  );

  const stops = [
    { id: 'bad', name: 'Bad Coords', lat: null, lng: 75.34 },
    { id: 'ok', name: 'Good Coords', lat: 19.877, lng: 75.344 },
  ];
  const nearby = findNearbyLocalStops(SAMBHAJINAGAR_CENTER, stops, 2000);
  assert.equal(nearby.length, 1);
  assert.equal(nearby[0].id, 'ok');
});

test('6. Empty data returns empty array safely', () => {
  assert.deepEqual(findNearbyLocalStops(SAMBHAJINAGAR_CENTER, [], 2000), []);
});

test('7. Duplicate OSM stops (platform + stop_position) are deduplicated', () => {
  const elements = [
    {
      type: 'node',
      id: 101,
      lat: 19.8765,
      lon: 75.3435,
      tags: { public_transport: 'stop_position', bus: 'yes', name: 'Central Stand' },
    },
    {
      type: 'node',
      id: 102,
      lat: 19.87655,
      lon: 75.34355,
      tags: { highway: 'bus_stop', public_transport: 'platform', name: 'Central Stand' },
    },
  ];

  const parsed = parseOverpassElements(elements, SAMBHAJINAGAR_CENTER, 2000);
  assert.equal(parsed.length, 1);
  // Prefers passenger platform over stop_position
  assert.equal(parsed[0].osmId, 102);
  assert.equal(parsed[0].verificationStatus, 'mapped_unverified');
  assert.equal(parsed[0].isVerifiedOperating, false);
});

test('8. Overpass API failure (HTTP error or network error) throws descriptive message', async () => {
  const httpErrorFetch = async () => ({ ok: false, status: 504 });
  await assert.rejects(
    () => fetchOverpassNearbyStops(SAMBHAJINAGAR_CENTER, 2000, httpErrorFetch),
    /returned status 504/
  );

  const networkErrorFetch = async () => {
    throw new Error('Network down');
  };
  await assert.rejects(
    () => fetchOverpassNearbyStops(SAMBHAJINAGAR_CENTER, 2000, networkErrorFetch),
    /Unable to reach OpenStreetMap Overpass API/
  );
});

test('9. Missing stop names are handled safely without inventing place names', () => {
  const elements = [
    {
      type: 'node',
      id: 2634057001,
      lat: 19.8739,
      lon: 75.3658,
      tags: { highway: 'bus_stop', shelter: 'yes' },
    },
  ];

  const parsed = parseOverpassElements(elements, SAMBHAJINAGAR_CENTER, 5000);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, 'Unnamed Bus Stop (OSM #2634057001)');
  assert.equal(parsed[0].hasMissingName, true);
});

test('10. Incorrect Overpass API response format throws helpful error', async () => {
  const badFormatFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ unexpected: true }),
  });

  await assert.rejects(
    () => fetchOverpassNearbyStops(SAMBHAJINAGAR_CENTER, 2000, badFormatFetch),
    /Unexpected response format/
  );

  // Also verify Haversine symmetry
  const d = calculateDistanceMeters(19.8762, 75.3433, 19.8762, 75.3433);
  assert.equal(d, 0);
});
