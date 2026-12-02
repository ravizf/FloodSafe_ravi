import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ApiError, apiV2, clearSession, setAuthLostHandler, storeSession } from '@/services/api';
import type { AuthSessionResponse, ExpressUser, User } from '@/types';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loginOpen: boolean;
  openLogin: () => void;
  closeLogin: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  hasRole: (...roles: User['role'][]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const TOKEN_KEY = 'floodsafe_token';
const USER_KEY = 'floodsafe_user';

function frontendUser(user: ExpressUser): User {
  const legacyRole: User['role'] = user.role === 'ADMINISTRATOR' ? 'ADMIN'
    : user.role === 'EMERGENCY_AUTHORITY' ? 'RESPONDER' : 'VIEWER';
  return {
    id: user.id,
    username: user.email,
    email: user.email,
    full_name: user.name,
    role: legacyRole,
    appRole: user.role,
    is_active: user.status === 'ACTIVE',
    created_at: user.createdAt ?? '',
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<User | null>(() => {
    const stored = localStorage.getItem(USER_KEY);
    try {
      return stored ? (JSON.parse(stored) as User) : null;
    } catch {
      return null;
    }
  });
  const [loginOpen, setLoginOpen] = useState(false);

  const logout = useCallback(() => {
    // Best-effort cookie-backed server revocation; local state is cleared regardless.
    void apiV2.post('/auth/logout').catch(() => undefined);
    clearSession();
    localStorage.removeItem(USER_KEY);
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setAuthLostHandler(() => {
      localStorage.removeItem(USER_KEY);
      setToken(null);
      setUser(null);
    });
    return () => setAuthLostHandler(null);
  }, []);

  // Keep tabs in sync: a logout or refresh in one tab updates the others
  // instead of leaving a stale identity on screen.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== TOKEN_KEY && event.key !== USER_KEY) return;

      if (!localStorage.getItem(TOKEN_KEY)) {
        setToken(null);
        setUser(null);
        return;
      }

      setToken(localStorage.getItem(TOKEN_KEY));
      const rawUser = localStorage.getItem(USER_KEY);
      if (!rawUser) return;
      try {
        setUser(JSON.parse(rawUser) as User);
      } catch {
        // Ignore a malformed value; the next /auth/me response repairs it.
      }
    };

    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!token) return;
    apiV2
      .get<{ user: ExpressUser }>('/auth/me')
      .then((fresh) => {
        const mapped = frontendUser(fresh.user);
        setUser(mapped);
        localStorage.setItem(USER_KEY, JSON.stringify(mapped));
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) logout();
      });
  }, [token, logout]);

  const acceptSession = useCallback((result: AuthSessionResponse) => {
    const mapped = frontendUser(result.user);
    storeSession(result.accessToken);
    localStorage.setItem(USER_KEY, JSON.stringify(mapped));
    setToken(result.accessToken);
    setUser(mapped);
    setLoginOpen(false);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const result = await apiV2.post<AuthSessionResponse>('/auth/login', { email, password });
    acceptSession(result);
  }, [acceptSession]);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const result = await apiV2.post<AuthSessionResponse>('/auth/register', { name, email, password });
    acceptSession(result);
  }, [acceptSession]);

  const hasRole = useCallback(
    (...roles: User['role'][]) => Boolean(user && roles.includes(user.role)),
    [user],
  );

  const value = useMemo(
    () => ({
      user,
      token,
      loginOpen,
      openLogin: () => setLoginOpen(true),
      closeLogin: () => setLoginOpen(false),
      login,
      register,
      logout,
      hasRole,
    }),
    [user, token, loginOpen, login, register, logout, hasRole],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
