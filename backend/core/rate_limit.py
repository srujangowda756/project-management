import math
import threading
import time
from collections import deque
from dataclasses import dataclass

from fastapi import Request


@dataclass(frozen=True)
class RateLimitResult:
    allowed: bool
    limit: int
    remaining: int
    retry_after: int
    reset_after: int


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter."""

    def __init__(self, max_buckets: int = 10_000) -> None:
        self._buckets: dict[tuple[str, str], deque[float]] = {}
        self._lock = threading.Lock()
        self._max_buckets = max_buckets
        self._checks = 0

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()
            self._checks = 0

    def _prune_expired(self, now: float, window_seconds: int) -> None:
        cutoff = now - window_seconds
        empty_keys = [
            key
            for key, timestamps in self._buckets.items()
            if not timestamps or timestamps[-1] <= cutoff
        ]
        for key in empty_keys:
            del self._buckets[key]

    def check(
        self,
        bucket: str,
        client_key: str,
        limit: int,
        window_seconds: int = 60,
    ) -> RateLimitResult:
        if limit <= 0:
            return RateLimitResult(
                allowed=True, limit=limit, remaining=0, retry_after=0, reset_after=0
            )

        now = time.monotonic()
        cutoff = now - window_seconds
        composite_key = (bucket, client_key)

        with self._lock:
            self._checks += 1
            if self._checks % 500 == 0 or len(self._buckets) > self._max_buckets:
                self._prune_expired(now, window_seconds)

            timestamps = self._buckets.get(composite_key)
            if timestamps is None:
                timestamps = deque()
                self._buckets[composite_key] = timestamps

            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()

            if len(timestamps) >= limit:
                oldest = timestamps[0]
                wait = max(1, math.ceil(window_seconds - (now - oldest)))
                return RateLimitResult(
                    allowed=False,
                    limit=limit,
                    remaining=0,
                    retry_after=wait,
                    reset_after=wait,
                )

            timestamps.append(now)
            remaining = max(0, limit - len(timestamps))
            reset_after = max(1, math.ceil(window_seconds - (now - timestamps[0])))
            return RateLimitResult(
                allowed=True,
                limit=limit,
                remaining=remaining,
                retry_after=0,
                reset_after=reset_after,
            )


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first_ip = forwarded.split(",")[0].strip()
        if first_ip:
            return first_ip
    real_ip = request.headers.get("x-real-ip")
    if real_ip and real_ip.strip():
        return real_ip.strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


rate_limiter = SlidingWindowRateLimiter()
