import math
from dataclasses import dataclass
import numpy as np
import cv2
from pupil_apriltags import Detector


@dataclass
class CameraConfig:
    image_width: int
    image_height: int
    tag_size_m: float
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
    detected: bool = False
    pixel_width_px: float = 0.0


def apply_calibration_offsets(
    tx: float, ty: float, tz: float,
    camera_to_screen_x_cm: float,
    camera_to_screen_y_cm: float,
    tag_to_eye_y_cm: float,
    tag_to_eye_z_cm: float,
) -> dict:
    """
    Map camera-centered tag coords to screen-centered eye coords.

    Camera convention: y is positive downward, z is distance from camera.
    Screen convention: y is positive upward (for scene use).
    """
    eye_x_cam = tx + camera_to_screen_x_cm
    eye_y_cam = ty + tag_to_eye_y_cm
    eye_z_cam = tz + tag_to_eye_z_cm
    rel_y_cam = eye_y_cam - camera_to_screen_y_cm
    return {
        "eye_x": eye_x_cam,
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


def detect_pose(frame: np.ndarray, config: CameraConfig) -> Pose:
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

    detector = Detector(families="tag36h11")
    detections = detector.detect(gray)

    if not detections:
        return Pose(detected=False)

    def corner_area(d):
        return cv2.contourArea(d.corners.astype(np.float32))

    tag = max(detections, key=corner_area)

    img_pts = tag.corners.astype(np.float64)

    # Compute pixel width from average of top and bottom edge lengths
    top_edge = np.linalg.norm(img_pts[2] - img_pts[3])
    bot_edge = np.linalg.norm(img_pts[1] - img_pts[0])
    pixel_width = float((top_edge + bot_edge) / 2)

    # Object points: tag corners in 3D (z=0 plane, centered at origin)
    # pupil_apriltags corner order: bottom-left, bottom-right, top-right, top-left
    # TODO: verify this order against a live detection — wrong ordering silently produces
    # plausible-looking results with a flipped axis. Print tag.corners to confirm.
    half = config.tag_size_m / 2.0
    obj_pts = np.array([
        [-half,  half, 0],
        [ half,  half, 0],
        [ half, -half, 0],
        [-half, -half, 0],
    ], dtype=np.float64)

    camera_matrix = np.array([
        [config.fx,        0, config.cx],
        [       0, config.fy, config.cy],
        [       0,        0,          1],
    ], dtype=np.float64)

    dist_coeffs = np.zeros(4, dtype=np.float64)

    success, rvec, tvec = cv2.solvePnP(
        obj_pts, img_pts, camera_matrix, dist_coeffs,
        flags=cv2.SOLVEPNP_IPPE_SQUARE,
    )

    if not success:
        return Pose(detected=False)

    tx, ty, tz = (tvec.flatten() * 100).tolist()
    return Pose(tx=tx, ty=ty, tz=tz, detected=True, pixel_width_px=pixel_width)
