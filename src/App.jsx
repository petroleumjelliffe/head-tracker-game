import React, { useRef } from "react";
import VideoFeed from "./components/VideoFeed";
import { useFaceTracking } from "./hooks/useFaceTracking";


function App() {
    const videoRef = useRef(null);
  const pose = useFaceTracking(videoRef);

  return (
    <div style={{ textAlign: "center" }}>
      <h2>Head Tracker Debug</h2>
      <VideoFeed ref={videoRef} />

      <div style={{ marginTop: "1rem" }}>
        <p><strong>X:</strong> {pose.x.toFixed(3)}</p>
        <p><strong>Y:</strong> {pose.y.toFixed(3)}</p>
        <p><strong>Z:</strong> {pose.z.toFixed(3)}</p>
      </div>
    </div>
  );
}

export default App;