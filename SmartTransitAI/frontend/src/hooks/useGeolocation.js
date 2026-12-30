import { useCallback, useState } from 'react';
import {
  isWithinSupportedCity,
  requestBrowserPosition,
  reverseGeocode,
} from '../services/locationService';

/**
 * Reusable React hook for on-demand GPS detection & OpenStreetMap reverse geocoding.
 * Does NOT request GPS permission automatically on mount.
 * Does NOT store precise coordinates permanently.
 */
export function useGeolocation() {
  const [status, setStatus] = useState('idle'); // 'idle' | 'locating' | 'geocoding' | 'success' | 'error'
  const [coords, setCoords] = useState(null);
  const [address, setAddress] = useState('');
  const [geocodeFailed, setGeocodeFailed] = useState(false);
  const [outsideCity, setOutsideCity] = useState(false);
  const [distanceFromCityKm, setDistanceFromCityKm] = useState(null);
  const [error, setError] = useState('');

  const detectLocation = useCallback(async () => {
    setError('');
    setGeocodeFailed(false);
    setOutsideCity(false);
    setDistanceFromCityKm(null);
    setStatus('locating');

    let detectedCoords;
    try {
      detectedCoords = await requestBrowserPosition();
      setCoords(detectedCoords);
    } catch (err) {
      setStatus('error');
      setError(err.message || 'Unable to detect your current location.');
      return null;
    }

    // Reverse geocode coordinates into a readable address
    setStatus('geocoding');
    let resolvedAddress = '';
    let addressObj = null;

    try {
      const geo = await reverseGeocode(detectedCoords.lat, detectedCoords.lng);
      resolvedAddress = geo.displayName;
      addressObj = geo.address;
      setAddress(resolvedAddress);
    } catch {
      // Do NOT invent an address when reverse geocoding fails
      setAddress('');
      setGeocodeFailed(true);
    }

    const cityCheck = isWithinSupportedCity(
      detectedCoords.lat,
      detectedCoords.lng,
      addressObj
    );
    setOutsideCity(!cityCheck.supported);
    setDistanceFromCityKm(cityCheck.distanceKm);
    setStatus('success');

    return {
      coords: detectedCoords,
      address: resolvedAddress,
      geocodeFailed: !resolvedAddress,
      outsideCity: !cityCheck.supported,
      distanceFromCityKm: cityCheck.distanceKm,
    };
  }, []);

  const clearLocationError = useCallback(() => {
    setError('');
  }, []);

  return {
    status,
    isDetecting: status === 'locating' || status === 'geocoding',
    coords,
    address,
    geocodeFailed,
    outsideCity,
    distanceFromCityKm,
    error,
    detectLocation,
    clearLocationError,
  };
}
