import React, { useRef } from "react";
import VideoFeed from "./components/VideoFeed";
import { useFaceTracking } from "./hooks/useFaceTracking";
import Scene from "./components/Scene";

function App() {
  const videoRef = useRef(null);
  const pose = useFaceTracking(videoRef);

  return (
    <div style={{ textAlign: "center" }}>
      <h2>Head-Tracked 3D Scene</h2>

      <div style={{ display: "flex", justifyContent: "center", gap: "1rem" }}>
        {/* Webcam on left */}
        <div>
          <VideoFeed ref={videoRef} />
          <div style={{ fontSize: "0.8rem", marginTop: "0.5rem" }}>
            X: {pose.x.toFixed(3)} | Y: {pose.y.toFixed(3)} | Z: {pose.z.toFixed(3)}
          </div>
        </div>

        {/* 3D scene on right */}
        <div style={{ width: "640px" }}>
          <Scene pose={pose} />
        </div>
      </div>
    </div>
  );
}

export default App;