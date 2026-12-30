import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Info,
  LocateFixed,
  Loader2,
  MapPin,
  Navigation,
  Search,
  X,
} from 'lucide-react';
import { useGeolocation } from '../hooks/useGeolocation';
import { searchDestinations } from '../services/destinationSearchService';

export default function SearchBox({
  initialOrigin = '',
  initialDestination = '',
  initialDestinationData = null,
  verifiedStops = [],
  knownStops = [],
  onSearch,
  onLocationDetected,
  onDestinationSelect,
  isSearching = false,
}) {
  const [origin, setOrigin] = useState(initialOrigin);
  const [originCoords, setOriginCoords] = useState(null);
  const [destination, setDestination] = useState(initialDestination);
  const [selectedDestination, setSelectedDestination] = useState(
    initialDestinationData
  );
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchingDest, setSearchingDest] = useState(false);
  const [destSearchError, setDestSearchError] = useState('');
  const [hasSearchedDest, setHasSearchedDest] = useState(false);
  const [errors, setErrors] = useState({ origin: '', destination: '', form: '' });

  const dropdownRef = useRef(null);
  const skipNextFetchRef = useRef(false);

  const {
    status: geoStatus,
    isDetecting,
    coords,
    address,
    geocodeFailed,
    outsideCity,
    distanceFromCityKm,
    error: locationError,
    detectLocation,
    clearLocationError,
  } = useGeolocation();

  useEffect(() => {
    setOrigin(initialOrigin);
  }, [initialOrigin]);

  useEffect(() => {
    if (initialDestination) {
      skipNextFetchRef.current = true;
      setDestination(initialDestination);
    }
  }, [initialDestination]);

  useEffect(() => {
    if (initialDestinationData) {
      setSelectedDestination(initialDestinationData);
    }
  }, [initialDestinationData]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced destination autocomplete (450ms) to respect Nominatim usage policy
  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    const trimmed = destination.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      setSearchingDest(false);
      setDestSearchError('');
      setHasSearchedDest(false);
      return;
    }

    let cancelled = false;
    setSearchingDest(true);
    setDestSearchError('');

    const timer = setTimeout(async () => {
      try {
        const results = await searchDestinations({
          query: trimmed,
          knownStops: [...verifiedStops, ...knownStops],
        });
        if (!cancelled) {
          setSuggestions(results);
          setHasSearchedDest(true);
          setShowSuggestions(true);
        }
      } catch (err) {
        if (!cancelled) {
          setSuggestions([]);
          setHasSearchedDest(true);
          setDestSearchError(
            err.message || 'Unable to search destinations right now.'
          );
          setShowSuggestions(true);
        }
      } finally {
        if (!cancelled) {
          setSearchingDest(false);
        }
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [destination, verifiedStops, knownStops]);

  const validateFields = (fromVal, toVal) => {
    const nextErrors = { origin: '', destination: '', form: '' };
    const from = fromVal.trim();
    const to = toVal.trim();

    if (!from) {
      nextErrors.origin = 'Starting location is required.';
    } else if (from.length < 2) {
      nextErrors.origin = 'Enter at least 2 characters.';
    }

    if (!to) {
      nextErrors.destination = 'Destination is required.';
    } else if (!selectedDestination) {
      nextErrors.destination =
        'Please select a destination from the search suggestions.';
    }

    if (from && to && from.toLowerCase() === to.toLowerCase()) {
      nextErrors.form = 'Starting location and destination cannot be the same.';
    }

    return nextErrors;
  };

  const handleSelectSuggestion = (item) => {
    skipNextFetchRef.current = true;
    setDestination(item.name);
    setSelectedDestination(item);
    setShowSuggestions(false);
    setDestSearchError('');
    setErrors((prev) => ({ ...prev, destination: '', form: '' }));
    if (onDestinationSelect) {
      onDestinationSelect(item);
    }
  };

  const handleClearDestination = () => {
    setDestination('');
    setSelectedDestination(null);
    setSuggestions([]);
    setShowSuggestions(false);
    setHasSearchedDest(false);
    setDestSearchError('');
    if (onDestinationSelect) {
      onDestinationSelect(null);
    }
  };

  const handleSwap = () => {
    const prevOrigin = origin;
    const prevDest = destination;
    skipNextFetchRef.current = true;
    setOrigin(prevDest);
    setDestination(prevOrigin);
    setSelectedDestination(null);
    setOriginCoords(null);
    if (onDestinationSelect) {
      onDestinationSelect(null);
    }
    setErrors({ origin: '', destination: '', form: '' });
  };

  const handleDetectLocation = async () => {
    clearLocationError();
    const result = await detectLocation();
    if (!result) return;

    const populatedOrigin = result.address
      ? result.address
      : `${result.coords.lat}, ${result.coords.lng}`;

    setOrigin(populatedOrigin);
    setOriginCoords(result.coords);
    setErrors((prev) => ({ ...prev, origin: '', form: '' }));

    if (onLocationDetected) {
      onLocationDetected({
        ...result.coords,
        address: result.address,
        outsideCity: result.outsideCity,
      });
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const nextErrors = validateFields(origin, destination);
    setErrors(nextErrors);

    if (nextErrors.origin || nextErrors.destination || nextErrors.form) {
      return;
    }

    if (onSearch) {
      onSearch({
        origin: origin.trim(),
        originCoords,
        destination: selectedDestination.name,
        destinationData: selectedDestination,
      });
    }
  };

  const detectButtonLabel =
    geoStatus === 'locating'
      ? 'Detecting GPS...'
      : geoStatus === 'geocoding'
      ? 'Fetching Address...'
      : 'Detect My Location';

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-start">
        {/* Starting Location */}
        <div className="flex-1">
          <label
            htmlFor="origin-input"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Starting Location
          </label>
          <div className="relative">
            <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-teal-600" />
            <input
              id="origin-input"
              type="text"
              placeholder="e.g. Kranti Chowk, CIDCO, Railway Station"
              value={origin}
              aria-invalid={Boolean(errors.origin)}
              onChange={(e) => {
                setOrigin(e.target.value);
                setOriginCoords(null);
                if (errors.origin || errors.form) {
                  setErrors((prev) => ({ ...prev, origin: '', form: '' }));
                }
              }}
              className={`min-h-[42px] w-full rounded-xl border bg-slate-50 py-2.5 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 ${
                errors.origin
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20'
                  : 'border-slate-300 focus:border-teal-600 focus:ring-teal-500/20'
              }`}
            />
            {origin && (
              <button
                type="button"
                onClick={() => {
                  setOrigin('');
                  setOriginCoords(null);
                }}
                aria-label="Clear starting location"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {errors.origin && (
            <p role="alert" className="mt-1 text-xs font-medium text-red-600">
              {errors.origin}
            </p>
          )}
        </div>

        {/* Swap button */}
        <div className="flex items-center justify-center md:pt-7">
          <button
            type="button"
            onClick={handleSwap}
            title="Swap starting location and destination"
            aria-label="Swap starting location and destination"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>
        </div>

        {/* Destination with Debounced Autocomplete */}
        <div className="relative flex-1" ref={dropdownRef}>
          <label
            htmlFor="destination-input"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Destination
          </label>
          <div className="relative">
            <Navigation className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sky-600" />
            <input
              id="destination-input"
              type="text"
              autoComplete="off"
              placeholder="Type 3+ chars (e.g. Prozone, Kranti Chowk, CIDCO)"
              value={destination}
              aria-invalid={Boolean(errors.destination)}
              aria-expanded={showSuggestions}
              onFocus={() => {
                if (suggestions.length > 0 || destSearchError || hasSearchedDest) {
                  setShowSuggestions(true);
                }
              }}
              onChange={(e) => {
                setDestination(e.target.value);
                if (selectedDestination) {
                  setSelectedDestination(null);
                  if (onDestinationSelect) onDestinationSelect(null);
                }
                if (errors.destination || errors.form) {
                  setErrors((prev) => ({ ...prev, destination: '', form: '' }));
                }
              }}
              className={`min-h-[42px] w-full rounded-xl border bg-slate-50 py-2.5 pl-9 pr-14 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 ${
                errors.destination
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20'
                  : 'border-slate-300 focus:border-teal-600 focus:ring-teal-500/20'
              }`}
            />
            {searchingDest && (
              <Loader2 className="absolute right-8 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-teal-600" />
            )}
            {destination && (
              <button
                type="button"
                onClick={handleClearDestination}
                aria-label="Clear destination"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {selectedDestination && (
            <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Selected ({selectedDestination.lat}, {selectedDestination.lng})
            </p>
          )}

          {errors.destination && (
            <p role="alert" className="mt-1 text-xs font-medium text-red-600">
              {errors.destination}
            </p>
          )}

          {/* Autocomplete Dropdown */}
          {showSuggestions && (
            <div
              role="listbox"
              aria-label="Destination suggestions"
              className="absolute left-0 right-0 z-30 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg"
            >
              {searchingDest ? (
                <div className="flex items-center gap-2 px-3.5 py-3 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-600" />
                  Searching Chhatrapati Sambhajinagar...
                </div>
              ) : destSearchError ? (
                <div className="px-3.5 py-3 text-xs text-red-600">
                  {destSearchError}
                </div>
              ) : suggestions.length === 0 ? (
                <div className="px-3.5 py-3 text-xs text-slate-500">
                  No destination found in Chhatrapati Sambhajinagar for &ldquo;
                  {destination.trim()}&rdquo;.
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {suggestions.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectSuggestion(item)}
                        className="flex w-full items-start justify-between gap-2 px-3.5 py-2.5 text-left transition hover:bg-teal-50"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {item.name}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {item.address}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium capitalize text-slate-600">
                          {item.category}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {/* GPS / Validation Error Messages */}
      {(errors.form || locationError) && (
        <p role="alert" className="mt-2.5 text-xs font-medium text-red-600">
          {errors.form || locationError}
        </p>
      )}

      {/* Outside Supported City Warning */}
      {outsideCity && coords && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <span className="font-semibold">Outside Supported City: </span>
            Your detected location is approximately {distanceFromCityKm} km from
            Chhatrapati Sambhajinagar. SmartTransit AI currently supports{' '}
            <strong>Chhatrapati Sambhajinagar, Maharashtra</strong> only. You can
            still edit the starting location manually.
          </div>
        </div>
      )}

      {/* Reverse Geocoding Fallback Notice */}
      {geocodeFailed && coords && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          <span>
            GPS coordinates were detected, but a readable street address could
            not be fetched. Coordinates were entered instead — you can edit the
            starting location manually.
          </span>
        </div>
      )}

      {/* Detected Coordinates Debug Box */}
      {coords && (
        <div
          data-testid="gps-debug-box"
          className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-700">
              GPS Debug Info (Session Only — Not Stored)
            </span>
            <span className="font-mono text-[11px] text-slate-700">
              Lat: {coords.lat} · Lng: {coords.lng}
              {coords.accuracy ? ` · Accuracy: ±${coords.accuracy} m` : ''}
            </span>
          </div>
          {address && (
            <p className="mt-1 truncate text-[11px] text-slate-500" title={address}>
              Address: {address}
            </p>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={handleDetectLocation}
          disabled={isDetecting}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:border-teal-300 hover:bg-teal-50/50 disabled:opacity-60"
        >
          {isDetecting ? (
            <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
          ) : (
            <LocateFixed className="h-4 w-4 text-teal-600" />
          )}
          {detectButtonLabel}
        </button>

        <button
          type="submit"
          disabled={isSearching}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-teal-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 disabled:opacity-60"
        >
          {isSearching ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Search className="h-4 w-4" />
          )}
          {isSearching ? 'Searching...' : 'Search Journey'}
        </button>
      </div>
    </form>
  );
}
