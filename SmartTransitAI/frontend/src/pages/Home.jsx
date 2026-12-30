import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bus, Compass, MapPin, ShieldCheck } from 'lucide-react';
import SearchBox from '../components/SearchBox';
import MapView from '../components/MapView';
import NearbyStops from '../components/NearbyStops';
import ChatAssistant from '../components/ChatAssistant';
import { fetchAllRoutes } from '../services/api';
import { VERIFIED_STOPS } from '../data/transitData';

export default function Home() {
  const navigate = useNavigate();
  const [userLocation, setUserLocation] = useState(null);
  const [nearbyStops, setNearbyStops] = useState([]);
  const [selectedDestination, setSelectedDestination] = useState(null);
  const [mapRoutes, setMapRoutes] = useState([]);

  useEffect(() => {
    let active = true;
    fetchAllRoutes()
      .then((res) => {
        if (active) setMapRoutes(res.routes);
      })
      .catch(() => {
        // Keep map and nearby stops working even if backend route fetch fails
        if (active) setMapRoutes([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSearch = ({
    origin,
    originCoords,
    destination,
    destinationData,
  }) => {
    const params = new URLSearchParams({ origin, destination });
    navigate(`/planner?${params.toString()}`, {
      state: {
        userLocation: originCoords || userLocation,
        selectedDestination: destinationData || selectedDestination,
      },
    });
  };

  return (
    <div className="space-y-8">
      {/* Hero Section */}
      <section className="rounded-3xl bg-gradient-to-br from-teal-700 via-teal-600 to-sky-700 px-6 py-10 text-white shadow-md sm:px-10 sm:py-12">
        <div className="max-w-3xl space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur">
            <MapPin className="h-3.5 w-3.5" />
            Chhatrapati Sambhajinagar, Maharashtra
          </span>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            SmartTransit AI
          </h1>
          <p className="text-sm text-teal-50 sm:text-base">
            Plan public transport journeys across Chhatrapati Sambhajinagar with
            an interactive city map, nearby stop discovery, and an AI-ready
            transit assistant.
          </p>
        </div>

        <div className="mt-6 text-slate-900">
          <SearchBox
            verifiedStops={VERIFIED_STOPS}
            knownStops={nearbyStops}
            onSearch={handleSearch}
            onLocationDetected={setUserLocation}
            onDestinationSelect={setSelectedDestination}
          />
        </div>
      </section>

      {/* Feature Highlights */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <Compass className="h-6 w-6 text-teal-600" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Journey Planner
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Compare fastest, cheapest, and least-walking options with transparent
            status labels.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <Bus className="h-6 w-6 text-sky-600" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Live OpenStreetMap View
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Centered on Chhatrapati Sambhajinagar. Displays verified bus stops
            and routes as data becomes available.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <ShieldCheck className="h-6 w-6 text-emerald-600" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Verified Data First
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Clearly separates verified transit records from demonstration
            placeholders.
          </p>
        </div>
      </section>

      {/* Map, Nearby Stops & Assistant */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <MapView
            stops={VERIFIED_STOPS}
            nearbyStops={nearbyStops}
            routes={mapRoutes}
            userLocation={userLocation}
            destinationLocation={selectedDestination}
            onLocationDetected={setUserLocation}
          />
          <NearbyStops
            userLocation={userLocation}
            stops={VERIFIED_STOPS}
            onStopsLoaded={setNearbyStops}
          />
        </div>
        <div>
          <ChatAssistant />
        </div>
      </div>
    </div>
  );
}
