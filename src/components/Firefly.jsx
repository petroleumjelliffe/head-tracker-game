import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Trail } from "@react-three/drei";

// A firefly wandering through the diorama on a smooth, non-repeating path. Its
// depth (z) is biased to straddle the screen plane (z = 0) so it keeps crossing
// the "glass" — darting out in front of the viewer, then diving back inside the
// box. It's real 3D geometry, so it parallaxes correctly with head tracking, and
// a small point light lets it cast a faint glow on the pieces as it passes.

export default function Firefly({ widthCm = 40, heightCm = 29 }) {
  const ref = useRef();
  const lightRef = useRef();

  // Flight envelope — keep it inside the board area, mostly above the surface.
  const W = (widthCm / 2) * 0.85;
  const H = heightCm / 2;
  const yCenter = H * 0.1;
  const yAmp = H * 0.55;

  useFrame((state) => {
    const t = state.clock.elapsedTime;

    // Lissajous-ish wander: products of slow incommensurate sines read as an
    // organic, non-looping drift rather than an obvious orbit. A little
    // high-frequency flutter on top keeps it feeling alive.
    const x = W * Math.sin(0.41 * t + 0.3) * Math.cos(0.17 * t) + 0.4 * Math.sin(7.0 * t);
    const y =
      yCenter +
      yAmp * Math.sin(0.33 * t + 1.7) * Math.cos(0.23 * t + 0.5) +
      0.4 * Math.cos(6.3 * t);
    // Centered just behind the glass, but swinging well in front of it — so it
    // crosses z = 0 often and irregularly (two frequencies).
    const z = -6 + 16 * Math.sin(1.05 * t) + 6 * Math.sin(0.37 * t + 1.0);

    ref.current?.position.set(x, y, z);

    // Gentle firefly pulse.
    if (lightRef.current) {
      lightRef.current.intensity = 22 + 14 * (0.5 + 0.5 * Math.sin(3.0 * t));
    }
  });

  return (
    <Trail
      width={0.5}
      length={6}
      decay={1}
      color="#bfff6a"
      attenuation={(w) => w * w}
    >
      <mesh ref={ref}>
        <sphereGeometry args={[0.22, 12, 12]} />
        <meshBasicMaterial color="#eaffb0" toneMapped={false} />
        <pointLight ref={lightRef} color="#cdff7a" intensity={28} distance={14} decay={2} />
      </mesh>
    </Trail>
  );
}
