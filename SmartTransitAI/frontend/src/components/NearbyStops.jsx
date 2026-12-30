import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, MapPin, Navigation, RefreshCw } from 'lucide-react';
import {
  DEFAULT_RADIUS_METERS,
  EXPANDED_RADIUS_METERS,
  getNearbyBusStops,
} from '../services/nearbyStopsService';
import { EmptyState, ErrorState, LoadingState } from './StatusBanner';

export default function NearbyStops({
  userLocation,
  stops = [],
  onStopsLoaded,
}) {
  const [radiusMeters, setRadiusMeters] = useState(DEFAULT_RADIUS_METERS);
  const [nearbyStops, setNearbyStops] = useState([]);
  const [sourceLabel, setSourceLabel] = useState('');
  const [sourceType, setSourceType] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadStops = useCallback(async () => {
    if (!userLocation) {
      setNearbyStops([]);
      setError('');
      if (onStopsLoaded) onStopsLoaded([]);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const result = await getNearbyBusStops({
        userLocation,
        radiusMeters,
        verifiedStops: stops,
      });
      setNearbyStops(result.stops);
      setSourceLabel(result.sourceLabel);
      setSourceType(result.source);
      if (onStopsLoaded) onStopsLoaded(result.stops);
    } catch (err) {
      setNearbyStops([]);
      setError(
        err.message || 'Unable to load nearby bus stops. Please try again.'
      );
      if (onStopsLoaded) onStopsLoaded([]);
    } finally {
      setLoading(false);
    }
  }, [userLocation, radiusMeters, stops, onStopsLoaded]);

  useEffect(() => {
    loadStops();
  }, [loadStops]);

  const radiusKm = radiusMeters / 1000;

  return (
    <section
      aria-label="Nearby Bus Stops"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <MapPin className="h-4 w-4 text-teal-600" />
            Nearby Bus Stops
          </h2>
          <p className="text-xs text-slate-500">
            Within {radiusKm} km of your detected location
          </p>
        </div>

        {/* Search Radius Toggle: 2 km / 5 km */}
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          {[DEFAULT_RADIUS_METERS, EXPANDED_RADIUS_METERS].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRadiusMeters(r)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                radiusMeters === r
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {r / 1000} km
            </button>
          ))}
        </div>
      </div>

      {!userLocation ? (
        <EmptyState
          title="Location not detected yet"
          description="Click 'Detect My Location' or 'Locate Me' on the map to find nearby bus stops."
        />
      ) : loading ? (
        <LoadingState
          message={`Searching for bus stops within ${radiusKm} km...`}
        />
      ) : error ? (
        <div className="space-y-3">
          <ErrorState message={error} />
          <button
            type="button"
            onClick={loadStops}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : nearbyStops.length === 0 ? (
        <div className="space-y-3">
          <EmptyState
            title={`No bus stops found within ${radiusKm} km`}
            description="No mapped bus stops were returned for this radius."
          />
          {radiusMeters === DEFAULT_RADIUS_METERS && (
            <button
              type="button"
              onClick={() => setRadiusMeters(EXPANDED_RADIUS_METERS)}
              className="w-full rounded-xl border border-teal-300 bg-teal-50 px-4 py-2 text-xs font-semibold text-teal-800 transition hover:bg-teal-100"
            >
              Expand search radius to 5 km
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
            <span>
              Found <strong className="text-slate-800">{nearbyStops.length}</strong>{' '}
              stop{nearbyStops.length === 1 ? '' : 's'}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 font-medium ${
                sourceType === 'verified_local'
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {sourceLabel}
            </span>
          </div>

          <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto pr-1">
            {nearbyStops.map((stop) => (
              <li
                key={stop.id}
                className="flex items-start justify-between gap-3 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-800">
                    {stop.name}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {stop.lat}, {stop.lng}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        stop.isVerifiedOperating
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {stop.isVerifiedOperating
                        ? 'Verified Operating'
                        : 'OSM Mapped (Unverified)'}
                    </span>
                    {stop.sourceUrl && (
                      <a
                        href={stop.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-[10px] text-sky-700 hover:underline"
                      >
                        OSM <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                </div>

                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700">
                  <Navigation className="h-3 w-3" />
                  {stop.distanceMeters < 1000
                    ? `${stop.distanceMeters} m`
                    : `${(stop.distanceMeters / 1000).toFixed(2)} km`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
