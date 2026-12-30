import { VERIFIED_STOPS } from '../data/transitData.js';

export const API_BASE_URL = (
  import.meta.env?.VITE_API_URL || 'http://localhost:8000'
).replace(/\/$/, '');

export async function getVerifiedStops() {
  const response = await fetch(`${API_BASE_URL}/api/stops`);
  if (!response.ok) throw new Error('Failed to load bus stops.');
  return response.json();
}

/**
 * Fetches matching bus routes from the FastAPI backend GET /api/routes endpoint.
 * Query params: origin, destination
 * Response:     { "routes": [...], "count": <number> }
 */
export async function searchJourneys(
  { origin, destination },
  { apiBaseUrl = API_BASE_URL, fetchImpl = fetch, timeoutMs = 15000 } = {}
) {
  const from = (origin || '').trim();
  const to = (destination || '').trim();
  if (!from || !to) {
    throw new Error('Please enter both a starting location and a destination.');
  }

  const baseUrl = (apiBaseUrl || '').replace(/\/$/, '');
  const params = new URLSearchParams({ origin: from, destination: to });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetchImpl(`${baseUrl}/api/routes?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Route search timed out. Please try again.');
    }
    throw new Error(
      'Unable to reach the SmartTransit AI backend to check routes. Please try again.'
    );
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    if (!response.ok) {
      throw new Error(`Route service returned an error (HTTP ${response.status}).`);
    }
    throw new Error('Received an invalid response from the route service.');
  }

  if (!response.ok) {
    const detail =
      data && typeof data.detail === 'string' && data.detail.trim()
        ? data.detail.trim()
        : `Route service returned an error (HTTP ${response.status}).`;
    throw new Error(detail);
  }

  const rows = Array.isArray(data?.routes) ? data.routes : [];
  const availableDemoRoutes = Array.isArray(data?.available_demo_routes)
    ? data.available_demo_routes
    : [];
  return {
    routes: rows,
    count: typeof data?.count === 'number' ? data.count : rows.length,
    demoMode: Boolean(data?.demo_mode),
    availableDemoRoutes,
  };
}

/**
 * Fetches all currently available routes (no origin/destination filter).
 */
export async function fetchAllRoutes({
  apiBaseUrl = API_BASE_URL,
  fetchImpl = fetch,
  timeoutMs = 15000,
} = {}) {
  const baseUrl = (apiBaseUrl || '').replace(/\/$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetchImpl(`${baseUrl}/api/routes`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(`Route service returned an error (HTTP ${response.status}).`);
  }

  const data = await response.json();
  const rows = Array.isArray(data?.routes) ? data.routes : [];
  return {
    routes: rows,
    count: typeof data?.count === 'number' ? data.count : rows.length,
    demoMode: Boolean(data?.demo_mode),
  };
}

/**
 * Sends a passenger message to the FastAPI backend POST /api/chat endpoint.
 * Request:  { "message": "<text>" }
 * Response: { "reply": "<text>" }
 */
export async function sendAssistantMessage(
  message,
  { apiBaseUrl = API_BASE_URL, fetchImpl = fetch, timeoutMs = 30000 } = {}
) {
  const trimmed = (message || '').trim();
  if (!trimmed) {
    throw new Error('Please enter a message before sending.');
  }

  const baseUrl = (apiBaseUrl || '').replace(/\/$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetchImpl(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ message: trimmed }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('The request timed out. Please try again.');
    }
    throw new Error(
      'Unable to reach the SmartTransit AI backend. Please make sure the server is running and try again.'
    );
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    if (!response.ok) {
      throw new Error(`Assistant service returned an error (HTTP ${response.status}).`);
    }
    throw new Error('Received an invalid response from the backend.');
  }

  if (!response.ok) {
    const detail =
      data && typeof data.detail === 'string' && data.detail.trim()
        ? data.detail.trim()
        : `Assistant service returned an error (HTTP ${response.status}).`;
    throw new Error(detail);
  }

  const replyText =
    data && typeof data.reply === 'string' ? data.reply.trim() : '';
  if (!replyText) {
    throw new Error('The assistant returned an empty response. Please try again.');
  }

  return {
    id: `assistant-${Date.now()}`,
    role: 'assistant',
    isPlaceholder: false,
    provider: 'SmartTransit AI',
    text: replyText,
  };
}
