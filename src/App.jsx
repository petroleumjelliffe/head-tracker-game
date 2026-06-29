import React, { useState } from "react";
import Scene from "./components/Scene";
import CalibrationWizard, {
  loadCalibration,
  toBackendConfig,
} from "./components/CalibrationWizard";
import CameraSelector from "./components/CameraSelector";
import { useAprilTagTracking } from "./hooks/useAprilTagTracking";

export default function App() {
  const [calibration, setCalibration] = useState(loadCalibration);
  const [showCalibration, setShowCalibration] = useState(false);
  const [cameraIndex, setCameraIndex] = useState(0);
  const [showCameraSelector, setShowCameraSelector] = useState(false);

  const { pose: rawPose, connected, detected, livePixelWidth, updateCalibration } =
    useAprilTagTracking(toBackendConfig(calibration), cameraIndex);

  const [zeroPose, setZeroPose] = useState({ x: 0, y: 0, z: 60 });
  const [scale, _setScale] = useState(0.05);
  const [depthBase, _setDepthBase] = useState(3);
  const [cameraHeight, _setCameraHeight] = useState(0);

  const pose = {
    x: (rawPose.x - zeroPose.x) * scale,
    y: (rawPose.y - zeroPose.y) * scale,
    z: depthBase + (rawPose.z - zeroPose.z) * -0.02,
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
          wsConnected={connected}
          liveDistance={detected ? rawPose.z : null}
          livePixelWidth={livePixelWidth}
        />
      )}

      {showCameraSelector && (
        <CameraSelector
          currentIndex={cameraIndex}
          onSelect={(idx) => { setCameraIndex(idx); setShowCameraSelector(false); }}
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
        <button onClick={() => setShowCalibration(true)} style={btnStyle}>
          Calibrate
        </button>
        <button onClick={() => setShowCameraSelector(true)} style={btnStyle}>
          Camera {cameraIndex}
        </button>
        <span
          style={{
            fontSize: "0.75rem",
            textAlign: "center",
            color: connected ? (detected ? "#6f6" : "#fa0") : "#f87",
          }}
        >
          {connected ? (detected ? "● Tracking" : "● Connected") : "○ Disconnected"}
        </span>
      </div>

      <Scene
        pose={pose}
        scale={scale}
        depthBase={depthBase}
        cameraHeight={cameraHeight}
      />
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
