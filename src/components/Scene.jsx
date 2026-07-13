import { useEffect, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import DioramaBox from "./DioramaBox";
import ChessBoard from "./ChessBoard";
import Backdrop from "./Backdrop";
import Firefly from "./Firefly";
import DebugOverlay from "./DebugOverlay";

// How far in front of the screen plane (z = 0, the "glass") the debug panel
// floats, and how big it is in the real world. Positive z pops it out toward the
// viewer, so it parallaxes with head movement like the near chess pieces.
const DEBUG_Z_CM = 12;
const DEBUG_WIDTH_CM = 10;     // physical width of the floating panel
const DEBUG_PANEL_PX = 300;    // its fixed (border-box) DOM width
// drei's <Html transform> maps world size ≈ panelPx × scale ÷ 40, where 40 is
// its internal 400/(distanceFactor||10). Invert that to hit an exact cm width.
const DEBUG_SCALE = (DEBUG_WIDTH_CM * 40) / DEBUG_PANEL_PX;

// Off-axis (asymmetric) frustum projection.
// The browser window IS the front face of the box. As the eye moves,
// the frustum shifts so the virtual box edges stay locked to the screen edges.
function DioramaCameraController({ eyeRef, zeroRef, viewportWidthCm, viewportHeightCm, screenWidthCm, screenHeightCm }) {
  const { camera } = useThree();

  useFrame(() => {
    // Read the latest pose straight from the ref every frame — no React render
    // in the loop. Apply the recenter offset here (depth is untouched).
    const p = eyeRef.current;
    const z0 = zeroRef.current;

    // The backend reports the eye relative to the physical SCREEN center, but the
    // rendered canvas (the actual window into the scene) is offset down by browser
    // chrome and by wherever the window sits on screen. Correct screen-center →
    // viewport-center live so the frustum reference matches the real glass.
    // Pixels are physically square, so use a single cm/px (see cmPerPixel).
    const cmPerPx = cmPerPixel(screenWidthCm, screenHeightCm);
    const chromeTop = Math.max(0, window.outerHeight - window.innerHeight);
    const offX = (window.screenX + window.innerWidth / 2 - window.screen.width / 2) * cmPerPx;
    const offY = (window.screenY + chromeTop + window.innerHeight / 2 - window.screen.height / 2) * cmPerPx;

    const ex = p.x - z0.x - offX;
    const ey = p.y - z0.y + offY;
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

// Physical size of one screen pixel, in cm. Display pixels are square, so we use
// a SINGLE density (average of the two measured axes) rather than a per-axis
// value. This guarantees the rendered aspect ratio matches the display and can't
// be skewed by small errors in the width/height ruler measurements — those only
// affect overall scale.
function cmPerPixel(screenWidthCm, screenHeightCm) {
  return 0.5 * (screenWidthCm / window.screen.width + screenHeightCm / window.screen.height);
}

// eslint-disable-next-line react-refresh/only-export-components
export function physicalViewport(screenWidthCm, screenHeightCm) {
  const cmPerPx = cmPerPixel(screenWidthCm, screenHeightCm);
  return { widthCm: window.innerWidth * cmPerPx, heightCm: window.innerHeight * cmPerPx };
}

export default function Scene({ eyeRef, zeroRef, screenWidthCm = 52, screenHeightCm = 29, onChessStatus, chessResetSignal = 0, debug = null }) {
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
        screenWidthCm={screenWidthCm}
        screenHeightCm={screenHeightCm}
      />
      <Backdrop />
      <ambientLight intensity={0.5} />
      <directionalLight position={[20, 40, 40]} intensity={0.9} />
      <directionalLight position={[-25, 15, 10]} intensity={0.35} />
      <DioramaBox widthCm={vp.widthCm} heightCm={vp.heightCm} />
      {/* Chessboard centered on the screen plane: the near army pops out in
          front of the glass, the far army recedes behind it. */}
      <ChessBoard
        widthCm={vp.widthCm}
        heightCm={vp.heightCm}
        onStatus={onChessStatus}
        resetSignal={chessResetSignal}
      />
      <Firefly widthCm={vp.widthCm} heightCm={vp.heightCm} />
      {debug && (
        <Html
          transform
          center
          scale={DEBUG_SCALE}
          position={[-vp.widthCm * 0.26, 0, DEBUG_Z_CM]}
          zIndexRange={[20, 0]}
          style={{ pointerEvents: "none" }}
        >
          <DebugOverlay {...debug} embedded widthPx={DEBUG_PANEL_PX} />
        </Html>
      )}
    </Canvas>
  );
}
