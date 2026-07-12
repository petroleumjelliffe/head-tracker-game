import os
import time
from contextlib import contextmanager

# Gate all instrumentation behind an env var so the normal hot path stays clean.
# Enable with:  PIPELINE_PROFILE=1 uvicorn main:app --reload
PROFILE_ENABLED = os.environ.get("PIPELINE_PROFILE", "").lower() not in ("", "0", "false")


class Profiler:
    """Accumulates per-stage timings (ms) and prints a periodic average.

    No-op unless PIPELINE_PROFILE is set, so the profiled code paths cost
    nothing in normal runs. Usage:

        with profiler.stage("detect"):
            detections = detector.detect(gray)
        ...
        profiler.mark_frame()   # once per completed loop iteration
    """

    def __init__(self, report_every: int = 30):
        self.report_every = report_every
        self._sums: dict[str, float] = {}
        self._order: list[str] = []      # preserve first-seen stage order for the report
        self._count = 0
        self._last_frame: float | None = None
        self._interval_sum = 0.0

    @contextmanager
    def stage(self, name: str):
        if not PROFILE_ENABLED:
            yield
            return
        t0 = time.perf_counter()
        try:
            yield
        finally:
            dt = (time.perf_counter() - t0) * 1000.0
            if name not in self._sums:
                self._sums[name] = 0.0
                self._order.append(name)
            self._sums[name] += dt

    def mark_frame(self) -> None:
        """Call once per completed loop iteration (after the frame is sent)."""
        if not PROFILE_ENABLED:
            return
        now = time.perf_counter()
        if self._last_frame is not None:
            self._interval_sum += (now - self._last_frame) * 1000.0
        self._last_frame = now
        self._count += 1
        if self._count >= self.report_every:
            self._report()
            self._reset()

    def _report(self) -> None:
        n = self._count
        parts = [f"{name}={self._sums.get(name, 0.0) / n:.1f}" for name in self._order]
        stage_total = sum(self._sums.values()) / n
        interval = self._interval_sum / max(n - 1, 1)
        fps = 1000.0 / interval if interval > 0 else 0.0
        # stage_total = CPU work per frame; interval = wall time between outputs
        # (includes the asyncio.sleep cap). The gap between them is idle/sleep.
        print(
            f"[profile] avg ms/{n}f | "
            + " ".join(parts)
            + f" | work={stage_total:.1f} interval={interval:.1f} (~{fps:.1f} fps)"
        )

    def _reset(self) -> None:
        self._sums.clear()
        self._order.clear()
        self._count = 0
        self._interval_sum = 0.0


# Shared no-op target for callers (e.g. tests) that don't supply their own.
NULL_PROFILER = Profiler()
