import React, { useRef, useEffect } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";

/**
 * A simple test scene: cube + floor + light.
 * The camera will move based on your head pose.
 */
function SceneCamera({ pose }) {
  const cameraRef = useRef();

  // Apply head pose to camera each frame
  useFrame(() => {
    if (!cameraRef.current) return;

    // Scale head movement to world units
    const scale = 30; // tweak this sensitivity
    const depthBase = 1.5;

    // Update position (invert X for mirrored view)
    cameraRef.current.position.x = -pose.x * scale;
    cameraRef.current.position.y = pose.y * scale;
    cameraRef.current.position.z = depthBase * pose.z;

    // Look at the origin
    cameraRef.current.lookAt(0, 0, 0);
  });

  return (
    <perspectiveCamera
      ref={cameraRef}
      makeDefault
      fov={75}
      near={0.1}
      far={100}
      position={[0, 0, 5]}
    />
  );
}

export default function Scene({ pose }) {

    //   console.log("Scene received pose:", pose);

  return (
    
    <Canvas style={{ width: "100%", height: "500px", background: "#111" }}>
      {/* Camera controlled by pose */}
      {/* <SceneCamera pose={pose} /> */}

      <mesh position={[pose.x * 5, -pose.y * 5, 0]}>
  <boxGeometry args={[1, 1, 1]} />
  <meshStandardMaterial color="orange" />
</mesh>


      {/* Simple lighting */}
      <ambientLight intensity={0.5} />
      <directionalLight position={[2, 3, 4]} intensity={1} />

      {/* Example objects */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="orange" />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1, 0]}>
        <planeGeometry args={[10, 10]} />
        <meshStandardMaterial color="#333" />
      </mesh>

      {/* Optional manual controls */}
      {/* <OrbitControls enableZoom={true} /> */}
    </Canvas>
  );
}