import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { clearSession } from '@/services/api';

const authUser = {
  id: '507f1f77bcf86cd799439011', name: 'Flood Citizen', email: 'citizen@example.org',
  role: 'REGISTERED_CITIZEN', status: 'ACTIVE', createdAt: '2026-01-01T00:00:00.000Z', permissions: ['public:read', 'ai:use'],
};

function Consumer() {
  const auth = useAuth();
  return (
    <div>
      <output>{auth.user?.appRole ?? 'signed out'}</output>
      <button onClick={() => void auth.login('citizen@example.org', 'Strong-password-123')}>login</button>
      <button onClick={() => auth.logout()}>logout</button>
    </div>
  );
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('Express authentication frontend bridge', () => {
  afterEach(() => { clearSession(); localStorage.removeItem('floodsafe_user'); document.cookie = 'fs_csrf=; Max-Age=0; path=/'; vi.restoreAllMocks(); });

  it('keeps the refresh token cookie-backed and maps Express roles for the existing pages', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ accessToken: 'express-access', tokenType: 'Bearer', expiresIn: 900, user: authUser }))
      .mockResolvedValueOnce(jsonResponse({ user: authUser }));
    render(<AuthProvider><Consumer /></AuthProvider>);

    await act(async () => { screen.getByRole('button', { name: 'login' }).click(); });

    expect(await screen.findByText('REGISTERED_CITIZEN')).toBeInTheDocument();
    expect(localStorage.getItem('floodsafe_token')).toBe('express-access');
    expect(localStorage.getItem('floodsafe_refresh_token')).toBeNull();
    const loginRequest = fetchMock.mock.calls[0][1] as RequestInit;
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/v2/auth/login');
    expect(loginRequest.credentials).toBe('include');
    expect(JSON.parse(String(loginRequest.body))).toEqual({ email: 'citizen@example.org', password: 'Strong-password-123' });
  });

  it('clears local session state and revokes server-side on logout', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/auth/login')) {
        return jsonResponse({ accessToken: 'express-access', tokenType: 'Bearer', expiresIn: 900, user: authUser });
      }
      if (url.includes('/auth/logout')) return jsonResponse({ message: 'Signed out.' });
      return jsonResponse({ user: authUser });
    });
    render(<AuthProvider><Consumer /></AuthProvider>);

    await act(async () => { screen.getByRole('button', { name: 'login' }).click(); });
    expect(await screen.findByText('REGISTERED_CITIZEN')).toBeInTheDocument();

    await act(async () => { screen.getByRole('button', { name: 'logout' }).click(); });

    expect(await screen.findByText('signed out')).toBeInTheDocument();
    expect(localStorage.getItem('floodsafe_token')).toBeNull();
    expect(localStorage.getItem('floodsafe_user')).toBeNull();
    const logoutCall = fetchMock.mock.calls.find(([input]) => String(input).includes('/auth/logout'));
    expect(logoutCall).toBeTruthy();
    expect(new Headers((logoutCall?.[1] as RequestInit).headers).get('Authorization')).toBe('Bearer express-access');
  });

  it('signs out other tabs when the stored session is cleared', async () => {
    localStorage.setItem('floodsafe_token', 'tab-token');
    localStorage.setItem('floodsafe_user', JSON.stringify({ id: 'x', role: 'ADMIN', appRole: 'ADMINISTRATOR' }));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ user: authUser }));

    render(<AuthProvider><Consumer /></AuthProvider>);
    expect(await screen.findByText('REGISTERED_CITIZEN')).toBeInTheDocument();

    await act(async () => {
      localStorage.removeItem('floodsafe_token');
      localStorage.removeItem('floodsafe_user');
      window.dispatchEvent(new StorageEvent('storage', { key: 'floodsafe_token', newValue: null }));
    });

    expect(await screen.findByText('signed out')).toBeInTheDocument();
  });
});
