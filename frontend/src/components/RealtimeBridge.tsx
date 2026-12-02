import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { apiV2, getToken } from '@/services/api';
import { useAuth } from '@/hooks/useAuth';

type LiveEvent = { action?: string; alert?: unknown; incident?: unknown; team?: unknown; id?: string };

function publish(name: string, payload: LiveEvent): void {
  window.dispatchEvent(new CustomEvent('floodsafe:realtime', { detail: { name, payload } }));
}

export function RealtimeBridge() {
  const { token } = useAuth();

  useEffect(() => {
    if (!token) return;
    const configuredSocketUrl = import.meta.env.VITE_SOCKET_URL;
    const configuredExpressApi = import.meta.env.VITE_EXPRESS_API_BASE_URL;
    const socketOrigin = configuredSocketUrl || (configuredExpressApi ? new URL(configuredExpressApi, window.location.origin).origin : window.location.origin);
    const socket = io(socketOrigin, {
      path: '/socket.io',
      autoConnect: false,
      auth: { accessToken: token },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      timeout: 8000,
    });
    let connectedBefore = false;
    socket.on('connect', () => {
      if (connectedBefore) publish('connection:restored', {});
      connectedBefore = true;
    });

    socket.on('alert:updated', (payload: LiveEvent) => publish('alert:updated', payload));
    socket.on('operations:alert', (payload: LiveEvent) => publish('operations:alert', payload));
    socket.on('operations:incident', (payload: LiveEvent) => publish('operations:incident', payload));
    socket.on('incident:updated', (payload: LiveEvent) => publish('incident:updated', payload));
    socket.on('team:availability', (payload: LiveEvent) => publish('team:availability', payload));
    socket.on('operations:team', (payload: LiveEvent) => publish('operations:team', payload));
    socket.on('auth:expired', async () => {
      socket.disconnect();
      try {
        // /auth/me receives a 401 with an expired access token, causing the API
        // client to rotate the httpOnly refresh cookie before retrying.
        await apiV2.get('/auth/me');
        const freshToken = getToken();
        if (freshToken) {
          socket.auth = { accessToken: freshToken };
          socket.connect();
        }
      } catch {
        // The shared API client notifies AuthProvider if rotation is rejected.
      }
    });
    socket.connect();

    return () => { socket.removeAllListeners(); socket.disconnect(); };
  }, [token]);

  return null;
}
