import math
import os
from dataclasses import dataclass, field
import numpy as np
import cv2
from pupil_apriltags import Detector

from bundle import BUNDLE_TAG_IDS, bundle_obj_pts, tag_obj_pts, TAG_SIZE_M, CORNER_REORDER
from profiling import NULL_PROFILER

# quad_decimate downsamples the image for the quad-detection step. 2.0 is
# ~2-4x faster than 1.0 at the cost of some corner precision and max detection
# range — the "favor low latency" trade. Tune via env without editing code.
_QUAD_DECIMATE = float(os.environ.get("PIPELINE_QUAD_DECIMATE", "2.0"))

# CLAHE improves contrast (detection robustness in poor light) for ~1ms. On by
# default so lowering resolution/decimation doesn't compound into dropouts;
# set PIPELINE_CLAHE=0 to reclaim the millisecond in good light.
_CLAHE_ENABLED = os.environ.get("PIPELINE_CLAHE", "1").lower() not in ("", "0", "false")

_detector = Detector(families="tag36h11", quad_decimate=_QUAD_DECIMATE, nthreads=2)
_clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))


@dataclass
class CameraConfig:
    image_width: int
    image_height: int
    tag_size_m: float = TAG_SIZE_M
    fx: float = 0.0
    fy: float = 0.0
    cx: float = 0.0
    cy: float = 0.0

    def __post_init__(self):
        if self.cx == 0.0:
            self.cx = self.image_width / 2.0
        if self.cy == 0.0:
            self.cy = self.image_height / 2.0
        if self.fx == 0.0:
            fov_rad = math.radians(70)
            self.fx = (self.image_width / 2.0) / math.tan(fov_rad / 2.0)
        if self.fy == 0.0:
            self.fy = self.fx


@dataclass
class Pose:
    tx: float = 0.0
    ty: float = 0.0
    tz: float = 0.0
    rx: float = 0.0
    ry: float = 0.0
    rz: float = 0.0
    detected: bool = False
    pixel_width_px: float = 0.0
    tags_used: int = 0
    # Raw detected corners per bundle tag: [{"id": int, "pts": [[x,y]×4]}, ...]
    detected_tags: list = field(default_factory=list)


def apply_calibration_offsets(
    tx: float, ty: float, tz: float,
    rx: float, ry: float, rz: float,
    camera_to_screen_x_cm: float,
    camera_to_screen_y_cm: float,
    tag_to_eye_y_cm: float,
    tag_to_eye_z_cm: float,
) -> dict:
    """
    Map camera-centered bundle coords to screen-centered eye coords.

    The eye is a fixed point relative to the bundle origin (tag_to_eye_y_cm
    below it, tag_to_eye_z_cm in front of it). Both the bundle and the eyes
    are rigidly attached to the head, so that offset must rotate with the
    bundle's measured orientation (rx,ry,rz, the Rodrigues rotation vector
    from solvePnP) rather than staying fixed in the camera's frame.  Without
    this, incidental head rotation while leaning forward/back leaks the
    tag_to_eye_z_cm lever arm into a depth-correlated lateral drift.

    Camera convention: x right, y down, z forward (toward scene).
    Screen / world convention: x positive to viewer's right, y positive
    upward — both negated from camera frame, because the camera faces the
    user (same left/right mirror as facing another person).
    """
    rotation, _ = cv2.Rodrigues(np.array([rx, ry, rz], dtype=np.float64))
    eye_offset_cam = rotation @ np.array([0.0, tag_to_eye_y_cm, tag_to_eye_z_cm])

    eye_x_cam = tx + eye_offset_cam[0]
    eye_y_cam = ty + eye_offset_cam[1]
    eye_z_cam = tz + eye_offset_cam[2]

    rel_x_cam = eye_x_cam - camera_to_screen_x_cm
    rel_y_cam = eye_y_cam - camera_to_screen_y_cm
    return {
        "eye_x": -rel_x_cam,
        "eye_y": -rel_y_cam,
        "eye_z": eye_z_cam,
    }


def estimate_fx_from_detection(
    pixel_width: float,
    distance_cm: float,
    tag_size_cm: float,
) -> float:
    """Solve focal length from one known-distance detection: fx = W * d / size."""
    return pixel_width * distance_cm / tag_size_cm


def _camera_matrix(config: CameraConfig) -> np.ndarray:
    return np.array([
        [config.fx,        0, config.cx],
        [       0, config.fy, config.cy],
        [       0,        0,          1],
    ], dtype=np.float64)


def _pixel_width(corners: np.ndarray) -> float:
    """Average of top and bottom edge lengths for a single detected tag's corners."""
    top = np.linalg.norm(corners[2] - corners[3])
    bot = np.linalg.norm(corners[1] - corners[0])
    return float((top + bot) / 2)


def detect_pose(frame: np.ndarray, config: CameraConfig, prof=NULL_PROFILER) -> Pose:
    """
    Detect the head-tracker label in a frame and return its pose.

    Strategy:
    1. Find all tag36h11 detections in the frame.
    2. Partition them into bundle tags (IDs 0-3) and any other tags.
    3. If ≥ 2 bundle tags are visible, run a single combined solvePnP using
       all their corners in the known bundle coordinate frame.  More tags =
       more corners = better-conditioned 6-DOF estimate.
    4. If only 1 bundle tag is visible, fall back to single-tag IPPE_SQUARE.
    5. If no bundle tags are visible but another tag is detected, use the
       largest one as a single-tag fallback (keeps working with the old label).

    Pass a profiling.Profiler as ``prof`` to record per-stage timings; defaults
    to a no-op profiler.
    """
    with prof.stage("cvt"):
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    if _CLAHE_ENABLED:
        with prof.stage("clahe"):
            gray = _clahe.apply(gray)
    with prof.stage("detect"):
        detections = _detector.detect(gray)
    if not detections:
        return Pose(detected=False)

    bundle_set = set(BUNDLE_TAG_IDS)
    bundle_hits = [d for d in detections if d.tag_id in bundle_set]
    other_hits  = [d for d in detections if d.tag_id not in bundle_set]

    K    = _camera_matrix(config)
    dist = np.zeros(4, dtype=np.float64)

    # ------------------------------------------------------------------
    # ≥ 2 bundle tags → combined multi-tag solvePnP
    # ------------------------------------------------------------------
    if len(bundle_hits) >= 2:
        # Sort by ID so obj_pts and img_pts stay in lockstep
        bundle_hits.sort(key=lambda d: d.tag_id)
        detected_ids = [d.tag_id for d in bundle_hits]

        obj_pts = bundle_obj_pts(detected_ids)                         # (4N × 3)
        img_pts = np.vstack([d.corners[CORNER_REORDER].astype(np.float64)
                             for d in bundle_hits])                    # (4N × 2)

        # SQPNP: robust general solver for N ≥ 4 points, no ambiguity issue
        with prof.stage("pnp"):
            success, rvec, tvec = cv2.solvePnP(
                obj_pts, img_pts, K, dist,
                flags=cv2.SOLVEPNP_SQPNP,
            )
        if not success:
            return Pose(detected=False)

        # pixel_width from the largest visible bundle tag (for fx calibration)
        largest = max(bundle_hits,
                      key=lambda d: cv2.contourArea(d.corners.astype(np.float32)))
        pw = _pixel_width(largest.corners.astype(np.float64))

        tx, ty, tz = (tvec.flatten() * 100).tolist()
        rx, ry, rz = rvec.flatten().tolist()
        raw = [{"id": d.tag_id, "pts": d.corners.astype(float).tolist()} for d in bundle_hits]
        return Pose(tx=tx, ty=ty, tz=tz, rx=rx, ry=ry, rz=rz,
                    detected=True, pixel_width_px=pw, tags_used=len(bundle_hits),
                    detected_tags=raw)

    # ------------------------------------------------------------------
    # Single-tag fallback  (1 bundle tag, or non-bundle tag)
    # ------------------------------------------------------------------
    def corner_area(d):
        return cv2.contourArea(d.corners.astype(np.float32))

    candidates = bundle_hits if bundle_hits else other_hits
    tag = max(candidates, key=corner_area)

    img_pts = tag.corners[CORNER_REORDER].astype(np.float64)
    pw      = _pixel_width(img_pts)

    if tag.tag_id in bundle_set:
        # Use the known bundle-frame object points for this tag so the
        # coordinate origin stays at the bundle centre (forehead) rather than
        # drifting to whichever tag corner happens to be visible.
        obj_pts = tag_obj_pts(tag.tag_id)
    else:
        # Legacy single-tag: origin at the tag centre
        half    = config.tag_size_m / 2.0
        obj_pts = np.array([
            [-half,  half, 0],
            [ half,  half, 0],
            [ half, -half, 0],
            [-half, -half, 0],
        ], dtype=np.float64)

    # SQPNP avoids the near-oblique flip ambiguity that IPPE_SQUARE suffers from
    # when only one tag is visible at an angle.
    with prof.stage("pnp"):
        success, rvec, tvec = cv2.solvePnP(
            obj_pts, img_pts, K, dist,
            flags=cv2.SOLVEPNP_SQPNP,
        )

    if not success:
        return Pose(detected=False)

    tx, ty, tz = (tvec.flatten() * 100).tolist()
    rx, ry, rz = rvec.flatten().tolist()
    raw = [{"id": tag.tag_id, "pts": tag.corners.astype(float).tolist()}]
    return Pose(tx=tx, ty=ty, tz=tz, rx=rx, ry=ry, rz=rz,
                detected=True, pixel_width_px=pw, tags_used=1, detected_tags=raw)
