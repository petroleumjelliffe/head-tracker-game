# AprilTag Head Tracking — Design

**Date:** 2026-06-22
**Branch:** feature/apriltag-tracking

## Problem

Current MediaPipe FaceMesh tracking uses `1/eye_separation` as a depth proxy. This is not metric — it cannot produce physically accurate distance values, which makes the diorama parallax effect "pretty good" but not convincing. The perceived 3D effect depends on the virtual camera FOV matching the physical screen-as-window relationship.

## Goal

Replace head tracking with an AprilTag-based system that produces real-world metric coordinates (cm), enabling a physically correct diorama effect where the virtual window matches the physical screen.

## Non-goals

- Head rotation tracking (not needed — only eye position relative to screen matters)
- Multi-tag robustness (start single tag, add complexity only if occlusion is a real problem in practice)

---

## Architecture

```
Webcam → Python backend (OpenCV + pupil-apriltags)
              ↓ WebSocket JSON {tx, ty, tz, detected}
         useAprilTagTracking hook (React)
              ↓ metric cm + calibration offsets applied
         App.jsx
              ↓ normalized pose {x, y, z}
         Scene.jsx (unchanged)
```

The Python backend is a small FastAPI server with a `/ws` WebSocket endpoint. It captures webcam frames, runs AprilTag detection, and streams pose at ~30fps. The React hook is a drop-in replacement for `useFaceTracking` — same `{x, y, z}` output shape so Scene.jsx requires no changes.

---

## Backend

**Stack:**
- `fastapi` + `uvicorn` — async WebSocket
- `opencv-python` — frame capture
- `pupil-apriltags` — pure Python detector, simpler than OpenCV ArUco
- Tag family: `tag36h11`

**File structure:**
```
backend/
  main.py          # FastAPI app + /ws WebSocket endpoint
  detector.py      # AprilTag detection, solvePnP, pose extraction
  requirements.txt
```

**WebSocket message format:**
```json
{ "tx": 2.3, "ty": -8.1, "tz": 62.4, "detected": true }
```
All values in cm. `detected: false` when no tag found in frame.

---

## Tag

- **Family:** tag36h11
- **Printed size:** ~89mm square on a 4×6 label (101.6×152.4mm), centered, with white quiet zone border
- **Placement:** forehead or cap
- The physical tag size (mm) is the input that enables `solvePnP` to compute real metric tvec

---

## Coordinate mapping

OpenCV tvec is camera-centered. The scene needs screen-centered eye coordinates:

```
eye_x = tx + camera_to_screen_x_cm
eye_y = ty + camera_to_screen_y_cm + tag_to_eye_y_cm
eye_z = tz + tag_to_eye_z_cm
```

The physically correct virtual FOV:
```
fov = 2 * atan2(screen_width_cm / 2, eye_z)
```

This makes the virtual window match the real screen — the key to a convincing diorama effect.

---

## Calibration

### Step 1 — Physical measurements (typed inputs, saved to localStorage)

| Parameter | Description |
|---|---|
| `tag_size_mm` | Printed tag square size in mm |
| `screen_width_cm` | Physical screen width (ruler) |
| `screen_height_cm` | Physical screen height (ruler) |
| `camera_to_screen_y_cm` | Vertical distance from camera lens to screen center |
| `camera_to_screen_x_cm` | Horizontal offset if camera isn't screen-centered (usually 0) |
| `tag_to_eye_y_cm` | Vertical distance from tag center to eye level |
| `tag_to_eye_z_cm` | Depth offset: tag sits slightly in front of eye plane |

### Step 2 — Camera intrinsics (guided procedure)

To solve `fx, fy, cx, cy`:
1. Prompt user to hold tag flat at **30cm**, **60cm**, **90cm** — press capture at each
2. System solves intrinsics from the three detections
3. Shows reprojection error as quality indicator

Formula for single-shot estimate: `fx = pixel_width × distance_cm / tag_size_cm`

### Step 3 — Verification

Live readout: *"Tag detected at 72.4cm"*
Prompt: *"Stand at your normal playing distance. Measure it. Does it match?"*

All calibration values persist to `localStorage`. Backend reads `focal_length_px` and `tag_size_mm` on WebSocket connect.

---

## Frontend changes

- `src/hooks/useAprilTagTracking.js` — WebSocket client, applies calibration offsets, returns `{x, y, z}`
- `src/App.jsx` — swap hook, add calibration UI, update debug view with new sliders
- `src/components/CalibrationWizard.jsx` — 3-step guided calibration flow
- `src/hooks/useFaceTracking.js` — kept untouched for comparison/fallback
- `src/components/Scene.jsx` — no changes

---

## Occlusion / fallback behavior

When `detected: false`:
- Hold last known pose for up to **200ms**
- After 200ms, lerp toward center over **500ms**
- UI indicator (subtle) when tracking is lost

When backend is not running:
- `useAprilTagTracking` falls back to `useFaceTracking` automatically
- Console warning, no hard failure

---

## Open questions for iteration

- Exact cm-to-scene-units mapping will be tuned empirically via the existing `scale` slider
- Whether the `camera_to_screen` and `tag_to_eye` offsets need per-axis fine-tuning sliders vs one-time wizard inputs
- Whether `tag_to_eye_z_cm` is small enough to hardcode vs expose in UI
