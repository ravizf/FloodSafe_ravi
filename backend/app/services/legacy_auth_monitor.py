"""Counts remaining use of the legacy FastAPI authentication endpoints.

The staged migration keeps ``/api/auth/login``, ``/api/auth/token``,
``/api/auth/refresh`` and ``/api/auth/logout`` available so existing clients do
not break. This process-local counter makes remaining usage visible so the
cutover is driven by evidence rather than assumption. It stores only endpoint
paths and counts: no credentials, tokens, usernames or client addresses.
"""

from collections import Counter
from threading import Lock

_usage: Counter[str] = Counter()
_lock = Lock()


def record_legacy_auth_use(path: str) -> None:
    with _lock:
        _usage[path] += 1


def legacy_auth_usage() -> dict:
    with _lock:
        counts = dict(_usage)
    return {
        "total": sum(counts.values()),
        "by_endpoint": counts,
        "scope": "this process since start",
        "note": (
            "Counts legacy FastAPI authentication endpoint use. Zero sustained "
            "traffic across a full deployment observation window is a retirement "
            "criterion; see docs/ENVIRONMENT.md."
        ),
    }


def reset_legacy_auth_usage() -> None:
    """Test helper; not exposed over HTTP."""
    with _lock:
        _usage.clear()
