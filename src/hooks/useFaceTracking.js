import { useEffect, useState } from "react";
import { FaceMesh } from "@mediapipe/face_mesh";
import { Camera } from "@mediapipe/camera_utils";

export function useFaceTracking(videoRef) {
  const [pose, setPose] = useState({ x: 0, y: 0, z: 0 });

  useEffect(() => {
    if (!videoRef.current) return;

    // Initialize FaceMesh
    const faceMesh = new FaceMesh({
      locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`,
    });

    faceMesh.setOptions({
      maxNumFaces: 1,
      refineLandmarks: true, // improves eye/nose accuracy
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });

    faceMesh.onResults((results) => {
      if (!results.multiFaceLandmarks?.length) return;

      const landmarks = results.multiFaceLandmarks[0];
      // Example points:
      const nose = landmarks[1]; // Nose tip
      const leftEye = landmarks[33];
      const rightEye = landmarks[263];

      // Compute approximate head position (centered around 0)
      const x = nose.x - 0.5;
      const y = nose.y - 0.5;
      const eyeDist = Math.abs(leftEye.x - rightEye.x);
      const z = 1 / eyeDist; // rough inverse of distance

      setPose({ x, y, z });
    });

    const camera = new Camera(videoRef.current, {
      onFrame: async () => {
        await faceMesh.send({ image: videoRef.current });
      },
      width: 640,
      height: 480,
    });

    camera.start();

    return () => {
      camera.stop();
    };
  }, [videoRef]);

  return pose;
}
