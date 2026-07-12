import { useEffect, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import DioramaBox from "./DioramaBox";

// Off-axis (asymmetric) frustum projection.
// The browser window IS the front face of the box. As the eye moves,
// the frustum shifts so the virtual box edges stay locked to the screen edges.
function DioramaCameraController({ eyeRef, zeroRef, viewportWidthCm, viewportHeightCm }) {
  const { camera } = useThree();

  useFrame(() => {
    // Read the latest pose straight from the ref every frame — no React render
    // in the loop. Apply the recenter offset here (depth is untouched).
    const p = eyeRef.current;
    const z0 = zeroRef.current;
    const ex = p.x - z0.x;
    const ey = p.y - z0.y;
    const ez = p.z;
    const W = viewportWidthCm / 2;
    const H = viewportHeightCm / 2;
    const eyeZ = Math.max(ez, 5); // clamp: must be in front of screen
    const near = 0.5;
    const far = 400;

    // Frustum bounds at the near plane, shifted for eye offset.
    // Window edges (±W, ±H) at z=0 map through the eye to frustum bounds.
    const left   = ((-W - ex) / eyeZ) * near;
    const right  = (( W - ex) / eyeZ) * near;
    const top    = (( H - ey) / eyeZ) * near;
    const bottom = ((-H - ey) / eyeZ) * near;

    camera.projectionMatrix.makePerspective(left, right, top, bottom, near, far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    camera.position.set(ex, ey, eyeZ);
    camera.rotation.set(0, 0, 0);
  });

  return null;
}

// eslint-disable-next-line react-refresh/only-export-components
export function physicalViewport(screenWidthCm, screenHeightCm) {
  // Scale full-screen physical size by the fraction of the screen the window occupies.
  const sx = window.innerWidth / window.screen.width;
  const sy = window.innerHeight / window.screen.height;
  return { widthCm: screenWidthCm * sx, heightCm: screenHeightCm * sy };
}

export default function Scene({ eyeRef, zeroRef, screenWidthCm = 52, screenHeightCm = 29 }) {
  const [vp, setVp] = useState(() => physicalViewport(screenWidthCm, screenHeightCm));

  useEffect(() => {
    const update = () => setVp(physicalViewport(screenWidthCm, screenHeightCm));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [screenWidthCm, screenHeightCm]);

  return (
    <Canvas
      style={{ width: "100%", height: "100%", background: "#0d0d0d" }}
      camera={{ position: [0, 0, 70], near: 0.5, far: 400 }}
      frameloop="always"
    >
      <DioramaCameraController
        eyeRef={eyeRef}
        zeroRef={zeroRef}
        viewportWidthCm={vp.widthCm}
        viewportHeightCm={vp.heightCm}
      />
      <ambientLight intensity={0.4} />
      <directionalLight position={[20, 30, 40]} intensity={0.8} />
      <DioramaBox widthCm={vp.widthCm} heightCm={vp.heightCm} />
      {/* Two aligned spheres 6" in front of and behind the screen plane.
          They occlude each other when viewed head-on but separate with lateral motion. */}
      <mesh position={[0, 0, 6 * 2.54]}>
        <sphereGeometry args={[4, 32, 32]} />
        <meshStandardMaterial color="#ff6b35" />
      </mesh>
      <mesh position={[0, 0, -6 * 2.54]}>
        <sphereGeometry args={[4, 32, 32]} />
        <meshStandardMaterial color="#4488ff" />
      </mesh>
    </Canvas>
  );
}
