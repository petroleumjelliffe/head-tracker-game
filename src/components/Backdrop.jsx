import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

// A 360° environment set as scene.background. Backgrounds are drawn at infinity
// with NO parallax — so as the eye nears the screen, the off-axis frustum widens
// its field of view and reveals MORE of this backdrop, exactly like looking
// through a real window. Move away and the view narrows back down.
//
// The texture is generated procedurally onto a canvas (equirectangular), so
// there's no external asset to fetch. Swap makeStarfield() for a different draw
// routine (a dusk horizon, a cathedral interior…) to change what's out there.

function makeStarfield() {
  const w = 2048;
  const h = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  // Deep-space vertical gradient.
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, "#05060f");
  g.addColorStop(0.5, "#0a0b18");
  g.addColorStop(1.0, "#02030a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // A few faint nebula clouds — soft radial blooms, low alpha.
  const nebulas = [
    { x: 0.28, y: 0.42, r: 0.30, c: "80, 120, 220" }, // blue
    { x: 0.70, y: 0.30, r: 0.26, c: "60, 200, 120" }, // green (echoes the lasers)
    { x: 0.55, y: 0.72, r: 0.22, c: "150, 80, 200" }, // violet
  ];
  for (const n of nebulas) {
    const rad = ctx.createRadialGradient(
      n.x * w, n.y * h, 0,
      n.x * w, n.y * h, n.r * w,
    );
    rad.addColorStop(0, `rgba(${n.c}, 0.16)`);
    rad.addColorStop(1, `rgba(${n.c}, 0)`);
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }

  // Stars: many faint, a few bright.
  const rand = mulberry32(0xc0ffee);
  const drawStars = (count, maxR, maxA) => {
    for (let i = 0; i < count; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 0.3 + rand() * maxR;
      const a = 0.25 + rand() * maxA;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${a})`;
      ctx.fill();
    }
  };
  drawStars(1400, 0.8, 0.4);   // dim dust
  drawStars(180, 1.6, 0.6);    // brighter stars
  // A handful of standout stars with a soft glow.
  for (let i = 0; i < 24; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 6);
    glow.addColorStop(0, "rgba(255,255,255,0.9)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - 6, y - 6, 12, 12);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Small deterministic PRNG so the starfield is stable between renders.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export default function Backdrop() {
  const { scene } = useThree();
  useEffect(() => {
    const tex = makeStarfield();
    const prev = scene.background;
    scene.background = tex;
    return () => {
      scene.background = prev;
      tex.dispose();
    };
  }, [scene]);
  return null;
}
