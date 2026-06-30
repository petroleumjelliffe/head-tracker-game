import { useMemo } from "react";
import * as THREE from "three";

const INCH_CM = 2.54;
export const BOX_DEPTH_CM = 24 * INCH_CM; // 60.96 cm

export default function DioramaBox({ widthCm, heightCm }) {
  const D = BOX_DEPTH_CM;

  const { edgesGeo, gridGeo } = useMemo(() => {
    const W = widthCm / 2;
    const H = heightCm / 2;
    const gs = INCH_CM; // 1" grid spacing

    const edgeVerts = [];
    const gridVerts = [];

    const e = (x1, y1, z1, x2, y2, z2) => edgeVerts.push(x1, y1, z1, x2, y2, z2);
    const g = (x1, y1, z1, x2, y2, z2) => gridVerts.push(x1, y1, z1, x2, y2, z2);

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

    const edgesGeo = new THREE.BufferGeometry();
    edgesGeo.setAttribute("position", new THREE.Float32BufferAttribute(edgeVerts, 3));

    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(gridVerts, 3));

    return { edgesGeo, gridGeo };
  }, [widthCm, heightCm, D]);

  return (
    <group>
      <lineSegments geometry={gridGeo}>
        <lineBasicMaterial color="#2e2e2e" />
      </lineSegments>
      <lineSegments geometry={edgesGeo}>
        <lineBasicMaterial color="#707070" />
      </lineSegments>
    </group>
  );
}
