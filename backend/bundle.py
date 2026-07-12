"""
Physical layout of the 4-tag head-tracking label.

Origin = centre of the 2×2 tag arrangement = forehead reference point.
Coordinate frame: x right, y down (camera convention), z = 0 (co-planar).
All values in metres.

Label layout (viewed from the camera, i.e. how the user sees it in a mirror):

    +-------+  gap  +-------+
    | Tag 0 |       | Tag 1 |     ← top row   (y = -OFFSET)
    +-------+       +-------+
       gap             gap
    +-------+       +-------+
    | Tag 2 |       | Tag 3 |     ← bottom row (y = +OFFSET)
    +-------+       +-------+

         ↑                 ↑
      x = -OFFSET      x = +OFFSET
"""

import numpy as np

BUNDLE_TAG_IDS: tuple[int, ...] = (0, 1, 2, 3)

TAG_SIZE_M:    float = 0.034   # printed edge length of each tag image (measured: 34 mm)
# tag36h11 has 10 cells across its full width; the recommended quiet zone is
# ≥ 2 cells on every side of each marker.  2 cells = 2 × (3.5/10) = 0.70 cm
# per side, so the minimum inter-tag gap is 2 × 0.70 = 1.40 cm.
TAG_GAP_M:     float = 0.014   # gap between adjacent tag edges (1.4 cm = 2 quiet-zone cells)
TAG_SPACING_M: float = TAG_SIZE_M + TAG_GAP_M   # centre-to-centre = 4.9 cm

_OFF = TAG_SPACING_M / 2   # distance from bundle origin to each tag centre
_H   = TAG_SIZE_M   / 2   # half tag size

# Tag centres in bundle frame {tag_id: (cx, cy)}
_CENTERS: dict[int, tuple[float, float]] = {
    0: (-_OFF, -_OFF),   # top-left
    1: ( _OFF, -_OFF),   # top-right
    2: (-_OFF,  _OFF),   # bottom-left
    3: ( _OFF,  _OFF),   # bottom-right
}


# pupil_apriltags returns corners in order [TR, TL, BL, BR] (180° from IPPE_SQUARE spec).
# Apply this index array to d.corners before passing to solvePnP.
CORNER_REORDER = np.array([2, 3, 0, 1])


def tag_obj_pts(tag_id: int) -> np.ndarray:
    """
    4×3 float64 array of corner world-positions for one tag in the bundle frame.

    Corner order required by SOLVEPNP_IPPE_SQUARE (OpenCV spec):
        [0] bottom-left   (−x, +y)
        [1] bottom-right  (+x, +y)
        [2] top-right     (+x, −y)
        [3] top-left      (−x, −y)

    Note: y-down convention — bottom = larger y, top = smaller y.
    pupil_apriltags actually returns corners in TR, TL, BL, BR order (180° shifted),
    so callers must reorder image points with CORNER_REORDER before passing to solvePnP.
    """
    cx, cy = _CENTERS[tag_id]
    return np.array([
        [cx - _H, cy + _H, 0.0],
        [cx + _H, cy + _H, 0.0],
        [cx + _H, cy - _H, 0.0],
        [cx - _H, cy - _H, 0.0],
    ], dtype=np.float64)


def bundle_obj_pts(tag_ids: list[int]) -> np.ndarray:
    """Stack object-point arrays for multiple detected tags → (4N × 3) array."""
    return np.vstack([tag_obj_pts(tid) for tid in tag_ids])
