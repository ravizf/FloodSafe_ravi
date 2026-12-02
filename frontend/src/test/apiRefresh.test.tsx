import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSession, getCsrfToken, request, setAuthLostHandler, storeSession } from '@/services/api';

describe('Express cookie-backed refresh rotation', () => {
  afterEach(() => {
    clearSession();
    document.cookie = 'fs_csrf=; Max-Age=0; path=/';
    setAuthLostHandler(null);
    vi.restoreAllMocks();
  });

  it('rotates once after a 401 and retries the FastAPI resource request with the new access token', async () => {
    storeSession('expired-access');
    document.cookie = 'fs_csrf=test-csrf; path=/';
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'expired' }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: 'fresh-access' }), { status: 200, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } }));

    const result = await request<{ ok: boolean }>('/dashboard/summary');

    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(localStorage.getItem('floodsafe_refresh_token')).toBeNull();
    expect(localStorage.getItem('floodsafe_token')).toBe('fresh-access');
    const refreshCall = fetchMock.mock.calls[1];
    expect(String(refreshCall[0])).toContain('/api/v2/auth/refresh');
    expect((refreshCall[1] as RequestInit).credentials).toBe('include');
    expect(new Headers((refreshCall[1] as RequestInit).headers).get('X-CSRF-Token')).toBe('test-csrf');
    expect((refreshCall[1] as RequestInit).body).toBeUndefined();
    const retryHeaders = new Headers((fetchMock.mock.calls[2][1] as RequestInit).headers);
    expect(retryHeaders.get('Authorization')).toBe('Bearer fresh-access');
  });

  it('clears the access session and notifies auth when refresh is rejected', async () => {
    const lost = vi.fn();
    setAuthLostHandler(lost);
    storeSession('expired-access');
    document.cookie = 'fs_csrf=test-csrf; path=/';
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'expired' }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'REFRESH_REUSED', message: 'rejected' } }), { status: 401 }));

    await expect(request('/stations')).rejects.toMatchObject({ status: 401 });
    expect(lost).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('floodsafe_token')).toBeNull();
  });

  it('shares a single refresh across concurrent 401 responses', async () => {
    storeSession('expired-access');
    document.cookie = 'fs_csrf=test-csrf; path=/';
    const calls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('/auth/refresh')) {
        return new Response(JSON.stringify({ accessToken: 'fresh-access' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      const authorization = new Headers(init?.headers).get('Authorization');
      if (authorization === 'Bearer fresh-access') {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ detail: 'expired' }), { status: 401 });
    });

    const [first, second] = await Promise.all([
      request<{ ok: boolean }>('/stations'),
      request<{ ok: boolean }>('/stations'),
    ]);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(calls.filter((url) => url.includes('/auth/refresh'))).toHaveLength(1);
    expect(calls).toHaveLength(5);
  });

  it('reads the non-httpOnly double-submit csrf cookie', () => {
    document.cookie = 'fs_csrf=csrf-value; path=/';
    expect(getCsrfToken()).toBe('csrf-value');
  });
});
