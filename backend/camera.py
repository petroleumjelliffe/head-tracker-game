import os
import threading
import cv2

# Requested capture resolution. Smaller frames make cvtColor/CLAHE/detect
# cheaper AND reduce the decode work that competes with detection for CPU.
# The camera may not honour the exact size; the main loop self-corrects to the
# real frame dimensions. Tune via env without editing code.
CAM_WIDTH = int(os.environ.get("PIPELINE_CAM_WIDTH", "640"))
CAM_HEIGHT = int(os.environ.get("PIPELINE_CAM_HEIGHT", "480"))


class FrameGrabber:
    """Continuously reads a camera on a background thread, keeping only the
    newest frame.

    The blocking, high-latency `cap.read()` runs on its own thread so it never
    stalls the asyncio event loop, and consumers always get the freshest frame
    rather than a stale one dequeued from the driver's buffer. Each frame is
    tagged with a monotonically increasing id so a consumer can (a) block until
    a frame it hasn't seen arrives and (b) skip any intermediate frames that
    were produced while it was busy detecting ("drop to latest").
    """

    def __init__(self, index: int):
        self.cap = cv2.VideoCapture(index)
        if self.cap.isOpened():
            # Ask the backend to keep only the latest frame. Often ignored on
            # macOS AVFoundation, but harmless, and it helps on backends that
            # honour it. The grabber thread below is what actually guarantees
            # freshness regardless.
            try:
                self.cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
                self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, CAM_WIDTH)
                self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, CAM_HEIGHT)
            except Exception:
                pass

        self._cond = threading.Condition()
        self._frame = None
        self._frame_id = 0
        self._running = False
        self._thread: threading.Thread | None = None

    def isOpened(self) -> bool:
        return self.cap.isOpened()

    def start(self) -> "FrameGrabber":
        if self.cap.isOpened() and self._thread is None:
            self._running = True
            self._thread = threading.Thread(target=self._loop, daemon=True)
            self._thread.start()
        return self

    def _loop(self) -> None:
        while self._running:
            ok, frame = self.cap.read()
            if not ok or frame is None:
                # Camera hiccup or end of stream: stop and wake any waiters.
                with self._cond:
                    self._running = False
                    self._cond.notify_all()
                return
            with self._cond:
                self._frame = frame
                self._frame_id += 1
                self._cond.notify_all()

    def get_latest(self, last_id: int, timeout: float = 1.0):
        """Block until a frame newer than ``last_id`` is available, then return
        the latest ``(frame, frame_id)``.

        Returns ``(None, last_id)`` if the grabber has stopped or the wait times
        out. Any frames produced between ``last_id`` and now are skipped — the
        caller always gets the freshest one.
        """
        with self._cond:
            got = self._cond.wait_for(
                lambda: self._frame_id != last_id or not self._running,
                timeout,
            )
            if not got or (not self._running and self._frame_id == last_id):
                return None, last_id
            return self._frame, self._frame_id

    def release(self) -> None:
        self._running = False
        with self._cond:
            self._cond.notify_all()
        if self._thread is not None:
            self._thread.join(timeout=1.0)
        self.cap.release()
