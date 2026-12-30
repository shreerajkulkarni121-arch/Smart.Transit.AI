import { CITY_INFO } from '../data/transitData.js';

const NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';
const SUPPORTED_CITY_RADIUS_KM = 30;

/**
 * Computes great-circle distance in kilometers between two coordinates.
 */
export function calculateDistanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Checks if coordinates (and optional reverse-geocoded address) fall within
 * Chhatrapati Sambhajinagar, Maharashtra.
 */
export function isWithinSupportedCity(lat, lng, addressObj = null) {
  const [cityLat, cityLng] = CITY_INFO.center;
  const distanceKm = calculateDistanceKm(lat, lng, cityLat, cityLng);

  if (distanceKm <= SUPPORTED_CITY_RADIUS_KM) {
    return { supported: true, distanceKm: Number(distanceKm.toFixed(1)) };
  }

  if (addressObj) {
    const cityText = [
      addressObj.city,
      addressObj.town,
      addressObj.county,
      addressObj.state_district,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    if (
      cityText.includes('chhatrapati sambhajinagar') ||
      cityText.includes('sambhajinagar') ||
      cityText.includes('aurangabad')
    ) {
      return { supported: true, distanceKm: Number(distanceKm.toFixed(1)) };
    }
  }

  return { supported: false, distanceKm: Number(distanceKm.toFixed(1)) };
}

/**
 * Maps browser GeolocationPositionError codes to user-friendly messages.
 */
export function getGeolocationErrorMessage(error) {
  if (!error) {
    return 'Unable to detect your location. Please enter your starting location manually.';
  }
  switch (error.code) {
    case 1:
      return 'Location permission was denied. Please allow location access in your browser or enter your starting location manually.';
    case 2:
      return 'Location information is currently unavailable. Please check your GPS/network or enter your starting location manually.';
    case 3:
      return 'Location request timed out. Please try again or enter your starting location manually.';
    default:
      return 'Unable to detect your location. Please enter your starting location manually.';
  }
}

/**
 * Reverse-geocodes latitude/longitude using OpenStreetMap Nominatim.
 * Respects usage policy: only called on explicit user action, no secrets exposed.
 * Never invents an address if the request fails.
 */
export async function reverseGeocode(lat, lng, fetchImpl = fetch) {
  const params = new URLSearchParams({
    format: 'jsonv2',
    lat: String(lat),
    lon: String(lng),
    addressdetails: '1',
    zoom: '18',
  });

  const response = await fetchImpl(`${NOMINATIM_REVERSE_URL}?${params.toString()}`, {
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Reverse geocoding failed with status ${response.status}`);
  }

  const data = await response.json();
  if (!data || !data.display_name) {
    throw new Error('No readable address returned by reverse geocoding service.');
  }

  return {
    displayName: data.display_name,
    address: data.address || {},
  };
}

/**
 * Requests current browser GPS position via navigator.geolocation.
 * Only call this in response to an explicit user click.
 */
export function requestBrowserPosition(
  geolocation = typeof navigator !== 'undefined' ? navigator.geolocation : null,
  options = { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
) {
  return new Promise((resolve, reject) => {
    if (!geolocation) {
      reject(new Error('Geolocation is not supported by your browser.'));
      return;
    }

    geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
          accuracy: position.coords.accuracy
            ? Math.round(position.coords.accuracy)
            : null,
        });
      },
      (err) => {
        reject(new Error(getGeolocationErrorMessage(err)));
      },
      options
    );
  });
}
