import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }));

vi.mock('@/services/api', () => {
  class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
    }
  }
  return { api: { get: getMock }, ApiError };
});

import { ApiError } from '@/services/api';
import { useApi } from '@/hooks/useApi';

describe('useApi', () => {
  beforeEach(() => {
    getMock.mockReset();
  });

  it('starts in a loading state and exposes resolved data', async () => {
    getMock.mockResolvedValueOnce({ value: 42 });
    const { result } = renderHook(() => useApi<{ value: number }>('/example'));

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual({ value: 42 }));
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('surfaces an API error message and stops loading', async () => {
    getMock.mockRejectedValueOnce(new ApiError(503, 'Backend unavailable'));
    const { result } = renderHook(() => useApi('/example'));

    await waitFor(() => expect(result.current.error).toBe('Backend unavailable'));
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBeNull();
  });

  it('does not request when the path is null', () => {
    renderHook(() => useApi(null));
    expect(getMock).not.toHaveBeenCalled();
  });

  it('reloads data on demand', async () => {
    getMock.mockResolvedValueOnce({ value: 1 }).mockResolvedValueOnce({ value: 2 });
    const { result } = renderHook(() => useApi<{ value: number }>('/example'));

    await waitFor(() => expect(result.current.data).toEqual({ value: 1 }));
    await result.current.reload();
    await waitFor(() => expect(result.current.data).toEqual({ value: 2 }));
  });
});
