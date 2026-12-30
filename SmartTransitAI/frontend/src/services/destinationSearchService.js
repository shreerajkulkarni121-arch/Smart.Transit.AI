import { isValidCoordinate } from '../utils/mapHelpers.js';
import { isWithinSupportedCity } from './locationService.js';

export const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
// Bounding box around Chhatrapati Sambhajinagar: left,top,right,bottom
export const SAMBHAJINAGAR_VIEWBOX = '75.20,19.98,75.50,19.75';

const searchCache = new Map();

export function clearDestinationCache() {
  searchCache.clear();
}

/**
 * Searches matching bus stops from already-loaded local or nearby OSM stops.
 */
export function matchKnownBusStops(query, knownStops = []) {
  const q = (query || '').trim().toLowerCase();
  if (q.length < 2 || !Array.isArray(knownStops)) return [];

  const matches = [];
  for (const stop of knownStops) {
    if (!stop || !stop.name) continue;
    if (!isValidCoordinate(stop.lat, stop.lng)) continue;
    if (stop.name.toLowerCase().includes(q)) {
      matches.push({
        id: `stop_${stop.id || `${stop.lat},${stop.lng}`}`,
        name: stop.name,
        address: stop.isVerifiedOperating
          ? 'Verified Bus Stop · Chhatrapati Sambhajinagar'
          : 'OpenStreetMap Bus Stop (Mapped · Unverified)',
        lat: Number(stop.lat.toFixed(6)),
        lng: Number(stop.lng.toFixed(6)),
        category: 'Bus Stop',
        source: stop.source || 'OpenStreetMap',
      });
    }
  }
  return matches.slice(0, 4);
}

/**
 * Parses and filters Nominatim /search results to Chhatrapati Sambhajinagar only.
 */
export function parseNominatimResults(items) {
  if (!Array.isArray(items)) {
    throw new Error('Unexpected response format from OpenStreetMap Nominatim.');
  }

  const parsed = [];
  const seen = new Set();

  for (const item of items) {
    if (!item) continue;
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!isValidCoordinate(lat, lng)) continue;

    const cityCheck = isWithinSupportedCity(lat, lng, item.address || null);
    if (!cityCheck.supported) continue;

    const name =
      (item.name && item.name.trim()) ||
      (item.display_name ? item.display_name.split(',')[0].trim() : '');
    if (!name) continue;

    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));
    const dedupKey = `${name.toLowerCase()}|${roundedLat.toFixed(4)}|${roundedLng.toFixed(4)}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    parsed.push({
      id: `osm_place_${item.place_id || dedupKey}`,
      name,
      address: item.display_name || `${name}, Chhatrapati Sambhajinagar`,
      lat: roundedLat,
      lng: roundedLng,
      category: item.type ? item.type.replace(/_/g, ' ') : 'Place',
      source: 'OpenStreetMap Nominatim',
    });
  }

  return parsed;
}

/**
 * Searches destinations in Chhatrapati Sambhajinagar using known stops + Nominatim.
 */
export async function searchDestinations({
  query,
  knownStops = [],
  fetchImpl = fetch,
  timeoutMs = 10000,
  useCache = true,
}) {
  const trimmed = (query || '').trim();
  if (trimmed.length < 2) {
    return [];
  }

  const stopMatches = matchKnownBusStops(trimmed, knownStops);
  const cacheKey = trimmed.toLowerCase();

  if (useCache && searchCache.has(cacheKey)) {
    const cachedPlaces = searchCache.get(cacheKey);
    return deduplicateCombined([...stopMatches, ...cachedPlaces]);
  }

  const params = new URLSearchParams({
    q: `${trimmed}, Chhatrapati Sambhajinagar, Maharashtra`,
    format: 'jsonv2',
    addressdetails: '1',
    limit: '6',
    countrycodes: 'in',
    viewbox: SAMBHAJINAGAR_VIEWBOX,
    bounded: '1',
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetchImpl(`${NOMINATIM_SEARCH_URL}?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Destination search timed out. Please try again.');
    }
    throw new Error(
      'Unable to reach OpenStreetMap destination search. Check your internet connection.'
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(
      `Destination search returned status ${response.status}. Please try again shortly.`
    );
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('Received invalid JSON from destination search.');
  }

  const places = parseNominatimResults(data);
  if (useCache) {
    searchCache.set(cacheKey, places);
  }

  return deduplicateCombined([...stopMatches, ...places]);
}

function deduplicateCombined(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = `${item.name.toLowerCase()}|${item.lat.toFixed(3)}|${item.lng.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}
