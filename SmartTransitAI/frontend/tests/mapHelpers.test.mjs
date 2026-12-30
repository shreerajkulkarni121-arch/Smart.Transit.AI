import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidCoordinate,
  sanitizeBusStops,
  sanitizeDemoRoutes,
  sanitizeVerifiedRoutes,
} from '../src/utils/mapHelpers.js';

test('1. isValidCoordinate accepts valid coordinates and rejects invalid ones', () => {
  assert.equal(isValidCoordinate(19.8762, 75.3433), true);
  assert.equal(isValidCoordinate(-90, 180), true);
  assert.equal(isValidCoordinate(91, 75.34), false);
  assert.equal(isValidCoordinate(19.87, -181), false);
  assert.equal(isValidCoordinate(NaN, 75.34), false);
  assert.equal(isValidCoordinate('19.87', 75.34), false);
  assert.equal(isValidCoordinate(null, null), false);
});

test('2. sanitizeBusStops filters invalid coordinates and removes duplicate markers', () => {
  const input = [
    { id: 's1', name: 'Stop A', lat: 19.8762, lng: 75.3433 },
    { id: 's1', name: 'Stop A Duplicate ID', lat: 19.88, lng: 75.35 },
    { id: 's2', name: 'Stop A Duplicate Coords', lat: 19.8762, lng: 75.3433 },
    { id: 's3', name: 'Invalid Stop', lat: null, lng: 75.34 },
    { id: 's4', name: 'Out of Range', lat: 120, lng: 75.34 },
    { id: 's5', name: 'Stop B', lat: 19.881, lng: 75.351 },
  ];

  const stops = sanitizeBusStops(input);
  assert.equal(stops.length, 2);
  assert.deepEqual(
    stops.map((s) => s.id),
    ['s1', 's5']
  );
});

test('3. sanitizeVerifiedRoutes keeps only verified routes with valid >=2 point sequences', () => {
  const input = [
    {
      id: 'r1',
      name: 'Verified Route 1',
      verified: true,
      isDemo: false,
      coordinates: [
        [19.8762, 75.3433],
        [19.881, 75.351],
      ],
    },
    {
      id: 'r2',
      name: 'Demo Route',
      verified: false,
      isDemo: true,
      coordinates: [
        [19.8762, 75.3433],
        [19.881, 75.351],
      ],
    },
    {
      id: 'r3',
      name: 'Missing Sequence',
      verified: true,
      isDemo: false,
      coordinates: [[19.8762, 75.3433]],
    },
    {
      id: 'r4',
      name: 'Invalid Sequence Coords',
      verified: true,
      isDemo: false,
      coordinates: [
        [19.8762, 75.3433],
        [null, 75.351],
      ],
    },
  ];

  const routes = sanitizeVerifiedRoutes(input);
  assert.equal(routes.length, 1);
  assert.equal(routes[0].id, 'r1');
});

test('4. sanitize helpers handle empty or non-array inputs safely', () => {
  assert.deepEqual(sanitizeBusStops(null), []);
  assert.deepEqual(sanitizeBusStops([]), []);
  assert.deepEqual(sanitizeVerifiedRoutes(undefined), []);
  assert.deepEqual(sanitizeVerifiedRoutes([]), []);
  assert.deepEqual(sanitizeDemoRoutes(undefined), []);
});

test('5. sanitizeDemoRoutes returns only demo/unverified routes with >=2 valid coordinates', () => {
  const input = [
    {
      id: 7,
      route_number: 'DEMO-101',
      is_demo: true,
      verification_status: 'unverified',
      coordinates: [
        [19.860533, 75.310704],
        [19.874518, 75.362663],
        [19.865661, 75.471069],
      ],
    },
    {
      id: 1,
      route_number: 'REAL-1',
      is_demo: false,
      verification_status: 'verified',
      coordinates: [
        [19.860533, 75.310704],
        [19.874518, 75.362663],
      ],
    },
  ];
  assert.deepEqual(sanitizeVerifiedRoutes(input).map((r) => r.id), [1]);
  assert.deepEqual(sanitizeDemoRoutes(input).map((r) => r.id), [7]);
});
