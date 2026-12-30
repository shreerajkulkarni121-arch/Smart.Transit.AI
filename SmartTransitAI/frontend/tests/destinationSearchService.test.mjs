import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearDestinationCache,
  matchKnownBusStops,
  parseNominatimResults,
  searchDestinations,
} from '../src/services/destinationSearchService.js';
import { isValidCoordinate } from '../src/utils/mapHelpers.js';

test('1 & 3 & 10. Searching a valid destination returns selectable item with valid map coordinates', async () => {
  clearDestinationCache();
  const okFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => [
      {
        place_id: 1001,
        name: 'Kranti Chowk',
        display_name:
          'Kranti Chowk, Osmanpura, Chhatrapati Sambhajinagar, Maharashtra, India',
        lat: '19.8733160',
        lon: '75.3285743',
        type: 'primary',
        address: { city: 'Chhatrapati Sambhajinagar', state: 'Maharashtra' },
      },
    ],
  });

  const results = await searchDestinations({
    query: 'Kranti Chowk',
    fetchImpl: okFetch,
    useCache: false,
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].name, 'Kranti Chowk');
  assert.equal(isValidCoordinate(results[0].lat, results[0].lng), true);
});

test('2. Searching an invalid or non-existent destination returns empty array cleanly', async () => {
  clearDestinationCache();
  const emptyFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => [],
  });

  const results = await searchDestinations({
    query: 'zzzznonexistentplace123',
    fetchImpl: emptyFetch,
    useCache: false,
  });
  assert.deepEqual(results, []);
});

test('4. Clearing destination cache and rejecting invalid coordinates', () => {
  clearDestinationCache();
  const parsed = parseNominatimResults([
    { place_id: 1, name: 'Bad Lat', lat: '999', lon: '75.34' },
    { place_id: 2, name: 'Missing Lon', lat: '19.87', lon: null },
  ]);
  assert.deepEqual(parsed, []);
});

test('5. Network failure and HTTP errors throw descriptive errors', async () => {
  const httpFail = async () => ({ ok: false, status: 503 });
  await assert.rejects(
    () =>
      searchDestinations({
        query: 'CIDCO',
        fetchImpl: httpFail,
        useCache: false,
      }),
    /returned status 503/
  );

  const netFail = async () => {
    throw new Error('Offline');
  };
  await assert.rejects(
    () =>
      searchDestinations({
        query: 'CIDCO',
        fetchImpl: netFail,
        useCache: false,
      }),
    /Unable to reach OpenStreetMap destination search/
  );
});

test('6. Empty or 1-character search returns empty array without calling API', async () => {
  let called = false;
  const spyFetch = async () => {
    called = true;
    return { ok: true, status: 200, json: async () => [] };
  };

  assert.deepEqual(
    await searchDestinations({ query: '   ', fetchImpl: spyFetch }),
    []
  );
  assert.deepEqual(
    await searchDestinations({ query: 'a', fetchImpl: spyFetch }),
    []
  );
  assert.equal(called, false);
});

test('7. Searching a bus stop name matches known stops', () => {
  const knownStops = [
    {
      id: 'osm_node_2633282439',
      name: 'Railway Station',
      lat: 19.860533,
      lng: 75.310704,
      isVerifiedOperating: false,
      source: 'OpenStreetMap (Overpass API)',
    },
  ];
  const matches = matchKnownBusStops('Railway', knownStops);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].category, 'Bus Stop');
  assert.equal(matches[0].name, 'Railway Station');
});

test('8. Searching a locality returns locality inside Chhatrapati Sambhajinagar', async () => {
  const localityFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => [
      {
        place_id: 2002,
        name: 'CIDCO',
        display_name: 'CIDCO, Chhatrapati Sambhajinagar, Maharashtra, India',
        lat: '19.8765',
        lon: '75.3652',
        type: 'suburb',
        address: { city: 'Chhatrapati Sambhajinagar' },
      },
    ],
  });

  const results = await searchDestinations({
    query: 'CIDCO',
    fetchImpl: localityFetch,
    useCache: false,
  });
  assert.equal(results.length, 1);
  assert.equal(results[0].category, 'suburb');
});

test('9. Results outside Chhatrapati Sambhajinagar (e.g. Pune) are filtered out', () => {
  const parsed = parseNominatimResults([
    {
      place_id: 3003,
      name: 'Shivajinagar',
      display_name: 'Shivajinagar, Pune, Maharashtra, India',
      lat: '18.5308',
      lon: '73.8475',
      type: 'suburb',
      address: { city: 'Pune', state: 'Maharashtra' },
    },
  ]);
  assert.deepEqual(parsed, []);
});
