import { useEffect, useState, useRef, useCallback } from "react";

const WS_URL = "ws://localhost:8000/ws";

const HOLD_MS = 200;
const LERP_MS = 500;

export function useAprilTagTracking(calibration) {
  const [pose, setPose] = useState({ x: 0, y: 0, z: 60 });
  const [connected, setConnected] = useState(false);
  const [detected, setDetected] = useState(false);
  const [livePixelWidth, setLivePixelWidth] = useState(null);

  const lastPoseRef = useRef({ x: 0, y: 0, z: 60 });
  const lostAtRef = useRef(null);
  const wsRef = useRef(null);
  const calibrationRef = useRef(calibration);

  // Keep calibrationRef in sync without triggering reconnect
  useEffect(() => {
    calibrationRef.current = calibration;
  }, [calibration]);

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
        ws.send(JSON.stringify(calibrationRef.current));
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
          if (data.pixel_width != null) setLivePixelWidth(data.pixel_width);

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
  }, []);

  const updateCalibration = useCallback((newCal) => {
    calibrationRef.current = newCal;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(newCal));
    }
  }, []);

  return { pose, connected, detected, livePixelWidth, updateCalibration };
}
