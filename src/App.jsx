import React, { useState, useRef, useEffect } from "react";
import Scene from "./components/Scene";
import CalibrationWizard, {
  loadCalibration,
  saveCalibration,
  toBackendConfig,
} from "./components/CalibrationWizard";
import CameraSelector from "./components/CameraSelector";
import { useAprilTagTracking } from "./hooks/useAprilTagTracking";

export default function App() {
  const [calibration, setCalibration] = useState(loadCalibration);
  const [showCalibration, setShowCalibration] = useState(false);
  const [cameraIndex, setCameraIndex] = useState(
    () => Number(localStorage.getItem("camera_index") ?? 0)
  );
  const [showCameraSelector, setShowCameraSelector] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [chessStatus, setChessStatus] = useState(null);
  const [chessResetSignal, setChessResetSignal] = useState(0);

  const { pose: rawPose, poseRef, connected, detected, livePixelWidth, tagRotation, tagsUsed, tagCorners, imageSize, cameraFx, updateCalibration } =
    useAprilTagTracking(toBackendConfig(calibration), cameraIndex, showDebug);

  // rawPose is already in cm from the backend (eye_x, eye_y, eye_z).
  // zeroPose lets Recenter adjust lateral drift without touching depth.
  const [zeroPose, setZeroPose] = useState({ x: 0, y: 0 });
  const zeroRef = useRef(zeroPose);
  useEffect(() => { zeroRef.current = zeroPose; }, [zeroPose]);

  // Throttled copy for UI readouts (debug overlay, calibration distance).
  const eyeCm = {
    x: rawPose.x - zeroPose.x,
    y: rawPose.y - zeroPose.y,
    z: rawPose.z,
  };

  function handleRecenter() {
    setZeroPose({ x: poseRef.current.x, y: poseRef.current.y });
  }

  function handleCalibrationComplete(newCal) {
    setCalibration(newCal);
    updateCalibration(toBackendConfig(newCal));
    setShowCalibration(false);
  }

  // Live-tune a single calibration field: update state, persist, push to backend.
  function patchCalibration(patch) {
    const newCal = { ...calibration, ...patch };
    setCalibration(newCal);
    saveCalibration(newCal);
    updateCalibration(toBackendConfig(newCal));
  }

  return (
    <div
      style={{
        background: "#181818",
        width: "100%",
        height: "100vh",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {showCalibration && (
        <CalibrationWizard
          onComplete={handleCalibrationComplete}
          onPreview={(newCal) => updateCalibration(toBackendConfig(newCal))}
          wsConnected={connected}
          liveDistance={detected ? rawPose.z : null}
          livePixelWidth={livePixelWidth}
        />
      )}

      {showCameraSelector && (
        <CameraSelector
          currentIndex={cameraIndex}
          onSelect={(idx) => { setCameraIndex(idx); localStorage.setItem("camera_index", idx); setShowCameraSelector(false); }}
          onClose={() => setShowCameraSelector(false)}
        />
      )}

      <div
        style={{
          position: "absolute",
          top: "1rem",
          right: "1rem",
          display: "flex",
          flexDirection: "column",
          gap: "0.5rem",
          zIndex: 10,
        }}
      >
        <button onClick={handleRecenter} style={btnStyle}>
          Recenter
        </button>
        <button onClick={() => setChessResetSignal((n) => n + 1)} style={btnStyle}>
          New Game
        </button>
        {chessStatus && (
          <span style={chessStatusStyle(chessStatus)}>
            {chessStatusText(chessStatus)}
          </span>
        )}
        <button onClick={() => setShowCalibration(true)} style={btnStyle}>
          Calibrate
        </button>
        <button onClick={() => setShowCameraSelector(true)} style={btnStyle}>
          Camera {cameraIndex}
        </button>
        <button onClick={() => setShowDebug((v) => !v)} style={btnStyle}>
          {showDebug ? "Hide Debug" : "Show Debug"}
        </button>

        <div style={sliderBoxStyle}>
          <label style={{ fontSize: "0.7rem", color: "#ccc" }}>
            Smoothing β: {calibration.euro_beta.toFixed(3)}
            <span style={{ color: "#888" }}> (higher = snappier)</span>
          </label>
          <input
            type="range"
            min={0}
            max={0.5}
            step={0.005}
            value={calibration.euro_beta}
            onChange={(e) => patchCalibration({ euro_beta: Number(e.target.value) })}
            style={{ width: "100%" }}
          />
        </div>

        <span
          style={{
            fontSize: "0.75rem",
            textAlign: "center",
            color: connected ? (detected ? "#6f6" : "#fa0") : "#f87",
          }}
        >
          {connected
            ? detected
              ? `● ${tagsUsed > 1 ? `${tagsUsed} tags` : "1 tag"}`
              : "● Connected"
            : "○ Disconnected"}
        </span>
      </div>

      <Scene
        eyeRef={poseRef}
        zeroRef={zeroRef}
        screenWidthCm={calibration.screen_width_cm}
        screenHeightCm={calibration.screen_height_cm}
        onChessStatus={setChessStatus}
        chessResetSignal={chessResetSignal}
        debug={
          showDebug
            ? {
                eyeCm,
                screenWidthCm: calibration.screen_width_cm,
                screenHeightCm: calibration.screen_height_cm,
                tagRotation,
                tagCorners,
                imageSize,
                calibratedFx: cameraFx,
              }
            : null
        }
      />
    </div>
  );
}

function chessStatusText(s) {
  const mover = s.turn === "w" ? "White" : "Black";
  if (s.checkmate) return `Checkmate — ${s.turn === "w" ? "Black" : "White"} wins`;
  if (s.stalemate) return "Stalemate — draw";
  if (s.draw) return "Draw";
  return s.inCheck ? `${mover} to move — Check!` : `${mover} to move`;
}

function chessStatusStyle(s) {
  const over = s.gameOver;
  return {
    fontSize: "0.8rem",
    textAlign: "center",
    padding: "0.35rem 0.5rem",
    borderRadius: 8,
    color: over ? "#fff" : s.inCheck ? "#ffd27f" : "#cfd8e3",
    background: over ? "rgba(180,60,60,0.35)" : "rgba(255,255,255,0.12)",
    backdropFilter: "blur(6px)",
  };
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

const sliderBoxStyle = {
  display: "flex",
  flexDirection: "column",
  gap: "0.25rem",
  padding: "0.5rem 0.75rem",
  borderRadius: 8,
  background: "rgba(255,255,255,0.15)",
  backdropFilter: "blur(6px)",
  width: 160,
};
