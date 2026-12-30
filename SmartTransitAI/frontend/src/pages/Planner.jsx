import { useCallback, useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { ArrowRight, Bus, Info, MapPin, Navigation } from 'lucide-react';
import SearchBox from '../components/SearchBox';
import MapView from '../components/MapView';
import NearbyStops from '../components/NearbyStops';
import ChatAssistant from '../components/ChatAssistant';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusBanner';
import { searchJourneys } from '../services/api';
import { VERIFIED_STOPS } from '../data/transitData';

export default function Planner() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();

  const initialOrigin = searchParams.get('origin') || '';
  const initialDestination = searchParams.get('destination') || '';

  const [userLocation, setUserLocation] = useState(
    location.state?.userLocation || null
  );
  const [nearbyStops, setNearbyStops] = useState([]);
  const [selectedDestination, setSelectedDestination] = useState(
    location.state?.selectedDestination || null
  );
  const [journeySelection, setJourneySelection] = useState(() =>
    initialOrigin && initialDestination
      ? {
          origin: initialOrigin,
          originCoords: location.state?.userLocation || null,
          destination: initialDestination,
          destinationData: location.state?.selectedDestination || null,
        }
      : null
  );

  const [routes, setRoutes] = useState([]);
  const [availableDemoRoutes, setAvailableDemoRoutes] = useState([]);
  const [loadingRoutes, setLoadingRoutes] = useState(false);
  const [routeError, setRouteError] = useState('');
  const [hasFetchedRoutes, setHasFetchedRoutes] = useState(false);

  const fetchMatchingRoutes = useCallback(async (origin, destination) => {
    setLoadingRoutes(true);
    setRouteError('');
    setHasFetchedRoutes(false);

    try {
      const result = await searchJourneys({ origin, destination });
      setRoutes(result.routes);
      setAvailableDemoRoutes(result.availableDemoRoutes || []);
      setHasFetchedRoutes(true);
    } catch (err) {
      setRoutes([]);
      setAvailableDemoRoutes([]);
      setRouteError(
        err?.message || 'Unable to fetch bus routes right now. Please try again.'
      );
      setHasFetchedRoutes(true);
    } finally {
      setLoadingRoutes(false);
    }
  }, []);

  useEffect(() => {
    if (initialOrigin && initialDestination) {
      fetchMatchingRoutes(initialOrigin, initialDestination);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSearch = ({
    origin,
    originCoords,
    destination,
    destinationData,
  }) => {
    setSearchParams({ origin, destination });
    setSelectedDestination(destinationData || null);
    setJourneySelection({
      origin,
      originCoords: originCoords || userLocation,
      destination,
      destinationData,
    });
    fetchMatchingRoutes(origin, destination);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Journey Planner</h1>
        <p className="mt-1 text-sm text-slate-500">
          Select your starting location and destination in Chhatrapati
          Sambhajinagar.
        </p>
      </div>

      <SearchBox
        initialOrigin={initialOrigin}
        initialDestination={initialDestination}
        initialDestinationData={selectedDestination}
        verifiedStops={VERIFIED_STOPS}
        knownStops={nearbyStops}
        onSearch={handleSearch}
        onLocationDetected={setUserLocation}
        onDestinationSelect={setSelectedDestination}
        isSearching={loadingRoutes}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Journey Summary, Routes & Map Column */}
        <div className="space-y-4 lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900">
            Selected Journey
          </h2>

          {!journeySelection ? (
            <EmptyState
              title="Select your starting location and destination"
              description="Type 3+ characters in Destination to pick a locality, landmark, or bus stop in Chhatrapati Sambhajinagar, then click Search Journey."
            />
          ) : (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-teal-700">
                    <MapPin className="h-3.5 w-3.5" />
                    Starting Location
                  </span>
                  <p className="mt-1 text-sm font-medium text-slate-900">
                    {journeySelection.origin}
                  </p>
                  {journeySelection.originCoords && (
                    <p className="mt-1 font-mono text-[11px] text-slate-500">
                      {journeySelection.originCoords.lat},{' '}
                      {journeySelection.originCoords.lng}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-rose-700">
                    <Navigation className="h-3.5 w-3.5" />
                    Destination
                  </span>
                  <p className="mt-1 text-sm font-medium text-slate-900">
                    {journeySelection.destination}
                  </p>
                  {journeySelection.destinationData?.address && (
                    <p className="mt-0.5 text-xs text-slate-500">
                      {journeySelection.destinationData.address}
                    </p>
                  )}
                  {journeySelection.destinationData && (
                    <p className="mt-1 font-mono text-[11px] text-slate-500">
                      {journeySelection.destinationData.lat},{' '}
                      {journeySelection.destinationData.lng}
                    </p>
                  )}
                </div>
              </div>

              {loadingRoutes ? (
                <LoadingState message="Checking bus routes from database..." />
              ) : routeError ? (
                <ErrorState message={routeError} />
              ) : routes.length > 0 ? (
                <div className="space-y-3 pt-1">
                  {routes.some(
                    (r) => r.is_demo || r.verification_status !== 'verified'
                  ) && (
                    <div
                      role="status"
                      className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900"
                    >
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <div>
                        <span className="font-bold uppercase tracking-wide">
                          DEMO MODE:{' '}
                        </span>
                        Routes marked <strong>DEMO</strong> are fictional
                        demonstration entries stored for testing only. They are{' '}
                        <strong>not</strong> actual public bus services, and no
                        fares or schedules are provided.
                      </div>
                    </div>
                  )}

                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Matching Routes ({routes.length})
                  </h3>
                  {routes.map((route) => {
                    const isVerified =
                      !route.is_demo &&
                      route.verification_status === 'verified';
                    return (
                      <article
                        key={route.id}
                        className={`rounded-xl border p-4 ${
                          isVerified
                            ? 'border-emerald-200 bg-emerald-50/40'
                            : 'border-amber-300 bg-amber-50/50'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                                isVerified
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-amber-100 text-amber-700'
                              }`}
                            >
                              <Bus className="h-4 w-4" />
                            </span>
                            <h4 className="text-sm font-semibold text-slate-900">
                              Route {route.route_number}
                            </h4>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                              isVerified
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-200 text-amber-900'
                            }`}
                          >
                            {isVerified ? 'Verified Route' : 'DEMO · Fictional'}
                          </span>
                        </div>

                        <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-slate-700">
                          <span className="font-medium">{route.source}</span>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                          <span className="font-medium">{route.destination}</span>
                        </p>

                        {Array.isArray(route.stops) && route.stops.length > 0 && (
                          <p className="mt-1.5 text-xs text-slate-600">
                            <span className="font-medium text-slate-700">
                              Stops:{' '}
                            </span>
                            {route.stops.map((s) => s.name).filter(Boolean).join(' → ')}
                          </p>
                        )}

                        {route.description && (
                          <p className="mt-1 text-xs text-slate-600">
                            {route.description}
                          </p>
                        )}

                        {!isVerified && (
                          <p className="mt-2 text-[11px] font-medium text-amber-800">
                            Demonstration data only — not an actual public bus
                            service.
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : hasFetchedRoutes ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-xs text-sky-900">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                    <p>
                      Your origin and destination have been identified. However,
                      verified bus route information is currently unavailable.
                      Please try again later.
                    </p>
                  </div>

                  {availableDemoRoutes.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
                      <p className="text-xs font-semibold text-amber-900">
                        Available DEMO Routes for Testing ({availableDemoRoutes.length}) — Not Verified Public Services
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {availableDemoRoutes.map((dr) => (
                          <div
                            key={dr.id}
                            className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">
                                {dr.route_number}
                              </span>
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                DEMO
                              </span>
                            </div>
                            <p className="mt-0.5 text-slate-600">
                              {dr.source} &rarr; {dr.destination}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          )}

          <MapView
            stops={VERIFIED_STOPS}
            nearbyStops={nearbyStops}
            routes={routes.length > 0 ? routes : availableDemoRoutes}
            userLocation={userLocation}
            destinationLocation={selectedDestination}
            onLocationDetected={setUserLocation}
          />
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <NearbyStops
            userLocation={userLocation}
            stops={VERIFIED_STOPS}
            onStopsLoaded={setNearbyStops}
          />
          <ChatAssistant />
        </div>
      </div>
    </div>
  );
}
