import { useEffect, useState, useRef } from "react";
import { FaceMesh } from "@mediapipe/face_mesh";
import { Camera } from "@mediapipe/camera_utils";
import { smoothPose, applyDeadzone } from "../utils/smoothing";


export function useFaceTracking(videoRef) {
  const [pose, setPose] = useState({ x: 0, y: 0, z: 0 });
  const prevPoseRef = useRef(null);

  useEffect(() => {
    if (!videoRef.current) return;

    const faceMesh = new FaceMesh({
      locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`,
    });

    faceMesh.setOptions({
      maxNumFaces: 1,
      refineLandmarks: true,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.6,
    });

    faceMesh.onResults((results) => {
      if (!results.multiFaceLandmarks?.length) return;

      const landmarks = results.multiFaceLandmarks[0];
      const nose = landmarks[1];
      const leftEye = landmarks[33];
      const rightEye = landmarks[263];

// Midpoint between eyes
const eyeCenterX = (leftEye.x + rightEye.x) / 2;
const eyeCenterY = (leftEye.y + rightEye.y) / 2;

// Compute normalized screen offset of eye center
const noseInfluence = 0.2; // tweak between 0 (none) and 1 (full)
const x = (eyeCenterX - 0.5) * (1 - noseInfluence) + (nose.x - 0.5) * noseInfluence;
const y = eyeCenterY - 0.5 +8;

// Depth still from eye separation
const eyeDist = Math.abs(leftEye.x - rightEye.x);
const z = 1 / (eyeDist || 1);


      // filter small noise
      let filtered = applyDeadzone({ x, y, z }, [0.01, .05, 0.01]);

      // smooth transitions
      const smoothed = smoothPose(prevPoseRef.current, filtered, 0.15);
      prevPoseRef.current = smoothed;

      setPose(smoothed);
    });

    // ✅ Safari-safe Camera setup
    let camera;

    try {
      camera = new Camera(videoRef.current, {
        onFrame: async () => {
          if (videoRef.current?.readyState >= 2) {
            // Safari requires checking readyState before sending
            await faceMesh.send({ image: videoRef.current });
          }
        },
        width: 640,
        height: 480,
      });

      camera.start();
    } catch (err) {
      console.error("Error initializing MediaPipe Camera:", err);
    }

    return () => {
      if (camera) {
        try {
          camera.stop();
        } catch (err) {
          console.warn("Camera stop failed:", err);
        }
      }
    };
  }, [videoRef]); // ✅ only run once

  return pose;
}