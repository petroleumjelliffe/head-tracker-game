import { useEffect, useState, useRef, useCallback } from "react";

const WS_URL = "ws://localhost:8000/ws";

const HOLD_MS = 1500;
const LERP_MS = 1000;

export function useAprilTagTracking(calibration, cameraIndex = 0) {
  const [pose, setPose] = useState({ x: 0, y: 0, z: 60 });
  const [connected, setConnected] = useState(false);
  const [detected, setDetected] = useState(false);
  const [livePixelWidth, setLivePixelWidth] = useState(null);
  const [tagRotation, setTagRotation] = useState({ pitch: 0, yaw: 0, roll: 0 });
  const [tagsUsed, setTagsUsed] = useState(0);
  const [tagCorners, setTagCorners] = useState([]);
  const [imageSize, setImageSize] = useState({ width: 640, height: 480 });
  const [cameraFx, setCameraFx] = useState(null);

  const lastPoseRef = useRef({ x: 0, y: 0, z: 60 });
  const lostAtRef = useRef(null);
  const wsRef = useRef(null);
  const calibrationRef = useRef(calibration);
  const cameraIndexRef = useRef(cameraIndex);

  // Keep refs in sync without triggering reconnect for calibration changes
  useEffect(() => {
    calibrationRef.current = calibration;
  }, [calibration]);

  useEffect(() => {
    cameraIndexRef.current = cameraIndex;
  }, [cameraIndex]);

  // Reconnect when cameraIndex changes so the backend opens the right device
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
        ws.send(JSON.stringify({ ...calibrationRef.current, camera_index: cameraIndexRef.current }));
      };

      ws.onmessage = (event) => {
        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }

        if (data.detected) {
          lostAtRef.current = null;
          setDetected(true);
          if (data.pixel_width  != null) setLivePixelWidth(data.pixel_width);
          if (data.tags_used   != null) setTagsUsed(data.tags_used);
          if (data.tag_corners != null) setTagCorners(data.tag_corners);
          if (data.image_width != null) setImageSize({ width: data.image_width, height: data.image_height });
          if (data.camera_fx   != null) setCameraFx(data.camera_fx);
          setTagRotation({
            pitch: data.tag_pitch_deg ?? 0,
            yaw: data.tag_yaw_deg ?? 0,
            roll: data.tag_roll_deg ?? 0,
          });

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
          setTagCorners([]);

          const elapsed = Date.now() - lostAtRef.current;

          if (elapsed < HOLD_MS) {
            setPose(lastPoseRef.current);
          } else {
            const t = Math.min((elapsed - HOLD_MS) / LERP_MS, 1);
            const p = lastPoseRef.current;
            setPose({
              x: p.x * (1 - t),
              y: p.y * (1 - t),
              z: p.z + (60 - p.z) * t,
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
  }, [cameraIndex]);

  const updateCalibration = useCallback((newCal) => {
    calibrationRef.current = newCal;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ ...newCal, camera_index: cameraIndexRef.current }));
    }
  }, []);

  return { pose, connected, detected, livePixelWidth, tagRotation, tagsUsed, tagCorners, imageSize, cameraFx, updateCalibration };
}
