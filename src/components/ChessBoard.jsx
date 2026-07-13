import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

// Board straddles the screen plane (z = 0): ranks at z > 0 pop OUT toward the
// viewer, ranks at z < 0 recede behind the glass. With head tracking that makes
// the near army float out of the monitor while the far army sits inside the box.

const LIGHT_SQ = "#d9c7a0";
const DARK_SQ = "#6b4a2f";
const WHITE_PC = "#ece9e0";
const BLACK_PC = "#3a3a42";

const BACK_RANK = ["R", "N", "B", "Q", "K", "B", "N", "R"];
const HALF = 3.5;   // center the 8x8 grid on the origin
const SHOW_LASERS = false;   // flip to true to re-enable the opposing army's lasers

// A single piece built from primitives. All dims scale with the square size s;
// the base sits at local y = 0 (the board surface).
function Piece({ type, color, s }) {
  const mat = <meshStandardMaterial color={color} roughness={0.45} metalness={0.15} />;
  const base = (
    <mesh position={[0, 0.1 * s, 0]}>
      <cylinderGeometry args={[0.3 * s, 0.36 * s, 0.2 * s, 20]} />
      {mat}
    </mesh>
  );

  switch (type) {
    case "P":
      return (
        <group>
          {base}
          <mesh position={[0, 0.42 * s, 0]}>
            <cylinderGeometry args={[0.13 * s, 0.22 * s, 0.42 * s, 16]} />
            {mat}
          </mesh>
          <mesh position={[0, 0.72 * s, 0]}>
            <sphereGeometry args={[0.19 * s, 16, 16]} />
            {mat}
          </mesh>
        </group>
      );
    case "R":
      return (
        <group>
          {base}
          <mesh position={[0, 0.5 * s, 0]}>
            <cylinderGeometry args={[0.24 * s, 0.28 * s, 0.6 * s, 16]} />
            {mat}
          </mesh>
          <mesh position={[0, 0.86 * s, 0]}>
            <cylinderGeometry args={[0.3 * s, 0.25 * s, 0.16 * s, 16]} />
            {mat}
          </mesh>
        </group>
      );
    case "B":
      return (
        <group>
          {base}
          <mesh position={[0, 0.56 * s, 0]}>
            <coneGeometry args={[0.25 * s, 0.72 * s, 20]} />
            {mat}
          </mesh>
          <mesh position={[0, 1.0 * s, 0]}>
            <sphereGeometry args={[0.11 * s, 12, 12]} />
            {mat}
          </mesh>
        </group>
      );
    case "N":
      return (
        <group>
          {base}
          <mesh position={[0, 0.44 * s, 0]}>
            <cylinderGeometry args={[0.2 * s, 0.26 * s, 0.4 * s, 16]} />
            {mat}
          </mesh>
          <mesh position={[0.05 * s, 0.78 * s, 0.02 * s]} rotation={[0.35, 0, 0]}>
            <boxGeometry args={[0.26 * s, 0.46 * s, 0.5 * s]} />
            {mat}
          </mesh>
        </group>
      );
    case "Q":
      return (
        <group>
          {base}
          <mesh position={[0, 0.62 * s, 0]}>
            <cylinderGeometry args={[0.15 * s, 0.28 * s, 0.92 * s, 20]} />
            {mat}
          </mesh>
          <mesh position={[0, 1.15 * s, 0]}>
            <sphereGeometry args={[0.2 * s, 16, 16]} />
            {mat}
          </mesh>
        </group>
      );
    case "K":
      return (
        <group>
          {base}
          <mesh position={[0, 0.66 * s, 0]}>
            <cylinderGeometry args={[0.16 * s, 0.29 * s, 1.0 * s, 20]} />
            {mat}
          </mesh>
          <mesh position={[0, 1.26 * s, 0]}>
            <boxGeometry args={[0.1 * s, 0.36 * s, 0.1 * s]} />
            {mat}
          </mesh>
          <mesh position={[0, 1.28 * s, 0]}>
            <boxGeometry args={[0.28 * s, 0.1 * s, 0.1 * s]} />
            {mat}
          </mesh>
        </group>
      );
    default:
      return base;
  }
}

// Bright green beams that flash on instantaneously from each origin straight to
// the viewer's eye (the camera). Real cylinders (not 1px GL lines) so they're
// actually visible; unlit additive green so they glow. Each fires in short
// bursts on its own randomized cadence, so the army looks like it's firing.
function Lasers({ origins, color = "#33ff33" }) {
  const { camera } = useThree();
  const meshes = useRef([]);
  const phases = useMemo(() => origins.map(() => Math.random()), [origins]);
  // Aim each beam to just MISS the eye (a near-miss whizzing past), so it's seen
  // at an angle instead of dead-on (a beam aimed at the eye is invisible end-on).
  const offsets = useMemo(
    () => origins.map(() => new THREE.Vector3(
      (Math.random() * 2 - 1) * 22,
      (Math.random() * 2 - 1) * 14 + 4,
      (Math.random() * 2 - 1) * 6,
    )),
    [origins],
  );
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const dir = useMemo(() => new THREE.Vector3(), []);
  const target = useMemo(() => new THREE.Vector3(), []);
  const mid = useMemo(() => new THREE.Vector3(), []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const CYCLE = 0.7;    // seconds between shots
    const BURST = 0.12;   // seconds the beam stays lit
    for (let i = 0; i < origins.length; i++) {
      const m = meshes.current[i];
      if (!m) continue;
      const on = ((t + phases[i] * CYCLE) % CYCLE) < BURST;
      m.visible = on;
      if (!on) continue;
      const o = origins[i];
      target.copy(camera.position).add(offsets[i]);  // aim just past the eye
      dir.copy(target).sub(o);
      const len = dir.length() * 1.15;               // overshoot slightly past the viewer
      dir.normalize();
      mid.copy(o).addScaledVector(dir, len / 2);
      m.position.copy(mid);
      m.quaternion.setFromUnitVectors(up, dir);
      m.scale.set(1, len, 1);
    }
  });

  return (
    <group>
      {origins.map((o, i) => (
        <mesh
          key={i}
          ref={(el) => { meshes.current[i] = el; }}
          visible={false}
          frustumCulled={false}
        >
          <cylinderGeometry args={[0.18, 0.18, 1, 8]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.85}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}

export default function ChessBoard({ widthCm = 40, heightCm = 29 }) {
  // Fit the board within ~80% of the window width; keep it square in depth so it
  // spans the same distance in front of and behind the screen.
  const s = Math.min(widthCm * 0.8, 44) / 8;
  const th = 0.14 * s;                 // square tile thickness
  const surfaceY = -heightCm / 2;      // board top aligned with the box floor

  const squares = useMemo(() => {
    const out = [];
    for (let f = 0; f < 8; f++) {
      for (let r = 0; r < 8; r++) {
        out.push({
          key: `${f}-${r}`,
          x: (f - HALF) * s,
          z: (r - HALF) * s,
          color: (f + r) % 2 === 1 ? LIGHT_SQ : DARK_SQ,
        });
      }
    }
    return out;
  }, [s]);

  const pieces = useMemo(() => {
    const out = [];
    const addRow = (r, types, color) =>
      types.forEach((t, f) =>
        out.push({ key: `${color}-${f}-${r}`, type: t, color, x: (f - HALF) * s, z: (r - HALF) * s })
      );
    // White army on the far ranks (behind the glass, z < 0)
    addRow(0, BACK_RANK, WHITE_PC);
    addRow(1, Array(8).fill("P"), WHITE_PC);
    // Black army on the near ranks (in front of the glass, z > 0)
    addRow(6, Array(8).fill("P"), BLACK_PC);
    addRow(7, BACK_RANK, BLACK_PC);
    return out;
  }, [s]);

  const boardSpan = 8 * s;
  const zOffset = -boardSpan / 2;   // push the whole board behind the screen (z <= 0)

  // Muzzle points for the near ("opposing") army, in world coords (the board
  // group below is translated by zOffset, so bake that into z here).
  const laserOrigins = useMemo(() => {
    const muzzleY = surfaceY + 0.9 * s;
    return pieces
      .filter((p) => p.color === BLACK_PC)
      .map((p) => new THREE.Vector3(p.x, muzzleY, p.z + zOffset));
  }, [pieces, s, surfaceY, zOffset]);

  return (
    <group>
      <group position={[0, 0, zOffset]}>
      {/* subtle rim around the board */}
      <mesh position={[0, surfaceY - th, 0]}>
        <boxGeometry args={[boardSpan + 0.5 * s, th, boardSpan + 0.5 * s]} />
        <meshStandardMaterial color="#241a12" roughness={0.8} />
      </mesh>
      {squares.map((sq) => (
        <mesh key={sq.key} position={[sq.x, surfaceY - th / 2, sq.z]}>
          <boxGeometry args={[s, th, s]} />
          <meshStandardMaterial color={sq.color} roughness={0.65} />
        </mesh>
      ))}
      {pieces.map((p) => (
        <group key={p.key} position={[p.x, surfaceY, p.z]}>
          <Piece type={p.type} color={p.color} s={s} />
        </group>
      ))}
      </group>
      {SHOW_LASERS && <Lasers origins={laserOrigins} />}
    </group>
  );
}
