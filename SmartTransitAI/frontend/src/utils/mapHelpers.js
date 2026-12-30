/**
 * Pure helper functions for validating and preparing bus stop markers
 * and route polylines on the React Leaflet map.
 */

export function isValidCoordinate(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Filters out stops with missing/invalid coordinates and removes duplicates
 * by stop id or coordinate pair.
 */
export function sanitizeBusStops(stops) {
  if (!Array.isArray(stops)) return [];

  const seenIds = new Set();
  const seenCoords = new Set();
  const result = [];

  for (const stop of stops) {
    if (!stop || !stop.name) continue;
    if (!isValidCoordinate(stop.lat, stop.lng)) continue;

    const coordKey = `${stop.lat.toFixed(6)},${stop.lng.toFixed(6)}`;
    if (stop.id && seenIds.has(stop.id)) continue;
    if (seenCoords.has(coordKey)) continue;

    if (stop.id) seenIds.add(stop.id);
    seenCoords.add(coordKey);
    result.push(stop);
  }

  return result;
}

function hasValidSequence(route) {
  if (!Array.isArray(route?.coordinates) || route.coordinates.length < 2) {
    return false;
  }
  return route.coordinates.every(
    (pt) => Array.isArray(pt) && pt.length >= 2 && isValidCoordinate(pt[0], pt[1])
  );
}

/**
 * Returns ONLY verified production routes with a valid ordered coordinate
 * sequence of at least 2 points. Never treats demo routes as verified.
 */
export function sanitizeVerifiedRoutes(routes) {
  if (!Array.isArray(routes)) return [];

  return routes.filter((route) => {
    if (!route) return false;
    const isVerified =
      !route.isDemo &&
      !route.is_demo &&
      (route.verified === true || route.verification_status === 'verified');
    if (!isVerified) return false;
    return hasValidSequence(route);
  });
}

/**
 * Separate, explicitly labeled preview path for DEMO / unverified routes.
 * Never mixes demo routes with verified production routes.
 */
export function sanitizeDemoRoutes(routes) {
  if (!Array.isArray(routes)) return [];

  return routes.filter((route) => {
    if (!route) return false;
    const isDemo =
      Boolean(route.isDemo) ||
      Boolean(route.is_demo) ||
      route.data_type === 'demo' ||
      route.verification_status === 'unverified';
    if (!isDemo) return false;
    return hasValidSequence(route);
  });
}
