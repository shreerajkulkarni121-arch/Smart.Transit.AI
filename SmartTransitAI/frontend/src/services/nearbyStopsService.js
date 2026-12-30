import { isValidCoordinate } from '../utils/mapHelpers.js';

export const OVERPASS_API_URL = 'https://overpass-api.de/api/interpreter';
export const DEFAULT_RADIUS_METERS = 2000;
export const EXPANDED_RADIUS_METERS = 5000;

/**
 * Calculates great-circle distance in meters using the Haversine formula.
 */
export function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/**
 * Finds nearby stops from a local verified dataset, sorted by distance.
 */
export function findNearbyLocalStops(userLocation, stops, radiusMeters = DEFAULT_RADIUS_METERS) {
  if (!userLocation || !isValidCoordinate(userLocation.lat, userLocation.lng)) {
    throw new Error('Valid GPS coordinates are required to find nearby bus stops.');
  }
  if (!Array.isArray(stops) || stops.length === 0) {
    return [];
  }

  const seen = new Set();
  const nearby = [];

  for (const stop of stops) {
    if (!stop || !isValidCoordinate(stop.lat, stop.lng)) continue;
    const key = stop.id || `${stop.lat.toFixed(6)},${stop.lng.toFixed(6)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const distanceMeters = calculateDistanceMeters(
      userLocation.lat,
      userLocation.lng,
      stop.lat,
      stop.lng
    );

    if (distanceMeters <= radiusMeters) {
      nearby.push({
        id: key,
        name: stop.name?.trim() || 'Unnamed Bus Stop',
        hasMissingName: !stop.name?.trim(),
        lat: Number(stop.lat.toFixed(6)),
        lng: Number(stop.lng.toFixed(6)),
        distanceMeters,
        source: 'Verified Local Data',
        verificationStatus: 'verified',
        isVerifiedOperating: true,
        code: stop.code || null,
      });
    }
  }

  return nearby.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

/**
 * Parses and deduplicates OpenStreetMap Overpass API elements into stop objects.
 * Avoids duplicate representations (e.g. platform + stop_position for the same stop).
 */
export function parseOverpassElements(elements, userLocation, radiusMeters) {
  if (!Array.isArray(elements)) {
    throw new Error('Unexpected response format from OpenStreetMap Overpass API.');
  }

  const rawParsed = [];
  const seenElementIds = new Set();

  for (const el of elements) {
    if (!el || !el.type || !el.id) continue;
    const elementKey = `osm_${el.type}_${el.id}`;
    if (seenElementIds.has(elementKey)) continue;
    seenElementIds.add(elementKey);

    const lat = el.type === 'node' ? el.lat : el.center?.lat;
    const lng = el.type === 'node' ? el.lon : el.center?.lon;
    if (!isValidCoordinate(lat, lng)) continue;

    const tags = el.tags || {};
    const rawName = tags.name || tags['name:en'] || tags.ref || '';
    const trimmedName = typeof rawName === 'string' ? rawName.trim() : '';

    const distanceMeters = calculateDistanceMeters(
      userLocation.lat,
      userLocation.lng,
      lat,
      lng
    );
    if (distanceMeters > radiusMeters) continue;

    const isStopPosition = tags.public_transport === 'stop_position';

    rawParsed.push({
      id: elementKey,
      osmId: el.id,
      osmType: el.type,
      name: trimmedName || `Unnamed Bus Stop (OSM #${el.id})`,
      normalizedName: trimmedName.toLowerCase(),
      hasMissingName: !trimmedName,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      distanceMeters,
      isStopPosition,
      source: 'OpenStreetMap (Overpass API)',
      sourceUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
      verificationStatus: 'mapped_unverified',
      isVerifiedOperating: false,
    });
  }

  // Prefer passenger platforms / highway=bus_stop over stop_position when deduplicating
  rawParsed.sort((a, b) => {
    if (a.isStopPosition !== b.isStopPosition) {
      return a.isStopPosition ? 1 : -1;
    }
    return a.distanceMeters - b.distanceMeters;
  });

  const deduplicated = [];
  for (const candidate of rawParsed) {
    const isDuplicate = deduplicated.some((existing) => {
      const gap = calculateDistanceMeters(
        existing.lat,
        existing.lng,
        candidate.lat,
        candidate.lng
      );
      if (
        candidate.normalizedName &&
        existing.normalizedName &&
        candidate.normalizedName === existing.normalizedName &&
        gap <= 40
      ) {
        return true;
      }
      return gap <= 12;
    });

    if (!isDuplicate) {
      const { normalizedName, isStopPosition, ...cleanStop } = candidate;
      deduplicated.push(cleanStop);
    }
  }

  return deduplicated.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

/**
 * Fetches nearby bus stops from OpenStreetMap Overpass API around userLocation.
 */
export async function fetchOverpassNearbyStops(
  userLocation,
  radiusMeters = DEFAULT_RADIUS_METERS,
  fetchImpl = fetch,
  timeoutMs = 12000
) {
  if (!userLocation || !isValidCoordinate(userLocation.lat, userLocation.lng)) {
    throw new Error('Valid GPS coordinates are required to search OpenStreetMap.');
  }

  const { lat, lng } = userLocation;
  const query = `[out:json][timeout:15];(node["highway"="bus_stop"](around:${radiusMeters},${lat},${lng});node["public_transport"="platform"]["bus"="yes"](around:${radiusMeters},${lat},${lng});node["public_transport"="stop_position"]["bus"="yes"](around:${radiusMeters},${lat},${lng});way["highway"="bus_stop"](around:${radiusMeters},${lat},${lng});way["public_transport"="platform"]["bus"="yes"](around:${radiusMeters},${lat},${lng}););out center;`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetchImpl(OVERPASS_API_URL, {
      method: 'POST',
      headers: {
        Accept: '*/*',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('OpenStreetMap Overpass request timed out. Please try again.');
    }
    throw new Error('Unable to reach OpenStreetMap Overpass API. Check your internet connection.');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(
      `OpenStreetMap Overpass API returned status ${response.status}. Please try again shortly.`
    );
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('Received invalid JSON from OpenStreetMap Overpass API.');
  }

  if (!data || !Array.isArray(data.elements)) {
    throw new Error('Unexpected response format from OpenStreetMap Overpass API.');
  }

  return parseOverpassElements(data.elements, userLocation, radiusMeters);
}

/**
 * Main entry point used by NearbyStops:
 * 1. Uses local verified stops if available.
 * 2. Falls back to OpenStreetMap Overpass API when local verified data is empty.
 */
export async function getNearbyBusStops({
  userLocation,
  radiusMeters = DEFAULT_RADIUS_METERS,
  verifiedStops = [],
  fetchImpl = fetch,
}) {
  if (!userLocation || !isValidCoordinate(userLocation.lat, userLocation.lng)) {
    throw new Error('Valid GPS coordinates are required to find nearby bus stops.');
  }

  if (Array.isArray(verifiedStops) && verifiedStops.length > 0) {
    const localStops = findNearbyLocalStops(userLocation, verifiedStops, radiusMeters);
    return {
      stops: localStops,
      source: 'verified_local',
      sourceLabel: 'Verified Local Dataset',
    };
  }

  const osmStops = await fetchOverpassNearbyStops(
    userLocation,
    radiusMeters,
    fetchImpl
  );
  return {
    stops: osmStops,
    source: 'openstreetmap_overpass',
    sourceLabel: 'OpenStreetMap (Mapped · Unverified Operating Status)',
  };
}
