const BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';
const EXPRESS_BASE_URL = (import.meta.env.VITE_EXPRESS_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || `${BASE_URL}/v2`;
const V2_BASE_URL = EXPRESS_BASE_URL;

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

function formatDetail(detail: unknown): string {
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (typeof item === 'object' && item && 'msg' in item) {
          const message = String((item as { msg: unknown }).msg);
          const loc = (item as { loc?: unknown }).loc;
          const field = Array.isArray(loc)
            ? loc.filter((part) => part !== 'body' && part !== 'query' && part !== 'path').join('.')
            : '';
          return field ? `${field}: ${message}` : message;
        }
        return JSON.stringify(item);
      })
      .join('; ');
  }
  if (detail && typeof detail === 'object' && 'detail' in detail) return formatDetail((detail as { detail: unknown }).detail);
  if (detail && typeof detail === 'object' && 'error' in detail) return formatDetail((detail as { error: unknown }).error);
  if (detail && typeof detail === 'object' && 'message' in detail) return String((detail as { message: unknown }).message);
  return 'Request failed';
}

const STATUS_MESSAGES: Record<number, string> = {
  400: 'The request was rejected. Check the submitted values and try again.',
  401: 'Your session is missing or has expired. Sign in again to continue.',
  403: 'Your role does not permit this action. Contact an administrator if you need access.',
  404: 'The requested record was not found. It may have been deleted or the link may be outdated.',
  409: 'That change conflicts with existing data. Refresh and try again.',
  422: 'Some input values are invalid. Review the fields and resubmit.',
  429: 'Too many requests. Wait a moment before retrying.',
  500: 'The server could not complete the request. No data was changed.',
  502: 'The API gateway returned an invalid response. Retry shortly.',
  503: 'The API is temporarily unavailable, often because the database is unreachable. Retry shortly.',
};

const TOKEN_KEY = 'floodsafe_token';
const LEGACY_REFRESH_KEY = 'floodsafe_refresh_token';
const AUTH_PATHS = ['/auth/login', '/auth/register', '/auth/token', '/auth/refresh', '/auth/logout'];

let refreshInFlight: Promise<boolean> | null = null;
let authLostHandler: (() => void) | null = null;

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getCsrfToken(): string | null {
  if (typeof document === 'undefined') return null;
  const entry = document.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith('fs_csrf='));
  if (!entry) return null;
  try { return decodeURIComponent(entry.slice('fs_csrf='.length)); } catch { return entry.slice('fs_csrf='.length); }
}

export function storeSession(accessToken: string, _refreshToken?: string | null): void {
  localStorage.setItem(TOKEN_KEY, accessToken);
  // Remove refresh tokens written by the older FastAPI client; Express keeps
  // its rotating refresh token in an httpOnly cookie.
  localStorage.removeItem(LEGACY_REFRESH_KEY);
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(LEGACY_REFRESH_KEY);
}

/** Called once when a refresh attempt fails, so the UI can clear the user. */
export function setAuthLostHandler(handler: (() => void) | null): void {
  authLostHandler = handler;
}

function notifyAuthLost(): void {
  authLostHandler?.();
}

/**
 * Rotate the refresh token exactly once, coordinating across tabs.
 *
 * Refresh tokens are single-use and reuse revokes the whole family. Two tabs
 * refreshing at the same time with the same httpOnly cookie would therefore
 * sign the user out. The Web Locks API serialises rotation across tabs; after
 * acquiring the lock, a tab first checks whether another tab already stored a
 * new access token, in which case it reuses that session instead of rotating
 * again. Browsers without Web Locks fall back to same-tab single-flight.
 */
async function refreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const observedToken = getToken();

    const rotate = async (): Promise<boolean> => {
      // Another tab may have completed a rotation while this one waited.
      const currentToken = getToken();
      if (currentToken && currentToken !== observedToken) return true;

      try {
        const csrfToken = getCsrfToken();
        const response = await fetch(`${V2_BASE_URL}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}) },
          credentials: 'include',
        });
        if (!response.ok) {
          clearSession();
          notifyAuthLost();
          return false;
        }
        const payload = (await response.json()) as { accessToken?: string };
        if (!payload.accessToken) {
          clearSession();
          notifyAuthLost();
          return false;
        }
        storeSession(payload.accessToken);
        return true;
      } catch {
        // Network failure is not proof that the refresh token is invalid.
        return false;
      }
    };

    const lockManager =
      typeof navigator === 'undefined'
        ? undefined
        : (navigator as Navigator & {
            locks?: { request<T>(name: string, callback: () => Promise<T>): Promise<T> };
          }).locks;

    if (lockManager) {
      return lockManager.request('floodsafe-token-refresh', rotate);
    }
    return rotate();
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

export async function request<T>(path: string, options: RequestInit = {}, allowRefresh = true): Promise<T> {
  return requestFrom<T>(BASE_URL, path, options, allowRefresh, false);
}

async function requestFrom<T>(baseUrl: string, path: string, options: RequestInit, allowRefresh: boolean, useCookies: boolean): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const csrfToken = useCookies && !['GET', 'HEAD', 'OPTIONS'].includes((options.method ?? 'GET').toUpperCase()) ? getCsrfToken() : null;
  if (csrfToken) headers.set('X-CSRF-Token', csrfToken);

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, { ...options, headers, ...(useCookies ? { credentials: 'include' as const } : {}) });
  } catch {
    throw new ApiError(
      0,
      `Cannot reach the FloodSafe API at ${baseUrl}. Confirm the backend is running and that CORS allows this origin.`,
    );
  }

  if (response.status === 401 && allowRefresh && !AUTH_PATHS.some((authPath) => path.startsWith(authPath))) {
    if (await refreshSession()) {
      const retryHeaders = new Headers(options.headers);
      if (!(options.body instanceof FormData)) retryHeaders.set('Content-Type', 'application/json');
      const freshToken = getToken();
      if (freshToken) retryHeaders.set('Authorization', `Bearer ${freshToken}`);
      return requestFrom<T>(baseUrl, path, { ...options, headers: retryHeaders }, false, useCookies);
    }
  }

  if (response.status === 204) return undefined as T;

  const contentType = response.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json') ? await response.json() : await response.text();

  if (!response.ok) {
    const detail = payload && typeof payload === 'object' && 'detail' in payload ? (payload as { detail: unknown }).detail : payload;
    const formatted = formatDetail(detail);
    const message =
      formatted && formatted !== 'Request failed'
        ? formatted
        : STATUS_MESSAGES[response.status] ?? `Request failed with HTTP status ${response.status}.`;
    throw new ApiError(response.status, message, detail);
  }
  return payload as T;
}

export async function requestV2<T>(path: string, options: RequestInit = {}, allowRefresh = true): Promise<T> {
  return requestFrom<T>(V2_BASE_URL, path, options, allowRefresh, true);
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

export const apiV2 = {
  get: <T>(path: string) => requestV2<T>(path),
  post: <T>(path: string, body?: unknown) => requestV2<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) => requestV2<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
};

export function apiBaseUrl(): string {
  return BASE_URL;
}

export async function downloadReadingsCsv(stationId?: number, hours = 24): Promise<Blob> {
  const params = new URLSearchParams({ hours: String(hours) });
  if (stationId) params.set('station_id', String(stationId));
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}/sensor-readings/export?${params.toString()}`, { headers });
  } catch {
    throw new ApiError(0, 'CSV export failed: the API is unreachable.');
  }
  if (!response.ok) {
    throw new ApiError(
      response.status,
      response.status === 404
        ? 'CSV export is unavailable: no readings match the selected window.'
        : `CSV export failed (HTTP ${response.status}).`,
    );
  }
  return response.blob();
}
