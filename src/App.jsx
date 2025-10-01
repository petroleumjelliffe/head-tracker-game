import React, { useRef, useState } from "react";
import VideoFeed from "./components/VideoFeed";
import { useFaceTracking } from "./hooks/useFaceTracking";
import Scene from "./components/Scene";

export default function App() {
  const videoRef = useRef(null);
  const rawPose = useFaceTracking(videoRef);

  // Calibration + sensitivity settings
  const [zeroPose, setZeroPose] = useState({ x: 0, y: 0, z: 1 });
  const [scale, setScale] = useState(6);
  const [depthBase, setDepthBase] = useState(3);
  const [smoothing, setSmoothing] = useState(0.15);
  const [cameraHeight, setCameraHeight] = useState(0);


  // Apply calibration offset
  const pose = {
    x: rawPose.x - zeroPose.x,
    y: rawPose.y - zeroPose.y,
    z: rawPose.z / zeroPose.z,
  };

  const handleRecenter = () => {
    setZeroPose(rawPose);
  };

  return (
    <div style={{ textAlign: "center", color: "#eee", background: "#181818", minHeight: "100vh", padding: "1rem" }}>
      <h2>Head-Tracked 3D Scene</h2>

      {/* Controls */}
      <div style={{ margin: "1rem auto", width: "400px", textAlign: "left", background: "#222", padding: "1rem", borderRadius: "8px" }}>
        <h4>🎮 Calibration & Settings</h4>

        <button onClick={handleRecenter} style={{ marginBottom: "1rem" }}>
          Recenter Head
        </button>

        <div>
          <label>Sensitivity (scale): {scale.toFixed(1)}</label>
          <input
            type="range"
            min="1"
            max="15"
            step="0.5"
            value={scale}
            onChange={(e) => setScale(parseFloat(e.target.value))}
          />
        </div>

        <div>
          <label>Depth Base (z): {depthBase.toFixed(1)}</label>
          <input
            type="range"
            min="1"
            max="10"
            step="0.5"
            value={depthBase}
            onChange={(e) => setDepthBase(parseFloat(e.target.value))}
          />
        </div>

        <div>
          <label>Smoothing: {smoothing.toFixed(2)}</label>
          <input
            type="range"
            min="0.05"
            max="0.5"
            step="0.05"
            value={smoothing}
            onChange={(e) => setSmoothing(parseFloat(e.target.value))}
          />
        </div>
        <div>
          <label>Camera Height (Y offset): {cameraHeight.toFixed(1)}</label>
          <input
            type="range"
            min="-2"
            max="5"
            step="0.1"
            value={cameraHeight}
            onChange={(e) => setCameraHeight(parseFloat(e.target.value))}
          />
        </div>


        <div style={{ fontSize: "0.9rem", marginTop: "1rem" }}>
          <strong>Pose:</strong> X: {pose.x.toFixed(3)} | Y: {pose.y.toFixed(3)} | Z: {pose.z.toFixed(3)}
        </div>
      </div>

      {/* Scene + Video */}
      <div style={{ display: "flex", justifyContent: "center", gap: "2rem" }}>
        <div>
          <VideoFeed ref={videoRef} />
        </div>

        <div style={{ width: "640px" }}>
          <Scene pose={pose} scale={scale} depthBase={depthBase} cameraHeight={cameraHeight} />
        </div>
      </div>
    </div>
  );
}
