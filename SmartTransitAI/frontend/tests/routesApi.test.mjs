import test from 'node:test';
import assert from 'node:assert/strict';
import { searchJourneys } from '../src/services/api.js';

test('1. searchJourneys rejects missing origin or destination', async () => {
  await assert.rejects(
    () => searchJourneys({ origin: '', destination: 'Shendra' }),
    /both a starting location and a destination/
  );
  await assert.rejects(
    () => searchJourneys({ origin: 'Railway Station', destination: '  ' }),
    /both a starting location and a destination/
  );
});

test('2. searchJourneys calls GET /api/routes with origin and destination query params', async () => {
  let capturedUrl = '';
  const mockFetch = async (url) => {
    capturedUrl = url;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        routes: [
          {
            id: 1,
            route_number: '101',
            source: 'Railway Station',
            destination: 'Shendra',
            verification_status: 'unverified',
          },
        ],
        count: 1,
      }),
    };
  };

  const result = await searchJourneys(
    { origin: 'Railway Station', destination: 'Shendra' },
    { apiBaseUrl: 'http://localhost:8000', fetchImpl: mockFetch }
  );

  assert.equal(
    capturedUrl,
    'http://localhost:8000/api/routes?origin=Railway+Station&destination=Shendra'
  );
  assert.equal(result.count, 1);
  assert.equal(result.routes[0].verification_status, 'unverified');
});

test('3. searchJourneys returns empty array when backend has no matching routes', async () => {
  const emptyFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ routes: [], count: 0 }),
  });

  const result = await searchJourneys(
    { origin: 'Railway Station', destination: 'CIDCO' },
    { apiBaseUrl: 'http://localhost:8000', fetchImpl: emptyFetch }
  );

  assert.deepEqual(result.routes, []);
  assert.equal(result.count, 0);
});

test('4. searchJourneys handles backend unavailable and HTTP errors safely', async () => {
  const downFetch = async () => {
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(
    () =>
      searchJourneys(
        { origin: 'A', destination: 'B' },
        { fetchImpl: downFetch }
      ),
    /Unable to reach the SmartTransit AI backend/
  );

  const errFetch = async () => ({
    ok: false,
    status: 503,
    json: async () => ({ detail: 'Supabase is not configured.' }),
  });
  await assert.rejects(
    () =>
      searchJourneys(
        { origin: 'A', destination: 'B' },
        { fetchImpl: errFetch }
      ),
    /Supabase is not configured/
  );
});
