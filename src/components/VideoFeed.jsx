import React, { forwardRef, useEffect } from "react";

const VideoFeed = forwardRef((_, ref) => {
  useEffect(() => {
    let stream;

    async function startCamera() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user", // ✅ front camera on mobile Safari
          },
          audio: false,
        });

        if (ref.current) {
          ref.current.srcObject = stream;

          // Safari fix: must call play() manually in async
          const playPromise = ref.current.play();
          if (playPromise !== undefined) {
            playPromise.catch((err) =>
              console.warn("Autoplay blocked, waiting for user interaction:", err)
            );
          }
        }
      } catch (err) {
        console.error("Error accessing webcam:", err);
      }
    }

    startCamera();

    // ✅ Safari-safe cleanup
    return () => {
      if (stream) {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch (e) {
            console.warn("Track already stopped:", e);
          }
        });
      }
    };
  }, [ref]);

  return (
    <video
      ref={ref}
      style={{
        width: "640px",
        height: "480px",
        transform: "scaleX(-1)", // mirror effect
      }}
      autoPlay
      playsInline
      muted
    />
  );
});

export default VideoFeed;