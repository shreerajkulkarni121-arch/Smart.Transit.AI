import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getGeolocationErrorMessage,
  isWithinSupportedCity,
  requestBrowserPosition,
  reverseGeocode,
} from '../src/services/locationService.js';

test('1. GPS permission granted returns rounded coordinates and accuracy', async () => {
  const mockGeolocation = {
    getCurrentPosition(success) {
      success({
        coords: {
          latitude: 19.8762123,
          longitude: 75.3433456,
          accuracy: 18.4,
        },
      });
    },
  };

  const result = await requestBrowserPosition(mockGeolocation);
  assert.equal(result.lat, 19.876212);
  assert.equal(result.lng, 75.343346);
  assert.equal(result.accuracy, 18);
});

test('2. GPS permission denied returns helpful error and allows manual entry', async () => {
  const mockGeolocation = {
    getCurrentPosition(_success, error) {
      error({ code: 1 });
    },
  };

  await assert.rejects(
    () => requestBrowserPosition(mockGeolocation),
    /Location permission was denied/
  );
});

test('3. Location request timeout returns timeout error message', async () => {
  const mockGeolocation = {
    getCurrentPosition(_success, error) {
      error({ code: 3 });
    },
  };

  await assert.rejects(
    () => requestBrowserPosition(mockGeolocation),
    /Location request timed out/
  );
  assert.match(getGeolocationErrorMessage({ code: 3 }), /timed out/);
});

test('4. Reverse geocoding failure rejects cleanly without inventing an address', async () => {
  const failingFetch = async () => ({
    ok: false,
    status: 503,
    json: async () => ({}),
  });

  await assert.rejects(
    () => reverseGeocode(19.8762, 75.3433, failingFetch),
    /Reverse geocoding failed with status 503/
  );

  const emptyFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({}),
  });

  await assert.rejects(
    () => reverseGeocode(19.8762, 75.3433, emptyFetch),
    /No readable address returned/
  );
});

test('5. User outside supported city (e.g. Pune) is flagged as outside Chhatrapati Sambhajinagar', () => {
  // Pune coordinates (~18.5204, 73.8567)
  const outside = isWithinSupportedCity(18.5204, 73.8567, {
    city: 'Pune',
    state: 'Maharashtra',
  });
  assert.equal(outside.supported, false);
  assert.ok(outside.distanceKm > 150);

  // Chhatrapati Sambhajinagar coordinates (19.8762, 75.3433)
  const inside = isWithinSupportedCity(19.8762, 75.3433, {
    city: 'Chhatrapati Sambhajinagar',
  });
  assert.equal(inside.supported, true);
});

test('6. Reverse geocoding success returns readable address for manual editing', async () => {
  const okFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      display_name: 'Kranti Chowk, Chhatrapati Sambhajinagar, Maharashtra, India',
      address: { city: 'Chhatrapati Sambhajinagar', state: 'Maharashtra' },
    }),
  });

  const geo = await reverseGeocode(19.8762, 75.3433, okFetch);
  assert.equal(
    geo.displayName,
    'Kranti Chowk, Chhatrapati Sambhajinagar, Maharashtra, India'
  );
  assert.equal(geo.address.city, 'Chhatrapati Sambhajinagar');
});
