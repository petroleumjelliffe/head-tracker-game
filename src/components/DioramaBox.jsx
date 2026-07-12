import { useMemo } from "react";
import * as THREE from "three";

const INCH_CM = 2.54;
export const BOX_DEPTH_CM = 24 * INCH_CM; // 60.96 cm

export default function DioramaBox({ widthCm, heightCm }) {
  const D = BOX_DEPTH_CM;

  const { edgesGeo, gridGeo, screenGeo } = useMemo(() => {
    const W = widthCm / 2;
    const H = heightCm / 2;
    const gs = INCH_CM; // 1" grid spacing

    const edgeVerts = [];
    const gridVerts = [];
    const screenVerts = [];   // grid on the screen plane (z = 0)

    const e = (x1, y1, z1, x2, y2, z2) => edgeVerts.push(x1, y1, z1, x2, y2, z2);
    const g = (x1, y1, z1, x2, y2, z2) => gridVerts.push(x1, y1, z1, x2, y2, z2);
    const sc = (x1, y1, z1, x2, y2, z2) => screenVerts.push(x1, y1, z1, x2, y2, z2);

    // Box edges — front opening frame
    e(-W, -H, 0,  W, -H, 0);
    e(-W,  H, 0,  W,  H, 0);
    e(-W, -H, 0, -W,  H, 0);
    e( W, -H, 0,  W,  H, 0);
    // Back face
    e(-W, -H, -D,  W, -H, -D);
    e(-W,  H, -D,  W,  H, -D);
    e(-W, -H, -D, -W,  H, -D);
    e( W, -H, -D,  W,  H, -D);
    // Depth edges (corners, front → back)
    e(-W, -H, 0, -W, -H, -D);
    e( W, -H, 0,  W, -H, -D);
    e(-W,  H, 0, -W,  H, -D);
    e( W,  H, 0,  W,  H, -D);

    // ── Back wall grid (z = -D) ──
    // Registered from center (0,0,-D); lines at 0, ±gs, ±2gs …
    for (let x = 0; x <= W + 0.001; x += gs) {
      g( x, -H, -D,  x,  H, -D);
      if (x > 0) g(-x, -H, -D, -x,  H, -D);
    }
    for (let y = 0; y <= H + 0.001; y += gs) {
      g(-W,  y, -D, W,  y, -D);
      if (y > 0) g(-W, -y, -D, W, -y, -D);
    }

    // ── Bottom wall (y = -H) ──
    // Lateral lines matching back-wall x-grid
    for (let x = 0; x <= W + 0.001; x += gs) {
      g( x, -H,  0,  x, -H, -D);
      if (x > 0) g(-x, -H, 0, -x, -H, -D);
    }
    // Depth cross-lines at 1" intervals from back
    for (let d = gs; d < D - 0.001; d += gs) {
      g(-W, -H, -d, W, -H, -d);
    }

    // ── Top wall (y = H) ──
    for (let x = 0; x <= W + 0.001; x += gs) {
      g( x,  H,  0,  x,  H, -D);
      if (x > 0) g(-x, H, 0, -x, H, -D);
    }
    for (let d = gs; d < D - 0.001; d += gs) {
      g(-W, H, -d, W, H, -d);
    }

    // ── Left wall (x = -W) ──
    for (let y = 0; y <= H + 0.001; y += gs) {
      g(-W,  y,  0, -W,  y, -D);
      if (y > 0) g(-W, -y, 0, -W, -y, -D);
    }
    for (let d = gs; d < D - 0.001; d += gs) {
      g(-W, -H, -d, -W, H, -d);
    }

    // ── Right wall (x = W) ──
    for (let y = 0; y <= H + 0.001; y += gs) {
      g(W,  y,  0, W,  y, -D);
      if (y > 0) g(W, -y, 0, W, -y, -D);
    }
    for (let d = gs; d < D - 0.001; d += gs) {
      g(W, -H, -d, W, H, -d);
    }

    // ── Screen-plane grid (z = 0) — the "glass" the box opens through ──
    for (let x = 0; x <= W + 0.001; x += gs) {
      sc( x, -H, 0,  x,  H, 0);
      if (x > 0) sc(-x, -H, 0, -x,  H, 0);
    }
    for (let y = 0; y <= H + 0.001; y += gs) {
      sc(-W,  y, 0, W,  y, 0);
      if (y > 0) sc(-W, -y, 0, W, -y, 0);
    }

    const edgesGeo = new THREE.BufferGeometry();
    edgesGeo.setAttribute("position", new THREE.Float32BufferAttribute(edgeVerts, 3));

    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(gridVerts, 3));

    const screenGeo = new THREE.BufferGeometry();
    screenGeo.setAttribute("position", new THREE.Float32BufferAttribute(screenVerts, 3));

    return { edgesGeo, gridGeo, screenGeo };
  }, [widthCm, heightCm, D]);

  return (
    <group>
      <lineSegments geometry={gridGeo}>
        <lineBasicMaterial color="#2e2e2e" />
      </lineSegments>
      {/* screen-plane grid: accent + translucent so it reads as "the glass" */}
      <lineSegments geometry={screenGeo}>
        <lineBasicMaterial color="#3a7d8c" transparent opacity={0.4} />
      </lineSegments>
      <lineSegments geometry={edgesGeo}>
        <lineBasicMaterial color="#707070" />
      </lineSegments>
    </group>
  );
}
