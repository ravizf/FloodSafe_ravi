const BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';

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

function getToken(): string | null {
  return localStorage.getItem('floodsafe_token');
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  } catch {
    throw new ApiError(
      0,
      `Cannot reach the FloodSafe API at ${BASE_URL}. Confirm the backend is running on port 8000 and that CORS allows this origin.`,
    );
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

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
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
