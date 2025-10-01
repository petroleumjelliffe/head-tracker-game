import { useEffect, useRef, useState } from "react";

export default function VideoFeed() {
  const videoRef = useRef(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function startCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });

        if (videoRef.current) {
          videoRef.current.srcObject = stream;

          // Safari requires explicit user interaction or async play
          const playPromise = videoRef.current.play();
          if (playPromise !== undefined) {
            playPromise.catch((err) => {
              console.warn("Safari autoplay issue:", err.message);
              setError("Please click the video to start playback.");
            });
          }
        }
      } catch (err) {
        console.error("Camera access error:", err.name, err.message);
        setError(`Camera error: ${err.name} — ${err.message}`);
      }
    }

    startCamera();

    return () => {
      if (videoRef.current && videoRef.current.srcObject) {
        videoRef.current.srcObject.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  return (
    <div style={{ display: "flex", justifyContent: "center" }}>
      {error && <div style={{ color: "red" }}>{error}</div>}
      <video
        ref={videoRef}
        width="640"
        height="480"
        style={{
          transform: "scaleX(-1)",
          borderRadius: "10px",
          backgroundColor: "black",
        }}
        onClick={() => videoRef.current?.play()} // Fallback: user tap to start
        playsInline // Important for Safari on iOS
        muted // Required for autoplay
      />
    </div>
  );
}
