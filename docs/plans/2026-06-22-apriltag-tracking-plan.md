# AprilTag Head Tracking Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace MediaPipe FaceMesh with a Python/OpenCV AprilTag backend that streams real-world metric pose (cm) over WebSocket to the React frontend, enabling a physically accurate diorama parallax effect.

**Architecture:** A FastAPI server grabs webcam frames, runs `pupil-apriltags` detection + OpenCV `solvePnP` to get metric tvec, and streams `{tx, ty, tz, detected}` over WebSocket at ~30fps. A new `useAprilTagTracking` React hook replaces `useFaceTracking` with the same output shape so `Scene.jsx` is untouched. A `CalibrationWizard` component handles guided physical measurement input and camera intrinsics derivation.

**Tech Stack:** Python 3.10+, FastAPI, uvicorn, opencv-python, pupil-apriltags, React, WebSocket API, localStorage

**Design doc:** `docs/plans/2026-06-22-apriltag-tracking-design.md`

---

## Task 1: Create branch and backend scaffold

**Files:**
- Create: `backend/requirements.txt`
- Create: `backend/detector.py` (stub)
- Create: `backend/main.py` (stub)
- Create: `backend/tests/__init__.py`

**Step 1: Create the feature branch**

```bash
git checkout -b feature/apriltag-tracking
```

**Step 2: Create backend directory structure**

```bash
mkdir -p backend/tests
touch backend/__init__.py backend/tests/__init__.py
```

**Step 3: Write requirements.txt**

```
fastapi>=0.110.0
uvicorn[standard]>=0.29.0
opencv-python>=4.9.0
pupil-apriltags>=1.0.4
numpy>=1.26.0
pytest>=8.0.0
pytest-asyncio>=0.23.0
```

**Step 4: Create Python virtual environment and install**

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Expected: all packages install cleanly. Verify with:
```bash
python -c "import cv2; import apriltag; import fastapi; print('OK')"
```

Note: `pupil-apriltags` imports as `apriltag` — not `pupil_apriltags`.

**Step 5: Commit scaffold**

```bash
git add backend/
git commit -m "feat: add backend scaffold for apriltag tracking"
```

---

## Task 2: Backend — detector.py with unit tests

**Files:**
- Create: `backend/detector.py`
- Create: `backend/tests/test_detector.py`

**Step 1: Write the failing tests**

`backend/tests/test_detector.py`:

```python
import numpy as np
import pytest
from detector import CameraConfig, apply_calibration_offsets, estimate_fx_from_detection

def test_apply_calibration_offsets_centers_on_screen():
    """Tag directly below camera center → x offset should be near 0."""
    result = apply_calibration_offsets(
        tx=0.0, ty=20.0, tz=60.0,
        camera_to_screen_x_cm=0.0,
        camera_to_screen_y_cm=15.0,
        tag_to_eye_y_cm=10.0,
        tag_to_eye_z_cm=2.0,
    )
    assert result["eye_x"] == pytest.approx(0.0)
    # ty=20, tag_eye_y=10 → eye_y_cam=30; screen_center_y=15 → rel_y=15 below center → scene_y=-15
    assert result["eye_y"] == pytest.approx(-15.0)
    assert result["eye_z"] == pytest.approx(62.0)  # 60 + 2

def test_apply_calibration_offsets_left_offset():
    """Tag 10cm left of camera center."""
    result = apply_calibration_offsets(
        tx=-10.0, ty=20.0, tz=60.0,
        camera_to_screen_x_cm=0.0,
        camera_to_screen_y_cm=15.0,
        tag_to_eye_y_cm=10.0,
        tag_to_eye_z_cm=0.0,
    )
    assert result["eye_x"] == pytest.approx(-10.0)

def test_estimate_fx_from_detection():
    """fx = pixel_width * distance_cm / tag_size_cm."""
    fx = estimate_fx_from_detection(
        pixel_width=120.0,
        distance_cm=50.0,
        tag_size_cm=8.9,
    )
    assert fx == pytest.approx(120.0 * 50.0 / 8.9, rel=1e-4)

def test_camera_config_defaults():
    config = CameraConfig(image_width=640, image_height=480, tag_size_m=0.089)
    assert config.cx == pytest.approx(320.0)
    assert config.cy == pytest.approx(240.0)
    assert config.tag_size_m == 0.089
```

**Step 2: Run tests — expect failure**

```bash
cd backend && source .venv/bin/activate
pytest tests/test_detector.py -v
```

Expected: `ImportError` — detector module doesn't exist yet.

**Step 3: Write detector.py**

`backend/detector.py`:

```python
from dataclasses import dataclass, field
import numpy as np
import cv2
from apriltag import Detector, DetectorOptions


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
        # Default focal length: assumes ~70° horizontal FOV
        if self.fx == 0.0:
            import math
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

    eye_x: positive = right of screen center
    eye_y: positive = above screen center  (negated from camera y)
    eye_z: distance from camera ≈ eye-to-screen distance
    """
    # Eye position in camera coordinates
    eye_x_cam = tx + camera_to_screen_x_cm
    eye_y_cam = ty + tag_to_eye_y_cm
    eye_z_cam = tz + tag_to_eye_z_cm

    # Screen center in camera y: camera is camera_to_screen_y_cm above center
    # so screen center is camera_to_screen_y_cm below camera (positive y)
    rel_y_cam = eye_y_cam - camera_to_screen_y_cm

    return {
        "eye_x": eye_x_cam,
        "eye_y": -rel_y_cam,   # flip to screen convention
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

    options = DetectorOptions(families="tag36h11")
    detector = Detector(options)
    detections = detector.detect(gray)

    if not detections:
        return Pose(detected=False)

    # Pick detection with largest corner area (closest / most prominent)
    def corner_area(d):
        c = d.corners
        return cv2.contourArea(c.astype(np.float32))

    tag = max(detections, key=corner_area)

    # Object points: tag corners in 3D space (z=0 plane, centered at origin)
    # pupil-apriltags corner order: bottom-left, bottom-right, top-right, top-left
    half = config.tag_size_m / 2.0
    obj_pts = np.array([
        [-half,  half, 0],   # bottom-left
        [ half,  half, 0],   # bottom-right
        [ half, -half, 0],   # top-right
        [-half, -half, 0],   # top-left
    ], dtype=np.float64)

    img_pts = tag.corners.astype(np.float64)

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

    tx, ty, tz = (tvec.flatten() * 100).tolist()   # meters → cm
    return Pose(tx=tx, ty=ty, tz=tz, detected=True)
```

**Step 4: Run tests — expect pass**

```bash
pytest tests/test_detector.py -v
```

Expected: 4 tests pass.

**Note on corner ordering:** If `solvePnP` produces implausible tvec values (e.g. negative tz or wrong scale), the corner order assumption may need adjustment. Print `tag.corners` during a live test and compare to the expected object point layout.

**Step 5: Commit**

```bash
git add backend/detector.py backend/tests/test_detector.py
git commit -m "feat: add apriltag detector with solvePnP coordinate mapping"
```

---

## Task 3: Backend — main.py FastAPI WebSocket server

**Files:**
- Create: `backend/main.py`

**Step 1: Write main.py**

```python
import asyncio
import json
import cv2
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from detector import CameraConfig, detect_pose, apply_calibration_offsets

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()

    # First message from client is the config
    raw = await websocket.receive_text()
    cfg = json.loads(raw)

    config = CameraConfig(
        image_width=cfg.get("image_width", 640),
        image_height=cfg.get("image_height", 480),
        tag_size_m=cfg["tag_size_m"],
        fx=cfg.get("fx", 0.0),
        fy=cfg.get("fy", 0.0),
        cx=cfg.get("cx", 0.0),
        cy=cfg.get("cy", 0.0),
    )

    offsets = {
        "camera_to_screen_x_cm": cfg.get("camera_to_screen_x_cm", 0.0),
        "camera_to_screen_y_cm": cfg.get("camera_to_screen_y_cm", 20.0),
        "tag_to_eye_y_cm":       cfg.get("tag_to_eye_y_cm", 10.0),
        "tag_to_eye_z_cm":       cfg.get("tag_to_eye_z_cm", 2.0),
    }

    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        await websocket.send_json({"error": "Cannot open webcam"})
        await websocket.close()
        return

    try:
        while True:
            ret, frame = cap.read()
            if not ret:
                await asyncio.sleep(0.033)
                continue

            pose = detect_pose(frame, config)

            if pose.detected:
                eye = apply_calibration_offsets(
                    tx=pose.tx, ty=pose.ty, tz=pose.tz,
                    **offsets,
                )
                payload = {
                    "eye_x": eye["eye_x"],
                    "eye_y": eye["eye_y"],
                    "eye_z": eye["eye_z"],
                    "detected": True,
                }
            else:
                payload = {"detected": False}

            await websocket.send_json(payload)
            await asyncio.sleep(0.033)   # ~30 fps

    except WebSocketDisconnect:
        pass
    finally:
        cap.release()
```

**Step 2: Start the server**

```bash
cd backend && source .venv/bin/activate
uvicorn main:app --reload --port 8000
```

Expected output: `Uvicorn running on http://127.0.0.1:8000`

**Step 3: Smoke test via browser console**

Open the Vite dev server in browser, open DevTools console, and run:

```javascript
const ws = new WebSocket('ws://localhost:8000/ws');
ws.onopen = () => ws.send(JSON.stringify({ tag_size_m: 0.089 }));
ws.onmessage = (e) => console.log(JSON.parse(e.data));
```

Expected: a stream of `{detected: false}` messages (or detected pose if tag is visible).

**Step 4: Commit**

```bash
git add backend/main.py
git commit -m "feat: add fastapi websocket server for apriltag pose streaming"
```

---

## Task 4: Frontend — useAprilTagTracking.js hook

**Files:**
- Create: `src/hooks/useAprilTagTracking.js`

**Step 1: Write the hook**

`src/hooks/useAprilTagTracking.js`:

```javascript
import { useEffect, useState, useRef, useCallback } from "react";

const WS_URL = "ws://localhost:8000/ws";

const HOLD_MS = 200;    // hold last known pose this long after losing tag
const LERP_MS = 500;    // lerp to center over this duration after hold expires

export function useAprilTagTracking(calibration) {
  const [pose, setPose] = useState({ x: 0, y: 0, z: 60 });
  const [connected, setConnected] = useState(false);
  const [detected, setDetected] = useState(false);

  const lastPoseRef = useRef({ x: 0, y: 0, z: 60 });
  const lostAtRef = useRef(null);
  const wsRef = useRef(null);

  // Reconnection loop
  useEffect(() => {
    let ws;
    let reconnectTimer;
    let alive = true;

    function connect() {
      if (!alive) return;
      ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        ws.send(JSON.stringify(calibration));
      };

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);

        if (data.detected) {
          lostAtRef.current = null;
          setDetected(true);

          // eye_x, eye_y, eye_z are in cm relative to screen center
          // x and y are normalized by dividing by screen half-dimensions
          // z is raw cm — Scene uses scale slider to tune cm → scene units
          const newPose = {
            x: data.eye_x,
            y: data.eye_y,
            z: data.eye_z,
          };
          lastPoseRef.current = newPose;
          setPose(newPose);
        } else {
          if (!lostAtRef.current) lostAtRef.current = Date.now();
          setDetected(false);

          const elapsed = Date.now() - lostAtRef.current;

          if (elapsed < HOLD_MS) {
            // Hold last known pose
            setPose(lastPoseRef.current);
          } else {
            // Lerp toward center
            const t = Math.min((elapsed - HOLD_MS) / LERP_MS, 1);
            const p = lastPoseRef.current;
            setPose({
              x: p.x * (1 - t),
              y: p.y * (1 - t),
              z: p.z + (60 - p.z) * t,   // lerp z toward 60cm default
            });
          }
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (alive) reconnectTimer = setTimeout(connect, 2000);
      };

      ws.onerror = () => ws.close();
    }

    connect();
    return () => {
      alive = false;
      clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []); // intentionally no calibration dep — reconnect only on mount

  // Send updated calibration without reconnecting
  const updateCalibration = useCallback((newCal) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(newCal));
    }
  }, []);

  return { pose, connected, detected, updateCalibration };
}
```

**Step 2: Verify the hook builds (no TypeScript, just ESLint)**

```bash
npm run lint
```

Expected: no errors in the new file.

**Step 3: Commit**

```bash
git add src/hooks/useAprilTagTracking.js
git commit -m "feat: add useAprilTagTracking websocket hook with hold/lerp fallback"
```

---

## Task 5: Frontend — CalibrationWizard.jsx

**Files:**
- Create: `src/components/CalibrationWizard.jsx`

This is a 3-step modal overlay. Step 1 collects physical measurements. Step 2 captures 3 known-distance detections to derive `fx`. Step 3 shows a live distance readout for verification.

**Step 1: Write CalibrationWizard.jsx**

`src/components/CalibrationWizard.jsx`:

```jsx
import React, { useState, useEffect, useRef } from "react";

const STORAGE_KEY = "apriltag_calibration";

const DEFAULTS = {
  tag_size_mm: 89,
  screen_width_cm: 60,
  screen_height_cm: 34,
  camera_to_screen_y_cm: 20,
  camera_to_screen_x_cm: 0,
  tag_to_eye_y_cm: 10,
  tag_to_eye_z_cm: 2,
  fx: 0,   // 0 = use default estimate until Step 2 completes
  fy: 0,
};

export function loadCalibration() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? { ...DEFAULTS, ...JSON.parse(stored) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

function saveCalibration(cal) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cal));
}

// Converts calibration values to the shape the backend expects
export function toBackendConfig(cal) {
  return {
    tag_size_m: cal.tag_size_mm / 1000,
    fx: cal.fx,
    fy: cal.fy || cal.fx,
    camera_to_screen_x_cm: cal.camera_to_screen_x_cm,
    camera_to_screen_y_cm: cal.camera_to_screen_y_cm,
    tag_to_eye_y_cm: cal.tag_to_eye_y_cm,
    tag_to_eye_z_cm: cal.tag_to_eye_z_cm,
  };
}

const inputStyle = {
  background: "rgba(255,255,255,0.1)",
  border: "1px solid rgba(255,255,255,0.2)",
  borderRadius: 6,
  color: "#fff",
  padding: "0.4rem 0.6rem",
  width: 90,
  fontSize: "0.95rem",
};

const labelStyle = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "1rem",
  padding: "0.3rem 0",
  fontSize: "0.9rem",
  color: "#ccc",
};

function Field({ label, hint, value, onChange, unit }) {
  return (
    <div style={labelStyle}>
      <span>{label} <span style={{ fontSize: "0.75rem", color: "#888" }}>{hint}</span></span>
      <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <input
          type="number"
          style={inputStyle}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <span style={{ color: "#888", fontSize: "0.8rem" }}>{unit}</span>
      </span>
    </div>
  );
}

const CAPTURE_DISTANCES = [30, 60, 90];

export default function CalibrationWizard({ onComplete, wsConnected, liveDistance }) {
  const [step, setStep] = useState(1);
  const [cal, setCal] = useState(loadCalibration);
  const [captures, setCaptures] = useState([]);   // [{distance_cm, pixel_width}]

  function set(key, val) {
    setCal((c) => ({ ...c, [key]: val }));
  }

  function handleCapture(distanceCm) {
    // liveDistance is the raw tz from the backend in cm, before calibration offsets.
    // We use the ratio: px_width ≈ fx * tag_size_m / tz_m
    // But we can solve fx from known distance instead.
    // Parent passes liveRawTz for this purpose.
    // fx = (tag_size_mm/10) * distanceCm / ... 
    // Actually we need pixel width. The backend could send it, but simplest is:
    // px_width = fx * (tag_size_m / tz_m), so we need to expose px_width from backend.
    // For now, use distance only — ask user to confirm the readout matches.
    setCaptures((c) => [...c, { distance_cm: distanceCm, measured_tz: liveDistance }]);
  }

  function computeFx() {
    if (captures.length < 2) return 0;
    // fx = (image_width / 2) / tan(fov/2), but we can solve from captures:
    // pixel_width = fx * tag_size_m / tz_m  →  fx = pixel_width * tz_m / tag_size_m
    // Without pixel_width from backend, use the ratio of expected vs measured distance:
    // Scale correction: fx_corrected = fx_default * (measured_tz / known_distance)
    // Use median ratio across captures
    const tag_size_m = cal.tag_size_mm / 1000;
    const ratios = captures.map(({ distance_cm, measured_tz }) =>
      measured_tz / distance_cm
    );
    const median = ratios.sort((a, b) => a - b)[Math.floor(ratios.length / 2)];
    // Default fx = (640/2) / tan(35°) ≈ 457
    const fx_default = (640 / 2) / Math.tan(Math.PI * 35 / 180);
    // Measured distance = tz (already in cm from solvePnP using fx_default)
    // If measured is off by factor `median`, correct fx accordingly
    return Math.round(fx_default / median);
  }

  function handleStep2Complete() {
    const fx = computeFx();
    if (fx > 100) {
      setCal((c) => ({ ...c, fx, fy: fx }));
    }
    setStep(3);
  }

  function handleFinish() {
    const final = { ...cal };
    saveCalibration(final);
    onComplete(final);
  }

  const overlayStyle = {
    position: "fixed", inset: 0,
    background: "rgba(0,0,0,0.85)",
    display: "flex", alignItems: "center", justifyContent: "center",
    zIndex: 1000,
    backdropFilter: "blur(4px)",
  };

  const boxStyle = {
    background: "#1e1e1e",
    border: "1px solid rgba(255,255,255,0.15)",
    borderRadius: 12,
    padding: "2rem",
    width: 420,
    color: "#eee",
  };

  const btnStyle = {
    padding: "0.5rem 1.4rem",
    borderRadius: 8,
    border: "none",
    cursor: "pointer",
    fontSize: "0.95rem",
    fontWeight: 600,
  };

  return (
    <div style={overlayStyle}>
      <div style={boxStyle}>
        <div style={{ marginBottom: "1.2rem" }}>
          <span style={{ fontSize: "0.8rem", color: "#888" }}>
            Step {step} of 3
          </span>
          <h2 style={{ margin: "0.3rem 0 0", fontSize: "1.2rem" }}>
            {step === 1 && "Physical Measurements"}
            {step === 2 && "Camera Calibration"}
            {step === 3 && "Verify Distance"}
          </h2>
        </div>

        {step === 1 && (
          <>
            <p style={{ color: "#aaa", fontSize: "0.85rem", marginBottom: "1rem" }}>
              Measure with a ruler. These values are saved and reused between sessions.
            </p>
            <Field label="Printed tag size" hint="(square side)" value={cal.tag_size_mm} onChange={(v) => set("tag_size_mm", v)} unit="mm" />
            <Field label="Screen width" hint="(ruler)" value={cal.screen_width_cm} onChange={(v) => set("screen_width_cm", v)} unit="cm" />
            <Field label="Screen height" hint="(ruler)" value={cal.screen_height_cm} onChange={(v) => set("screen_height_cm", v)} unit="cm" />
            <Field label="Camera → screen center" hint="(vertical, ruler)" value={cal.camera_to_screen_y_cm} onChange={(v) => set("camera_to_screen_y_cm", v)} unit="cm" />
            <Field label="Camera → screen center" hint="(horizontal offset)" value={cal.camera_to_screen_x_cm} onChange={(v) => set("camera_to_screen_x_cm", v)} unit="cm" />
            <Field label="Tag → eye level" hint="(vertical, ruler)" value={cal.tag_to_eye_y_cm} onChange={(v) => set("tag_to_eye_y_cm", v)} unit="cm" />
            <Field label="Tag → eye depth" hint="(forehead to eye plane)" value={cal.tag_to_eye_z_cm} onChange={(v) => set("tag_to_eye_z_cm", v)} unit="cm" />
            <div style={{ marginTop: "1.5rem", textAlign: "right" }}>
              <button style={{ ...btnStyle, background: "#3a8ef6", color: "#fff" }} onClick={() => setStep(2)}>
                Next →
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <p style={{ color: "#aaa", fontSize: "0.85rem", marginBottom: "1rem" }}>
              Hold the tag flat, facing the camera, at each distance. Press Capture.
              Backend must be running and tag must be visible.
            </p>
            {!wsConnected && (
              <p style={{ color: "#f87", fontSize: "0.85rem" }}>
                ⚠ Backend not connected. Start the Python server first.
              </p>
            )}
            {CAPTURE_DISTANCES.map((d) => {
              const done = captures.find((c) => c.distance_cm === d);
              return (
                <div key={d} style={{ ...labelStyle, borderBottom: "1px solid rgba(255,255,255,0.06)", paddingBottom: "0.5rem", marginBottom: "0.5rem" }}>
                  <span>Hold at exactly <strong>{d} cm</strong></span>
                  {done ? (
                    <span style={{ color: "#6f6" }}>✓ {done.measured_tz.toFixed(1)} cm</span>
                  ) : (
                    <button
                      style={{ ...btnStyle, background: "rgba(255,255,255,0.12)", color: "#fff", padding: "0.3rem 0.9rem" }}
                      onClick={() => handleCapture(d)}
                      disabled={!wsConnected || liveDistance == null}
                    >
                      Capture
                    </button>
                  )}
                </div>
              );
            })}
            <p style={{ fontSize: "0.75rem", color: "#888", marginTop: "0.5rem" }}>
              Live tz: {liveDistance != null ? `${liveDistance.toFixed(1)} cm` : "—"}
            </p>
            <div style={{ marginTop: "1.5rem", display: "flex", justifyContent: "space-between" }}>
              <button style={{ ...btnStyle, background: "rgba(255,255,255,0.08)", color: "#aaa" }} onClick={() => setStep(1)}>
                ← Back
              </button>
              <button
                style={{ ...btnStyle, background: captures.length >= 2 ? "#3a8ef6" : "#333", color: captures.length >= 2 ? "#fff" : "#666" }}
                disabled={captures.length < 2}
                onClick={handleStep2Complete}
              >
                Next →
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <p style={{ color: "#aaa", fontSize: "0.85rem", marginBottom: "1.2rem" }}>
              Stand at your normal playing distance. Measure it with a tape.
              The readout below should match.
            </p>
            <div style={{ textAlign: "center", padding: "1.5rem 0", fontSize: "2.5rem", fontWeight: 700, color: liveDistance ? "#6f6" : "#888" }}>
              {liveDistance != null ? `${liveDistance.toFixed(1)} cm` : "No tag detected"}
            </div>
            <p style={{ textAlign: "center", color: "#888", fontSize: "0.8rem" }}>
              fx computed: {cal.fx > 0 ? cal.fx : "using default estimate"}
            </p>
            <div style={{ marginTop: "1.5rem", display: "flex", justifyContent: "space-between" }}>
              <button style={{ ...btnStyle, background: "rgba(255,255,255,0.08)", color: "#aaa" }} onClick={() => { setCaptures([]); setStep(2); }}>
                ← Redo calibration
              </button>
              <button style={{ ...btnStyle, background: "#3a8ef6", color: "#fff" }} onClick={handleFinish}>
                Done ✓
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
```

**Step 2: Verify lint passes**

```bash
npm run lint
```

**Step 3: Commit**

```bash
git add src/components/CalibrationWizard.jsx
git commit -m "feat: add CalibrationWizard 3-step guided setup component"
```

---

## Task 6: Frontend — Wire up App.jsx

**Files:**
- Modify: `src/App.jsx`

**Step 1: Update App.jsx**

Replace the existing `App.jsx` with:

```jsx
import React, { useRef, useState } from "react";
import VideoFeed from "./components/VideoFeed";
import Scene from "./components/Scene";
import CalibrationWizard, { loadCalibration, toBackendConfig } from "./components/CalibrationWizard";
import { useAprilTagTracking } from "./hooks/useAprilTagTracking";

export default function App() {
  const [calibration, setCalibration] = useState(loadCalibration);
  const [showCalibration, setShowCalibration] = useState(false);

  const { pose: rawPose, connected, detected, updateCalibration } = useAprilTagTracking(
    toBackendConfig(calibration)
  );

  // Calibration offset (recenter)
  const [zeroPose, setZeroPose] = useState({ x: 0, y: 0, z: 0 });
  const [scale, setScale] = useState(0.1);          // cm → scene units
  const [depthBase, setDepthBase] = useState(3);
  const [cameraHeight, setCameraHeight] = useState(0);

  const pose = {
    x: (rawPose.x - zeroPose.x) * scale,
    y: (rawPose.y - zeroPose.y) * scale,
    z: depthBase + (rawPose.z - (zeroPose.z || 60)) * -0.05,  // further = smaller z
  };

  function handleRecenter() {
    setZeroPose(rawPose);
  }

  function handleCalibrationComplete(newCal) {
    setCalibration(newCal);
    updateCalibration(toBackendConfig(newCal));
    setShowCalibration(false);
  }

  return (
    <div style={{ textAlign: "center", color: "#eee", background: "#181818", minHeight: "100vh" }}>
      {showCalibration && (
        <CalibrationWizard
          onComplete={handleCalibrationComplete}
          wsConnected={connected}
          liveDistance={rawPose.z}
        />
      )}

      {/* Controls */}
      <div style={{ position: "absolute", top: "1rem", right: "1rem", display: "flex", flexDirection: "column", gap: "0.5rem", zIndex: 10 }}>
        <button onClick={handleRecenter} style={btnStyle}>Recenter</button>
        <button onClick={() => setShowCalibration(true)} style={btnStyle}>Calibrate</button>
        <span style={{ fontSize: "0.75rem", color: connected ? "#6f6" : "#f87" }}>
          {connected ? (detected ? "● Tracking" : "● Connected") : "○ Disconnected"}
        </span>
      </div>

      <Scene pose={pose} scale={scale} depthBase={depthBase} cameraHeight={cameraHeight} />
    </div>
  );
}

const btnStyle = {
  padding: "0.5rem 1rem",
  fontSize: "0.9rem",
  borderRadius: 8,
  border: "none",
  background: "rgba(255,255,255,0.15)",
  color: "#fff",
  cursor: "pointer",
  backdropFilter: "blur(6px)",
};
```

**Step 2: Start both servers and verify no console errors**

Terminal 1:
```bash
cd backend && source .venv/bin/activate && uvicorn main:app --reload --port 8000
```

Terminal 2:
```bash
npm run dev
```

Open browser at `http://localhost:5173`. Expected: scene renders, status indicator shows Connected/Disconnected.

**Step 3: Commit**

```bash
git add src/App.jsx
git commit -m "feat: wire up apriltag tracking hook and calibration wizard in App"
```

---

## Task 7: Backend — expose pixel_width for accurate fx calibration

**Context:** CalibrationWizard Step 2 currently estimates fx from distance ratio, which depends on the default fx estimate. For a proper one-shot calibration, the backend should send the detected tag's pixel width so the wizard can compute `fx = pixel_width * distance_cm / tag_size_cm` directly.

**Files:**
- Modify: `backend/detector.py` — add `pixel_width` to Pose
- Modify: `backend/main.py` — include `pixel_width` in payload
- Modify: `src/components/CalibrationWizard.jsx` — use `pixel_width` in Step 2

**Step 1: Update Pose dataclass**

In `backend/detector.py`, add `pixel_width_px: float = 0.0` to `Pose` and compute it in `detect_pose`:

```python
# After img_pts = tag.corners.astype(np.float64)
# Width = average of top and bottom edge lengths
top_edge = np.linalg.norm(img_pts[2] - img_pts[3])
bot_edge = np.linalg.norm(img_pts[1] - img_pts[0])
pixel_width = float((top_edge + bot_edge) / 2)
```

Then include in the returned `Pose`:
```python
return Pose(tx=tx, ty=ty, tz=tz, detected=True, pixel_width_px=pixel_width)
```

**Step 2: Add pixel_width to WebSocket payload in main.py**

```python
payload = {
    "eye_x": eye["eye_x"],
    "eye_y": eye["eye_y"],
    "eye_z": eye["eye_z"],
    "detected": True,
    "pixel_width": pose.pixel_width_px,
}
```

**Step 3: Update CalibrationWizard to use pixel_width**

`handleCapture` in CalibrationWizard receives `livePixelWidth` prop (alongside `liveDistance`).

In `computeFx`:
```javascript
function computeFx() {
  if (captures.length < 1) return 0;
  const tag_size_cm = cal.tag_size_mm / 10;
  const fxValues = captures.map(({ distance_cm, pixel_width }) =>
    pixel_width * distance_cm / tag_size_cm
  );
  // Median
  const sorted = [...fxValues].sort((a, b) => a - b);
  return Math.round(sorted[Math.floor(sorted.length / 2)]);
}
```

**Step 4: Commit**

```bash
git add backend/detector.py backend/main.py src/components/CalibrationWizard.jsx
git commit -m "feat: expose pixel_width for accurate focal length calibration"
```

---

## Task 8: Integration test and tuning

**Goal:** Confirm the full end-to-end pipeline produces a convincing diorama effect.

**Step 1: Run the full calibration wizard**
- Start backend and frontend
- Click "Calibrate"
- Enter physical measurements from actual ruler measurements
- Complete Step 2 (3 captures at 30/60/90cm)
- Verify Step 3 readout matches a tape measure at your normal playing distance

**Step 2: Tune the scale slider**
The `scale` value in App.jsx converts cm offsets to Three.js units. Start at `0.1` (1cm = 0.1 scene units). Move your head 10cm left — the scene should shift noticeably. Tune until parallax feels natural.

**Step 3: Verify the diorama effect**
- Move head left/right — foreground objects should shift more than background
- Move head closer — depth perspective should widen
- Move head back — depth perspective should narrow
- The effect should feel like looking through a physical window

**Step 4: Check occlusion fallback**
- Cover the tag with your hand
- Verify: pose holds for ~200ms, then lerps to center over ~500ms
- Uncover tag — tracking should resume immediately

**Step 5: Commit any tuning changes**

```bash
git add src/App.jsx
git commit -m "chore: tune default scale and depth mapping for diorama effect"
```

---

## Summary of new files

| File | Purpose |
|---|---|
| `backend/requirements.txt` | Python dependencies |
| `backend/detector.py` | AprilTag detection + solvePnP + coord mapping |
| `backend/main.py` | FastAPI WebSocket server |
| `backend/tests/test_detector.py` | Unit tests for coordinate math |
| `src/hooks/useAprilTagTracking.js` | WebSocket hook with reconnect + hold/lerp |
| `src/components/CalibrationWizard.jsx` | 3-step guided calibration UI |
| `src/App.jsx` | Updated to use new hook + calibration |

`src/hooks/useFaceTracking.js`, `src/components/Scene.jsx` — untouched.

---

## Running the project

```bash
# Terminal 1 — backend
cd backend && source .venv/bin/activate
uvicorn main:app --reload --port 8000

# Terminal 2 — frontend
npm run dev
```

Open `http://localhost:5173`. Click Calibrate on first run.
