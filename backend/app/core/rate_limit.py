"""Small in-process sliding-window rate limiter.

This is deliberately dependency-free and process-local. It protects a single
API process from accidental request floods and repeated credential stuffing,
but it is not a distributed rate limiter: a multi-replica deployment should put
a shared gateway or Redis-backed limiter in front. That limitation is stated in
``/api/security/status``.
"""

from __future__ import annotations

import threading
import time
from collections import deque
from dataclasses import dataclass


@dataclass(frozen=True)
class RateLimitResult:
    allowed: bool
    remaining: int
    retry_after_seconds: int
    limit: int
    window_seconds: int


class SlidingWindowLimiter:
    def __init__(self) -> None:
        self._events: dict[str, deque[float]] = {}
        self._lock = threading.Lock()
        self._last_sweep = time.monotonic()

    def check(self, key: str, limit: int, window_seconds: int) -> RateLimitResult:
        if limit <= 0 or window_seconds <= 0:
            return RateLimitResult(True, limit, 0, limit, window_seconds)
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._events.setdefault(key, deque())
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                retry_after = max(1, int(window_seconds - (now - bucket[0])) + 1)
                return RateLimitResult(False, 0, retry_after, limit, window_seconds)
            bucket.append(now)
            remaining = limit - len(bucket)
            self._maybe_sweep(now, window_seconds)
            return RateLimitResult(True, remaining, 0, limit, window_seconds)

    def reset(self, key: str | None = None) -> None:
        with self._lock:
            if key is None:
                self._events.clear()
            else:
                self._events.pop(key, None)

    def snapshot(self) -> dict:
        with self._lock:
            return {
                "tracked_keys": len(self._events),
                "active_buckets": sum(1 for bucket in self._events.values() if bucket),
            }

    def _maybe_sweep(self, now: float, window_seconds: int) -> None:
        if now - self._last_sweep < max(60, window_seconds):
            return
        cutoff = now - max(window_seconds, 300)
        for key in list(self._events):
            bucket = self._events[key]
            if not bucket or bucket[-1] < cutoff:
                self._events.pop(key, None)
        self._last_sweep = now


request_limiter = SlidingWindowLimiter()
auth_limiter = SlidingWindowLimiter()
