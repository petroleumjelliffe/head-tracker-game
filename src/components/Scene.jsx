// src/components/Scene.jsx
import React, { useRef, useEffect } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import ChessBoard from "./ChessBoard";


function PoseCameraController({ pose, scale, depthBase, cameraHeight }) {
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
    const DEPTH_SENSITIVITY = 3; // try 2–5 range


    // if your z is big (inverse eye dist), normalize/clamp it a bit
    // const mappedZ = THREE.MathUtils.clamp(BASE_Z + (z - 1) * Z_SCALE, 1.2, 8);
    // z ~ 1/eyeDist (smaller when closer)
const zoom = (z - 1) * DEPTH_SENSITIVITY; 
const mappedZ = depthBase + zoom;

    // move camera upward, apply base offset
  const cameraY = cameraHeight - y * XY_SCALE;

    //set camera height above scene
    console.log(cameraHeight);
    // set position directly (no lerp for clear effect while debugging)
    camera.position.set(
        -x * XY_SCALE, 
        cameraHeight - y * XY_SCALE, 
        mappedZ);
    // camera.lookAt(0, 0, 0);
    // camera.updateProjectionMatrix(); // not required for position changes, only FOV/near/far
    // Keep camera oriented straight ahead
    camera.rotation.set(0, 0, 0);
    
    // ✅ OPTIONAL: tilt downward as camera height increases
  // So you “look down” slightly if you're above ground
//   const pitch = -Math.atan2(cameraY, mappedZ); // small angle down toward origin
//   camera.rotation.set(pitch, 0, 0);
  });

  return null; // this component just controls the camera
}

export default function Scene({ pose, scale = 6, depthBase = 3, cameraHeight = 0 }) {
  return (
    <Canvas
      style={{ 
    top: 0,
    left: 0, width: "100%", height: "100%", background: "#111" }}
      camera={{ position: [0, 0, 3], fov: 75, near: 0.1, far: 100 }}
      frameloop="always"
    >
      <PoseCameraController pose={pose} scale={scale} depthBase={depthBase} cameraHeight={cameraHeight} />

      {/* Lights */}
      <ambientLight intensity={0.6} />
      <directionalLight position={[2, 3, 4]} intensity={1} />
      <ChessBoard />

      {/* Test objects */}
{/* {[[-2,0,-2],[2,0,-2],[0,0,-4]].map(([x,y,z],i)=>(
  <mesh key={i} position={[x,y,z]}>
    <boxGeometry args={[1,1,1]} />
    <meshStandardMaterial color={i===0?"orange":i===1?"skyblue":"green"} />
  </mesh>
))} */}


      {/* <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1, 0]}>
        <planeGeometry args={[10, 10]} />
        <meshStandardMaterial color="#333" />
      </mesh> */}

      {/* <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1, 0]}>
  <planeGeometry args={[20, 20, 20, 20]} />
  <meshStandardMaterial color="rgba(0, 255, 217, 1)" wireframe />
</mesh> */}

    </Canvas>
  );
}
