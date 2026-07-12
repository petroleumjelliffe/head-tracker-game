import asyncio
import json
import math
import subprocess
import time
import cv2
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from bundle import TAG_SIZE_M
from camera import FrameGrabber
from detector import CameraConfig, detect_pose, apply_calibration_offsets
from filters import EyeOneEuro, BETA
from profiling import Profiler

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/cameras")
async def list_cameras():
    """Scan camera indices 0-4 and return which are readable.
    Calling read() here triggers the macOS TCC permission dialog
    (attributed to VS Code when run from its integrated terminal)."""
    sys_names: list[str] = []
    try:
        result = subprocess.run(
            ["system_profiler", "SPCameraDataType", "-json"],
            capture_output=True, text=True, timeout=5,
        )
        data = json.loads(result.stdout)
        sys_names = [c.get("_name", "") for c in data.get("SPCameraDataType", [])]
    except Exception:
        pass

    cameras = []
    name_pos = 0
    for i in range(5):
        cap = cv2.VideoCapture(i)
        if not cap.isOpened():
            cap.release()
            continue
        ret, _ = cap.read()
        cap.release()
        name = sys_names[name_pos] if name_pos < len(sys_names) else f"Camera {i}"
        name_pos += 1
        cameras.append({"index": i, "name": name, "readable": ret})

    return {"cameras": cameras}


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()

    try:
        raw = await websocket.receive_text()
    except WebSocketDisconnect:
        return  # client closed before sending config (React StrictMode double-effect in dev)
    cfg = json.loads(raw)

    grabber = FrameGrabber(cfg.get("camera_index", 0)).start()
    if not grabber.isOpened():
        await websocket.send_json({"error": "Cannot open webcam"})
        await websocket.close()
        return

    # cap.get() returns 0 on macOS before frames are read.  Grab one real frame
    # off the capture thread to learn the true dimensions.
    actual_w, actual_h = 640, 480
    last_fid = 0
    _probe, last_fid = await asyncio.to_thread(grabber.get_latest, 0, 2.0)
    if _probe is not None and _probe.size > 0:
        actual_h, actual_w = _probe.shape[:2]
    print(f"[camera] probe frame size: {actual_w}x{actual_h}")

    live = {
        "config": CameraConfig(
            image_width=actual_w,
            image_height=actual_h,
            tag_size_m=cfg.get("tag_size_m", TAG_SIZE_M),
            fx=cfg.get("fx", 0.0),
            fy=cfg.get("fy", 0.0),
            cx=cfg.get("cx", 0.0),
            cy=cfg.get("cy", 0.0),
        ),
        "offsets": {
            "camera_to_screen_x_cm": cfg.get("camera_to_screen_x_cm", 0.0),
            "camera_to_screen_y_cm": cfg.get("camera_to_screen_y_cm", 20.0),
            "tag_to_eye_y_cm":       cfg.get("tag_to_eye_y_cm", 10.0),
            "tag_to_eye_z_cm":       cfg.get("tag_to_eye_z_cm", 2.0),
        },
        "euro_beta": cfg.get("euro_beta", BETA),
        "send_corners": cfg.get("send_corners", False),
    }

    async def receive_config_updates():
        try:
            while True:
                text = await websocket.receive_text()
                upd = json.loads(text)
                live["config"] = CameraConfig(
                    image_width=actual_w,
                    image_height=actual_h,
                    tag_size_m=upd.get("tag_size_m", TAG_SIZE_M),
                    fx=upd.get("fx", 0.0),
                    fy=upd.get("fy", 0.0),
                    cx=upd.get("cx", 0.0),
                    cy=upd.get("cy", 0.0),
                )
                live["offsets"] = {
                    "camera_to_screen_x_cm": upd.get("camera_to_screen_x_cm", 0.0),
                    "camera_to_screen_y_cm": upd.get("camera_to_screen_y_cm", 20.0),
                    "tag_to_eye_y_cm":       upd.get("tag_to_eye_y_cm", 10.0),
                    "tag_to_eye_z_cm":       upd.get("tag_to_eye_z_cm", 2.0),
                }
                live["euro_beta"] = upd.get("euro_beta", BETA)
                live["send_corners"] = upd.get("send_corners", False)
        except Exception:
            pass

    recv_task = asyncio.create_task(receive_config_updates())

    # One-Euro filter for eye position: speed-adaptive smoothing that keeps
    # latency low on fast head motion while killing jitter when still — a better
    # lag/jitter trade than the old fixed-alpha EMA. Tune via PIPELINE_EURO_*.
    # OUTLIER_Z_CM: if z jumps by more than this in one frame, treat it as a bad
    # detection (solvePnP flip) and hold the previous value rather than chase it
    # (One-Euro would otherwise *speed up* toward the outlier).
    OUTLIER_Z_CM  = 20.0
    eye_filter    = EyeOneEuro()
    last_z: float | None = None

    # Per-stage latency instrumentation (no-op unless PIPELINE_PROFILE is set).
    profiler = Profiler()

    try:
        while True:
            # Block (off the event loop) until a frame newer than the last one
            # we processed is ready.  The grabber drops any intermediate frames,
            # so this always returns the freshest frame and paces the loop to the
            # camera's real frame rate — no fixed sleep, no stale-buffer lag.
            with profiler.stage("wait"):
                frame, last_fid = await asyncio.to_thread(
                    grabber.get_latest, last_fid
                )
            if frame is None:
                break  # camera stopped or timed out

            # Self-correct if probe frame gave wrong dimensions (common on macOS).
            fh, fw = frame.shape[:2]
            cfg = live["config"]
            if fw != cfg.image_width or fh != cfg.image_height:
                actual_w, actual_h = fw, fh
                live["config"] = CameraConfig(
                    image_width=fw, image_height=fh,
                    tag_size_m=cfg.tag_size_m,
                    fx=cfg.fx, fy=cfg.fy,
                )
                print(f"[camera] corrected frame size to {fw}x{fh}")

            # Detection is CPU-heavy; run it in a thread so capture and the
            # event loop keep moving while it works.
            pose = await asyncio.to_thread(detect_pose, frame, live["config"], profiler)

            if pose.detected:
                eye = apply_calibration_offsets(
                    tx=pose.tx, ty=pose.ty, tz=pose.tz,
                    rx=pose.rx, ry=pose.ry, rz=pose.rz,
                    **live["offsets"],
                )

                eye_filter.set_beta(live["euro_beta"])   # live-tunable from frontend
                if last_z is not None and abs(eye["eye_z"] - last_z) > OUTLIER_Z_CM:
                    smoothed = eye_filter.value()   # reject flip: hold last output
                else:
                    smoothed = eye_filter(
                        eye["eye_x"], eye["eye_y"], eye["eye_z"], time.perf_counter()
                    )
                    last_z = smoothed["eye_z"]

                payload = {
                    "eye_x": smoothed["eye_x"],
                    "eye_y": smoothed["eye_y"],
                    "eye_z": smoothed["eye_z"],
                    "detected": True,
                    "pixel_width": pose.pixel_width_px,
                    "tag_pitch_deg": math.degrees(pose.rx),
                    "tag_yaw_deg":   math.degrees(pose.ry),
                    "tag_roll_deg":  math.degrees(pose.rz),
                    "tags_used":     pose.tags_used,
                    # Only ship raw corner arrays when the debug overlay wants them.
                    "tag_corners":   pose.detected_tags if live["send_corners"] else [],
                    "image_width":   live["config"].image_width,
                    "image_height":  live["config"].image_height,
                    "camera_fx":     live["config"].fx,
                }
            else:
                eye_filter.reset()   # reset on loss so re-acquire snaps, no drift-back
                last_z = None
                payload = {"detected": False}

            with profiler.stage("send"):
                await websocket.send_json(payload)
            profiler.mark_frame()

    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        recv_task.cancel()
        grabber.release()
