import math
import os

_TWO_PI = 2.0 * math.pi

# One-Euro tuning (env-tunable so the lag/jitter trade can be dialled in live):
#   min_cutoff ↑  → less lag when moving slowly, but more jitter.
#   beta       ↑  → less lag on fast motion (cutoff rises with speed).
MIN_CUTOFF = float(os.environ.get("PIPELINE_EURO_MINCUTOFF", "1.0"))
BETA = float(os.environ.get("PIPELINE_EURO_BETA", "0.02"))


class _LowPass:
    """Exponential low-pass whose alpha is supplied per-sample."""

    def __init__(self):
        self.raw = None      # last raw input
        self.filt = None     # last filtered output

    def __call__(self, x: float, alpha: float) -> float:
        s = x if self.filt is None else alpha * x + (1.0 - alpha) * self.filt
        self.raw = x
        self.filt = s
        return s

    def reset(self) -> None:
        self.raw = None
        self.filt = None


class OneEuroFilter:
    """1-D One-Euro filter (Casiez, Roussel & Vogel, 2012).

    Speed-adaptive smoothing: heavy smoothing when the signal is slow (kills
    jitter), light smoothing when it moves fast (keeps latency low). A better
    lag/jitter trade-off than a fixed-alpha EMA.
    """

    def __init__(self, min_cutoff=MIN_CUTOFF, beta=BETA, d_cutoff=1.0, freq=30.0):
        self.min_cutoff = min_cutoff
        self.beta = beta
        self.d_cutoff = d_cutoff
        self.freq = freq            # updated from sample timestamps
        self._x = _LowPass()
        self._dx = _LowPass()
        self._last_t = None

    def _alpha(self, cutoff: float) -> float:
        tau = 1.0 / (_TWO_PI * cutoff)
        te = 1.0 / self.freq
        return 1.0 / (1.0 + tau / te)

    def __call__(self, x: float, t: float) -> float:
        if self._last_t is not None:
            dt = t - self._last_t
            if dt > 0:
                self.freq = 1.0 / dt
        self._last_t = t

        prev = self._x.raw
        dx = 0.0 if prev is None else (x - prev) * self.freq
        edx = self._dx(dx, self._alpha(self.d_cutoff))
        cutoff = self.min_cutoff + self.beta * abs(edx)
        return self._x(x, self._alpha(cutoff))

    def reset(self) -> None:
        self._x.reset()
        self._dx.reset()
        self._last_t = None


class EyeOneEuro:
    """One-Euro smoothing for a 3-D eye position (independent x/y/z filters)."""

    def __init__(self):
        self._fx = OneEuroFilter()
        self._fy = OneEuroFilter()
        self._fz = OneEuroFilter()
        self._last: dict | None = None

    def __call__(self, x: float, y: float, z: float, t: float) -> dict:
        self._last = {
            "eye_x": self._fx(x, t),
            "eye_y": self._fy(y, t),
            "eye_z": self._fz(z, t),
        }
        return self._last

    def set_beta(self, beta: float) -> None:
        """Update responsiveness live (higher beta = less lag on fast motion)."""
        self._fx.beta = self._fy.beta = self._fz.beta = beta

    def value(self) -> dict | None:
        """Last emitted value without advancing the filters (used to hold
        through a rejected outlier frame)."""
        return self._last

    def reset(self) -> None:
        self._fx.reset()
        self._fy.reset()
        self._fz.reset()
        self._last = None
