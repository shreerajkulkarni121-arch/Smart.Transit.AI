import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Info,
  Loader2,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  Route as RouteIcon,
} from 'lucide-react';
import { CITY_INFO } from '../data/transitData';
import { useGeolocation } from '../hooks/useGeolocation';
import {
  isValidCoordinate,
  sanitizeBusStops,
  sanitizeDemoRoutes,
  sanitizeVerifiedRoutes,
} from '../utils/mapHelpers';

const userLocationIcon = L.divIcon({
  className: 'smarttransit-user-marker',
  html: `<div style="width:18px;height:18px;border-radius:9999px;background:#0284c7;border:3px solid #ffffff;box-shadow:0 2px 8px rgba(2,132,199,0.5);"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const busStopIcon = L.divIcon({
  className: 'smarttransit-stop-marker',
  html: `<div style="width:24px;height:24px;border-radius:8px;background:#0d9488;color:#ffffff;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.3);">B</div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

const osmStopIcon = L.divIcon({
  className: 'smarttransit-osm-stop-marker',
  html: `<div style="width:22px;height:22px;border-radius:7px;background:#d97706;color:#ffffff;font-weight:700;font-size:11px;display:flex;align-items:center;justify-content:center;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.3);">B</div>`,
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

const destinationIcon = L.divIcon({
  className: 'smarttransit-destination-marker',
  html: `<div style="width:24px;height:24px;border-radius:9999px;background:#e11d48;color:#ffffff;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;border:2px solid #ffffff;box-shadow:0 2px 8px rgba(225,29,72,0.45);">D</div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

function MapController({ mapRef, userLocation, destinationLocation }) {
  const map = useMap();

  useEffect(() => {
    mapRef.current = map;
  }, [map, mapRef]);

  useEffect(() => {
    const hasUser =
      userLocation && isValidCoordinate(userLocation.lat, userLocation.lng);
    const hasDest =
      destinationLocation &&
      isValidCoordinate(destinationLocation.lat, destinationLocation.lng);

    if (hasUser && hasDest) {
      map.fitBounds(
        [
          [userLocation.lat, userLocation.lng],
          [destinationLocation.lat, destinationLocation.lng],
        ],
        { padding: [45, 45], maxZoom: 14 }
      );
    } else if (hasDest) {
      map.flyTo([destinationLocation.lat, destinationLocation.lng], 14, {
        duration: 0.8,
      });
    } else if (hasUser) {
      map.flyTo([userLocation.lat, userLocation.lng], 14, { duration: 0.8 });
    }
  }, [map, userLocation, destinationLocation]);

  return null;
}

export default function MapView({
  stops = [],
  nearbyStops = [],
  routes = [],
  userLocation = null,
  destinationLocation = null,
  onLocationDetected,
  heightClass = 'h-72 sm:h-80 lg:h-96',
}) {
  const mapRef = useRef(null);
  const [showStops, setShowStops] = useState(true);
  const [showRoutes, setShowRoutes] = useState(true);
  const [selectedRouteId, setSelectedRouteId] = useState('all');

  const {
    isDetecting,
    error: gpsError,
    detectLocation,
    clearLocationError,
  } = useGeolocation();

  const validStops = useMemo(() => sanitizeBusStops(stops), [stops]);
  const validNearbyStops = useMemo(
    () => sanitizeBusStops(nearbyStops),
    [nearbyStops]
  );
  const totalStopCount = validStops.length + validNearbyStops.length;
  const verifiedRoutes = useMemo(() => sanitizeVerifiedRoutes(routes), [routes]);
  const demoRoutes = useMemo(() => sanitizeDemoRoutes(routes), [routes]);
  const allDrawableRoutes = useMemo(
    () => [...verifiedRoutes, ...demoRoutes],
    [verifiedRoutes, demoRoutes]
  );

  const displayedVerifiedRoutes = useMemo(() => {
    if (!showRoutes) return [];
    if (selectedRouteId === 'all') return verifiedRoutes;
    return verifiedRoutes.filter((r) => String(r.id) === String(selectedRouteId));
  }, [verifiedRoutes, showRoutes, selectedRouteId]);

  const displayedDemoRoutes = useMemo(() => {
    if (!showRoutes) return [];
    if (selectedRouteId === 'all') return demoRoutes;
    return demoRoutes.filter((r) => String(r.id) === String(selectedRouteId));
  }, [demoRoutes, showRoutes, selectedRouteId]);

  const handleLocateMe = async () => {
    clearLocationError();
    if (userLocation && isValidCoordinate(userLocation.lat, userLocation.lng)) {
      mapRef.current?.flyTo([userLocation.lat, userLocation.lng], 14, {
        duration: 0.7,
      });
      return;
    }

    const result = await detectLocation();
    if (result?.coords) {
      mapRef.current?.flyTo([result.coords.lat, result.coords.lng], 14, {
        duration: 0.8,
      });
      if (onLocationDetected) {
        onLocationDetected({
          ...result.coords,
          address: result.address,
          outsideCity: result.outsideCity,
        });
      }
    }
  };

  const handleResetMap = () => {
    clearLocationError();
    mapRef.current?.flyTo(CITY_INFO.center, CITY_INFO.defaultZoom, {
      duration: 0.7,
    });
  };

  return (
    <section
      aria-label="Chhatrapati Sambhajinagar Interactive Transit Map"
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      {/* Map Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <MapPin className="h-4 w-4 text-teal-600" />
            Interactive City Map — {CITY_INFO.name}
          </h2>
          <p className="text-xs text-slate-500">
            Pan, zoom, locate yourself, and toggle verified stops or route lines.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {userLocation && (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700">
              <Navigation className="h-3 w-3" />
              GPS Active
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
            <Info className="h-3.5 w-3.5 text-slate-500" />
            Stops: {totalStopCount} · Routes: {verifiedRoutes.length}
            {demoRoutes.length > 0 ? ` (+${demoRoutes.length} DEMO)` : ''}
          </span>
        </div>
      </div>

      {/* Map Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={isDetecting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-700 disabled:opacity-60"
          >
            {isDetecting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LocateFixed className="h-3.5 w-3.5" />
            )}
            {isDetecting ? 'Locating...' : 'Locate Me'}
          </button>

          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            aria-label="Zoom in"
            title="Zoom in"
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 transition hover:bg-slate-100"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            aria-label="Zoom out"
            title="Zoom out"
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 transition hover:bg-slate-100"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleResetMap}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Map
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowStops((prev) => !prev)}
            aria-pressed={showStops}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              showStops
                ? 'border-teal-300 bg-teal-50 text-teal-800'
                : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            {showStops ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" />
            )}
            Bus Stops
          </button>

          <button
            type="button"
            onClick={() => setShowRoutes((prev) => !prev)}
            aria-pressed={showRoutes}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              showRoutes
                ? 'border-teal-300 bg-teal-50 text-teal-800'
                : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            <RouteIcon className="h-3.5 w-3.5" />
            Routes
          </button>

          {allDrawableRoutes.length > 0 && (
            <select
              aria-label="Select route to display"
              value={selectedRouteId}
              onChange={(e) => setSelectedRouteId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-teal-600 focus:outline-none"
            >
              <option value="all">All Routes</option>
              {verifiedRoutes.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.name || `Route ${route.route_number}`} (Verified)
                </option>
              ))}
              {demoRoutes.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.name || `Route ${route.route_number}`} (DEMO)
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* GPS Error Banner inside Map */}
      {gpsError && (
        <div
          role="alert"
          className="flex items-center gap-2 border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{gpsError}</span>
        </div>
      )}

      {/* Map Canvas */}
      <div className={`relative w-full ${heightClass}`}>
        <MapContainer
          center={CITY_INFO.center}
          zoom={CITY_INFO.defaultZoom}
          zoomControl={false}
          scrollWheelZoom={true}
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <MapController
            mapRef={mapRef}
            userLocation={userLocation}
            destinationLocation={destinationLocation}
          />

          {/* Selected destination marker */}
          {destinationLocation &&
            isValidCoordinate(
              destinationLocation.lat,
              destinationLocation.lng
            ) && (
              <Marker
                position={[destinationLocation.lat, destinationLocation.lng]}
                icon={destinationIcon}
              >
                <Popup>
                  <div className="text-xs">
                    <strong className="block text-rose-700">
                      Destination: {destinationLocation.name}
                    </strong>
                    {destinationLocation.address && (
                      <span className="block text-slate-600">
                        {destinationLocation.address}
                      </span>
                    )}
                    <span className="mt-0.5 block font-mono text-[10px] text-slate-500">
                      {destinationLocation.lat}, {destinationLocation.lng}
                    </span>
                  </div>
                </Popup>
              </Marker>
            )}

          {/* User's current GPS location */}
          {userLocation &&
            isValidCoordinate(userLocation.lat, userLocation.lng) && (
              <Marker
                position={[userLocation.lat, userLocation.lng]}
                icon={userLocationIcon}
              >
                <Popup>
                  <div className="text-xs">
                    <strong className="block text-sky-700">
                      Your current location
                    </strong>
                    <span>
                      {userLocation.lat}, {userLocation.lng}
                    </span>
                  </div>
                </Popup>
              </Marker>
            )}

          {/* Verified bus stop markers */}
          {showStops &&
            validStops.map((stop) => (
              <Marker
                key={stop.id || `${stop.lat},${stop.lng}`}
                position={[stop.lat, stop.lng]}
                icon={busStopIcon}
              >
                <Popup>
                  <div className="text-xs">
                    <strong className="block text-teal-800">{stop.name}</strong>
                    {stop.code && (
                      <span className="block text-slate-600">
                        Stop Code: {stop.code}
                      </span>
                    )}
                    {stop.area && (
                      <span className="block text-slate-500">{stop.area}</span>
                    )}
                  </div>
                </Popup>
              </Marker>
            ))}

          {/* Nearby OpenStreetMap stops (marked as mapped / unverified) */}
          {showStops &&
            validNearbyStops
              .filter((s) => !s.isVerifiedOperating)
              .map((stop) => (
                <Marker
                  key={stop.id || `${stop.lat},${stop.lng}`}
                  position={[stop.lat, stop.lng]}
                  icon={osmStopIcon}
                >
                  <Popup>
                    <div className="text-xs">
                      <strong className="block text-amber-800">{stop.name}</strong>
                      <span className="block text-slate-600">
                        Distance: {stop.distanceMeters} m
                      </span>
                      <span className="mt-0.5 block text-[11px] text-amber-700">
                        OpenStreetMap (Mapped · Unverified Operating Status)
                      </span>
                    </div>
                  </Popup>
                </Marker>
              ))}

          {/* Verified route polylines (solid teal) */}
          {displayedVerifiedRoutes.map((route) => (
            <Polyline
              key={`verified-${route.id}`}
              positions={route.coordinates}
              pathOptions={{
                color: route.color || '#0d9488',
                weight: 4,
                opacity: 0.9,
              }}
            >
              <Popup>
                <div className="text-xs">
                  <strong className="block text-teal-800">
                    {route.name || `Route ${route.route_number}`}
                  </strong>
                  <span className="text-emerald-700">Verified Route</span>
                </div>
              </Popup>
            </Polyline>
          ))}

          {/* DEMO route preview polylines (dashed amber — clearly unverified) */}
          {displayedDemoRoutes.map((route) => (
            <Polyline
              key={`demo-${route.id}`}
              positions={route.coordinates}
              pathOptions={{
                color: '#d97706',
                weight: 4,
                opacity: 0.85,
                dashArray: '8 6',
              }}
            >
              <Popup>
                <div className="text-xs">
                  <strong className="block text-amber-800">
                    {route.name || `Route ${route.route_number}`} — DEMO
                  </strong>
                  <span className="block text-slate-600">
                    {route.source} &rarr; {route.destination}
                  </span>
                  <span className="mt-0.5 block font-medium text-amber-700">
                    DEMO · Fictional preview only (not verified)
                  </span>
                </div>
              </Popup>
            </Polyline>
          ))}
        </MapContainer>
      </div>

      {/* Empty / Unavailable Data Status Footer */}
      <div className="space-y-1 border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
        {validStops.length === 0 && validNearbyStops.length === 0 && (
          <p>
            <strong className="text-slate-700">Bus Stops:</strong> Verified local
            stop data has not been connected yet. Use &ldquo;Locate Me&rdquo; to
            query OpenStreetMap nearby stops.
          </p>
        )}
        {validStops.length === 0 && validNearbyStops.length > 0 && (
          <p>
            <strong className="text-amber-800">OpenStreetMap Stops:</strong>{' '}
            Showing {validNearbyStops.length} mapped stop(s) from OpenStreetMap
            (not independently verified as currently operating).
          </p>
        )}
        {verifiedRoutes.length === 0 && demoRoutes.length === 0 && (
          <p>
            <strong className="text-slate-700">Route Lines:</strong> Verified
            route sequence data is currently unavailable.
          </p>
        )}
        {verifiedRoutes.length === 0 && demoRoutes.length > 0 && (
          <p>
            <strong className="text-amber-800">DEMO Route Preview:</strong>{' '}
            Showing {demoRoutes.length} dashed amber demo route(s) for testing
            only — <strong>not</strong> verified public bus services.
          </p>
        )}
      </div>
    </section>
  );
}
