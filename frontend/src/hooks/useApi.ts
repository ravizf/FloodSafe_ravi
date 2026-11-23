import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api } from '@/services/api';

interface UseApiOptions {
  pollMs?: number;
  enabled?: boolean;
}

export function useApi<T>(path: string | null, options: UseApiOptions = {}) {
  const { pollMs, enabled = true } = options;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path && enabled));
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (!path || !enabled) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.get<T>(path);
      if (mounted.current) setData(result);
    } catch (err) {
      if (mounted.current) setError(err instanceof ApiError ? err.message : 'Unexpected error');
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [path, enabled]);

  useEffect(() => {
    void load();
    if (!pollMs) return;
    const timer = window.setInterval(() => void load(), pollMs);
    return () => window.clearInterval(timer);
  }, [load, pollMs]);

  return { data, error, loading, reload: load, setData };
}
