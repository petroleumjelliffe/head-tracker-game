// src/components/Scene.jsx
import React, { useRef, useEffect } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

function PoseCameraController({ pose }) {
  const { camera } = useThree();
  const poseRef = useRef(pose);

  // keep latest pose without re-rendering
  useEffect(() => {
    poseRef.current = pose;
  }, [pose]);

  useFrame(() => {
    const { x, y, z } = poseRef.current;

    // tune these to taste
    const XY_SCALE = 6;            // horizontal/vertical sensitivity
    const BASE_Z   = 3;            // base distance from scene
    const Z_SCALE  = 1.2;          // how much depth reacts

    // if your z is big (inverse eye dist), normalize/clamp it a bit
    const mappedZ = THREE.MathUtils.clamp(BASE_Z + (z - 1) * Z_SCALE, 1.2, 8);

    // set position directly (no lerp for clear effect while debugging)
    camera.position.set(-x * XY_SCALE, y * XY_SCALE, mappedZ);
    camera.lookAt(0, 0, 0);
    // camera.updateProjectionMatrix(); // not required for position changes, only FOV/near/far
  });

  return null; // this component just controls the camera
}

export default function Scene({ pose, scale = 6, depthBase = 3 }) {
  return (
    <Canvas
      style={{ width: "100%", height: 500, background: "#111" }}
      camera={{ position: [0, 0, 3], fov: 75, near: 0.1, far: 100 }}
      frameloop="always"
    >
      <PoseCameraController pose={pose} scale={scale} depthBase={depthBase} />

      {/* Lights */}
      <ambientLight intensity={0.6} />
      <directionalLight position={[2, 3, 4]} intensity={1} />

      {/* Test objects */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="orange" />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1, 0]}>
        <planeGeometry args={[10, 10]} />
        <meshStandardMaterial color="#333" />
      </mesh>
    </Canvas>
  );
}
