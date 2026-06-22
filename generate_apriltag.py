"""
Generate a tag36h11 AprilTag PNG sized for a 4x6 thermal label.

Usage:
    cd head-tracker-game
    source backend/.venv/bin/activate
    python generate_apriltag.py

Output: apriltag_36h11_id0.png  (ready to print on a 4x6 label)
"""

import sys
import cv2
import numpy as np
from pathlib import Path

TAG_ID        = 0
TAG_FAMILY    = cv2.aruco.DICT_APRILTAG_36h11

# 4x6 label at 300 DPI
LABEL_W_IN    = 4.0
LABEL_H_IN    = 6.0
DPI           = 300

# Tag prints at 3.0" square, leaving 0.5" quiet zone on each side.
# tag36h11 is 8x8 cells, so cell = 3.0/8 = 0.375" → 0.5" margin = 1.33 cells.
# Minimum safe quiet zone is 1 cell; 3.5" only gives 0.57 cells on a 4" label.
TAG_SIZE_IN   = 3.0

label_w_px = int(LABEL_W_IN * DPI)   # 1200
label_h_px = int(LABEL_H_IN * DPI)   # 1800
tag_px     = int(TAG_SIZE_IN * DPI)   # 1050

aruco_dict = cv2.aruco.getPredefinedDictionary(TAG_FAMILY)
marker = cv2.aruco.generateImageMarker(aruco_dict, TAG_ID, tag_px)

# White label canvas, tag centered
canvas = np.full((label_h_px, label_w_px), 255, dtype=np.uint8)
x_off = (label_w_px - tag_px) // 2
y_off = (label_h_px - tag_px) // 2
canvas[y_off:y_off + tag_px, x_off:x_off + tag_px] = marker

# Thin grey border showing label edge (helpful for cutting guides)
cv2.rectangle(canvas, (0, 0), (label_w_px - 1, label_h_px - 1), 180, 2)

out = Path("apriltag_36h11_id0.png")
cv2.imwrite(str(out), canvas)

# Compute physical tag size in mm for the calibration wizard
tag_mm = TAG_SIZE_IN * 25.4
print(f"Saved: {out}")
print(f"Label: {LABEL_W_IN}\" x {LABEL_H_IN}\" at {DPI} DPI  ({label_w_px}x{label_h_px}px)")
print(f"Tag:   {TAG_SIZE_IN}\" = {tag_mm:.1f} mm square")
print()
print(f"  → Enter {tag_mm:.1f} as 'Printed tag size' in the Calibration Wizard")
