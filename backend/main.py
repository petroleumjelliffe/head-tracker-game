import asyncio
import json
import subprocess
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

    live = {
        "config": CameraConfig(
            image_width=cfg.get("image_width", 640),
            image_height=cfg.get("image_height", 480),
            tag_size_m=cfg.get("tag_size_m", 0.089),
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
    }

    cap = cv2.VideoCapture(cfg.get("camera_index", 0))
    if not cap.isOpened():
        await websocket.send_json({"error": "Cannot open webcam"})
        await websocket.close()
        return

    async def receive_config_updates():
        try:
            while True:
                text = await websocket.receive_text()
                upd = json.loads(text)
                live["config"] = CameraConfig(
                    image_width=upd.get("image_width", 640),
                    image_height=upd.get("image_height", 480),
                    tag_size_m=upd.get("tag_size_m", 0.089),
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
        except Exception:
            pass

    recv_task = asyncio.create_task(receive_config_updates())

    try:
        while True:
            ret, frame = cap.read()
            if not ret:
                await asyncio.sleep(0.033)
                continue

            pose = detect_pose(frame, live["config"])

            if pose.detected:
                eye = apply_calibration_offsets(
                    tx=pose.tx, ty=pose.ty, tz=pose.tz,
                    **live["offsets"],
                )
                payload = {
                    "eye_x": eye["eye_x"],
                    "eye_y": eye["eye_y"],
                    "eye_z": eye["eye_z"],
                    "detected": True,
                    "pixel_width": pose.pixel_width_px,
                }
            else:
                payload = {"detected": False}

            await websocket.send_json(payload)
            await asyncio.sleep(0.033)

    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        recv_task.cancel()
        cap.release()
