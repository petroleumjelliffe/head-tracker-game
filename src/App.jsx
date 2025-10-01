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



      {/* Scene + Video */}
      <div style={{ display: "flex", justifyContent: "center", gap: "2rem" }}>
        <div style={{ display: "none" }}>
          <VideoFeed ref={videoRef} />
        </div>

              {/* Recenter button */}
      <button
        onClick={handleRecenter}
        style={{
          position: "absolute",
          top: "1rem",
          right: "1rem",
          padding: "0.5rem 1rem",
          fontSize: "1rem",
          borderRadius: "8px",
          border: "none",
          background: "rgba(255,255,255,0.15)",
          color: "#fff",
          cursor: "pointer",
          backdropFilter: "blur(6px)",
          transition: "background 0.2s",
        }}
        onMouseEnter={(e) => (e.target.style.background = "rgba(255,255,255,0.25)")}
        onMouseLeave={(e) => (e.target.style.background = "rgba(255,255,255,0.15)")}
      >
        Recenter Head
      </button>


        {/* 3D scene */}
        <Scene pose={pose} scale={scale} depthBase={depthBase} cameraHeight={cameraHeight} />

        
      </div>
    </div>
  );
}
