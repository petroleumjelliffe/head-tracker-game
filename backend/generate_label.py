"""
Generate a 4×6" landscape printable label (PNG, 300 DPI) with 4 AprilTag
markers in a 2×2 grid.  The centre of the grid = the forehead calibration
reference point.

Quiet zone: tag36h11 has 10 cells across its full width.  The recommended
white quiet zone is ≥ 2 cells on every edge of every marker:
    2 cells = 2 × (TAG_SIZE / 10)

This script enforces that requirement for both the inter-tag gap and the
label outer margins, and prints a warning if either falls short.

Usage:
    cd backend
    source .venv/bin/activate
    python generate_label.py          # → head_tracker_label.png

Print at 100 % scale (no "fit to page") on a 4×6" label fed landscape.
After printing, measure one tag edge — it should be TAG_SIZE_M metres.
Update TAG_SIZE_M in bundle.py if your printer scales it.
"""

import sys
import numpy as np
import cv2

from bundle import BUNDLE_TAG_IDS, TAG_SIZE_M, TAG_GAP_M, TAG_SPACING_M

# ---------------------------------------------------------------------------
# Dimensions (landscape: 6" wide × 4" tall)
# ---------------------------------------------------------------------------
DPI        = 300
CM_PER_IN  = 2.54
PX_PER_CM  = DPI / CM_PER_IN        # ≈ 118.11 px / cm

LABEL_W_IN, LABEL_H_IN = 6, 4       # landscape
LABEL_W = int(LABEL_W_IN * DPI)     # 1800 px
LABEL_H = int(LABEL_H_IN * DPI)     # 1200 px

TAG_CM      = TAG_SIZE_M    * 100   # 3.5 cm
GAP_CM      = TAG_GAP_M     * 100   # 1.4 cm
SPACING_CM  = TAG_SPACING_M * 100   # 4.9 cm

TAG_PX      = round(TAG_CM    * PX_PER_CM)    # 413 px
SPACING_PX  = round(SPACING_CM * PX_PER_CM)   # 579 px

# Bundle centre = label centre
CX = LABEL_W // 2   # 900
CY = LABEL_H // 2   # 600

OFF = SPACING_PX // 2   # px from label centre to each tag centre

# ---------------------------------------------------------------------------
# Quiet-zone enforcement
# ---------------------------------------------------------------------------
CELLS_ACROSS = 10                            # tag36h11 total cell count
CELL_CM      = TAG_CM / CELLS_ACROSS         # 0.35 cm per cell
MIN_QZ_CELLS = 2                             # recommended minimum
MIN_QZ_CM    = MIN_QZ_CELLS * CELL_CM        # 0.70 cm

def _check_margin(label: str, value_cm: float) -> None:
    cells = value_cm / CELL_CM
    status = "✓" if value_cm >= MIN_QZ_CM else "✗ TOO SMALL"
    print(f"  {label:30s}  {value_cm:.2f} cm  ({cells:.1f} cells)  {status}")

# ---------------------------------------------------------------------------
# Tag layout helpers
# ---------------------------------------------------------------------------
def tag_centre(tag_id: int) -> tuple[int, int]:
    sx, sy = {0: (-1,-1), 1: (1,-1), 2: (-1,1), 3: (1,1)}[tag_id]
    return CX + sx * OFF, CY + sy * OFF

def tag_top_left(tag_id: int) -> tuple[int, int]:
    cx, cy = tag_centre(tag_id)
    half = TAG_PX // 2
    return cx - half, cy - half

# ---------------------------------------------------------------------------
# Build label
# ---------------------------------------------------------------------------
def build_label() -> np.ndarray:
    label = np.full((LABEL_H, LABEL_W), 255, dtype=np.uint8)

    aruco_dict = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_APRILTAG_36h11)

    for tid in BUNDLE_TAG_IDS:
        marker = cv2.aruco.generateImageMarker(aruco_dict, tid, TAG_PX)
        x, y = tag_top_left(tid)
        label[y : y + TAG_PX, x : x + TAG_PX] = marker

    # -----------------------------------------------------------------------
    # L / R edge labels — placed in the far outer margins, well clear of all
    # tag quiet zones (left margin ≈ 3.4 cm, right margin ≈ 3.4 cm).
    # -----------------------------------------------------------------------
    font      = cv2.FONT_HERSHEY_SIMPLEX
    font_scale = 2.0
    thickness  = 3
    (tw, th), _ = cv2.getTextSize("L", font, font_scale, thickness)
    text_y = CY + th // 2   # vertically centred on label

    # Swapped: label faces the camera, so printed-left = camera-right.
    # "R" on the printed left edge appears on the camera's right → user's right. ✓
    cv2.putText(label, "R", (30, text_y),
                font, font_scale, 0, thickness, cv2.LINE_AA)
    cv2.putText(label, "L", (LABEL_W - 30 - tw, text_y),
                font, font_scale, 0, thickness, cv2.LINE_AA)

    return label


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "head_tracker_label.png"

    # Quiet-zone audit before generating
    tag_x, tag_y = tag_top_left(0)
    left_margin_cm   = tag_x              / PX_PER_CM
    top_margin_cm    = tag_y              / PX_PER_CM
    right_margin_cm  = (LABEL_W - (tag_top_left(1)[0] + TAG_PX)) / PX_PER_CM
    bottom_margin_cm = (LABEL_H - (tag_top_left(2)[1] + TAG_PX)) / PX_PER_CM
    inner_gap_per_side_cm = GAP_CM / 2

    print("Quiet-zone audit  (min recommended = 2 cells):")
    _check_margin("Left outer margin",      left_margin_cm)
    _check_margin("Right outer margin",     right_margin_cm)
    _check_margin("Top outer margin",       top_margin_cm)
    _check_margin("Bottom outer margin",    bottom_margin_cm)
    _check_margin("Inter-tag (per side)",   inner_gap_per_side_cm)
    print()

    img = build_label()
    cv2.imwrite(out, img)

    tag_cm_actual = TAG_PX / PX_PER_CM
    print(f"Written: {out}")
    print(f"  Size:      {LABEL_W} × {LABEL_H} px  ({LABEL_W_IN}\" × {LABEL_H_IN}\" landscape at {DPI} DPI)")
    print(f"  Tags:      {len(BUNDLE_TAG_IDS)} × tag36h11  IDs {list(BUNDLE_TAG_IDS)}")
    print(f"  Tag size:  {TAG_PX} px  =  {tag_cm_actual:.2f} cm at {DPI} DPI")
    print(f"  Spacing:   {SPACING_PX} px  =  {SPACING_PX/PX_PER_CM:.2f} cm centre-to-centre")
    print()
    print("  Measure a tag after printing and update TAG_SIZE_M in bundle.py")
    print(f"  if it differs from {TAG_SIZE_M} m.")
