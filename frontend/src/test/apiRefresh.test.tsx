import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSession, getRefreshToken, request, setAuthLostHandler, storeSession } from '@/services/api';

describe('API refresh-token rotation', () => {
  afterEach(() => {
    clearSession();
    setAuthLostHandler(null);
    vi.restoreAllMocks();
  });

  it('rotates the session once after a 401 and retries the original request', async () => {
    storeSession('expired-access', 'valid-refresh');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'expired' }), { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'fresh-access', refresh_token: 'fresh-refresh' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );

    const result = await request<{ ok: boolean }>('/dashboard/summary');

    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(getRefreshToken()).toBe('fresh-refresh');
    expect(localStorage.getItem('floodsafe_token')).toBe('fresh-access');

    const refreshCall = fetchMock.mock.calls[1];
    expect(String(refreshCall[0])).toContain('/auth/refresh');
    const retryHeaders = new Headers((fetchMock.mock.calls[2][1] as RequestInit).headers);
    expect(retryHeaders.get('Authorization')).toBe('Bearer fresh-access');
  });

  it('clears the session when the refresh token is rejected', async () => {
    const lost = vi.fn();
    setAuthLostHandler(lost);
    storeSession('expired-access', 'stale-refresh');
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'expired' }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'reuse detected' }), { status: 401 }));

    await expect(request('/stations')).rejects.toMatchObject({ status: 401 });
    expect(lost).toHaveBeenCalledTimes(1);
    expect(getRefreshToken()).toBeNull();
    expect(localStorage.getItem('floodsafe_token')).toBeNull();
  });
});
