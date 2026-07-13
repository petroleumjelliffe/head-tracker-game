import React, { useEffect, useState } from "react";
import { BOX_DEPTH_CM } from "./DioramaBox";
import { physicalViewport } from "./Scene";

const NEAR_CM = 0.5;

function frustumAt(eyeCm, widthCm, heightCm) {
  const ex = eyeCm.x, ey = eyeCm.y, ez = Math.max(eyeCm.z, 5);
  const W = widthCm / 2, H = heightCm / 2;
  return {
    ex, ey, ez, W, H,
    left:   ((-W - ex) / ez) * NEAR_CM,
    right:  (( W - ex) / ez) * NEAR_CM,
    top:    (( H - ey) / ez) * NEAR_CM,
    bottom: ((-H - ey) / ez) * NEAR_CM,
    hFovDeg: (Math.atan2(W - ex, ez) + Math.atan2(W + ex, ez)) * 180 / Math.PI,
    vFovDeg: (Math.atan2(H - ey, ez) + Math.atan2(H + ey, ez)) * 180 / Math.PI,
  };
}

function TopDownDiagram({ ex, ez, W }) {
  const depth = BOX_DEPTH_CM;
  const margin = 15;
  const zMax = ez + margin;       // closest to viewer (bottom of diagram)
  const zMin = -depth;            // back wall (top of diagram)
  const zRange = zMax - zMin;
  const xMax = Math.max(W, Math.abs(ex)) + margin;
  const xRange = xMax * 2;

  const svgW = 260, svgH = 260;
  const toX = (x) => ((x + xMax) / xRange) * svgW;
  // eye at the bottom looking up: z increases toward the viewer (bottom pixel), back wall (zMin) at top
  const toY = (z) => ((z - zMin) / zRange) * svgH;
  const yBack = toY(zMin), yFront = toY(0);

  const extendToZ = (tx, tz, targetZ) => {
    const t = (targetZ - ez) / (tz - ez);
    return { x: ex + t * (tx - ex), z: targetZ };
  };
  const leftBack = extendToZ(-W, 0, zMin);
  const rightBack = extendToZ(W, 0, zMin);

  return (
    <svg width={svgW} height={svgH} style={{ background: "#0a0a0a", borderRadius: 6 }}>
      {/* center axis */}
      <line x1={toX(0)} y1={0} x2={toX(0)} y2={svgH} stroke="#222" strokeDasharray="2,4" />
      {/* box footprint */}
      <rect
        x={toX(-W)} y={yBack}
        width={toX(W) - toX(-W)} height={yFront - yBack}
        fill="none" stroke="#555" strokeWidth={1}
      />
      {/* screen / front opening */}
      <line x1={toX(-W)} y1={yFront} x2={toX(W)} y2={yFront} stroke="#3a8ef6" strokeWidth={2} />
      {/* frustum edges */}
      <line x1={toX(ex)} y1={toY(ez)} x2={toX(leftBack.x)} y2={toY(leftBack.z)} stroke="#6f6" strokeDasharray="3,3" />
      <line x1={toX(ex)} y1={toY(ez)} x2={toX(rightBack.x)} y2={toY(rightBack.z)} stroke="#6f6" strokeDasharray="3,3" />
      {/* eye */}
      <circle cx={toX(ex)} cy={toY(ez)} r={4} fill="#fa0" />
      <text x={toX(ex) + 7} y={toY(ez) - 7} fill="#fa0" fontSize="10">eye</text>
      {/* labels, near the eye at the bottom */}
      <text x={4} y={svgH - 4} fill="#666" fontSize="9">L</text>
      <text x={svgW - 10} y={svgH - 4} fill="#666" fontSize="9">R</text>
    </svg>
  );
}

function TagOrientationIcon({ pitch, yaw, roll }) {
  const size = 96;
  const half = size / 2;
  const labelColor = "#555";
  const labelSize  = "9";

  return (
    <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>

      {/* Yaw — top-down view, L/R labels */}
      <svg width={size} height={size} style={{ background: "#0a0a0a", borderRadius: 6 }}>
        <line x1={half} y1={6} x2={half} y2={size - 6} stroke="#222" strokeDasharray="2,4" />
        <line x1={6} y1={half} x2={size - 6} y2={half} stroke="#222" strokeDasharray="2,4" />
        <g transform={`translate(${half} ${half}) rotate(${-yaw})`}>
          <rect x={-22} y={-4} width={44} height={8} fill="#e06fe0" rx={2} />
        </g>
        {/* L/R edge labels */}
        <text x={4}        y={half + 4} fill={labelColor} fontSize={labelSize} textAnchor="start">L</text>
        <text x={size - 4} y={half + 4} fill={labelColor} fontSize={labelSize} textAnchor="end">R</text>
        {/* title */}
        <text x={half} y={size - 4} fill={labelColor} fontSize={labelSize} textAnchor="middle">yaw ↑top</text>
      </svg>

      {/* Pitch — side view, T/B labels */}
      <svg width={size} height={size} style={{ background: "#0a0a0a", borderRadius: 6 }}>
        <line x1={half} y1={6} x2={half} y2={size - 6} stroke="#222" strokeDasharray="2,4" />
        <line x1={6} y1={half} x2={size - 6} y2={half} stroke="#222" strokeDasharray="2,4" />
        <g transform={`translate(${half} ${half}) rotate(${pitch})`}>
          <rect x={-22} y={-4} width={44} height={8} fill="#6fc8e0" rx={2} />
        </g>
        {/* T/B edge labels */}
        <text x={half} y={13}        fill={labelColor} fontSize={labelSize} textAnchor="middle">T</text>
        <text x={half} y={size - 4}  fill={labelColor} fontSize={labelSize} textAnchor="middle">B</text>
        {/* title */}
        <text x={4} y={half + 4} fill={labelColor} fontSize={labelSize} textAnchor="start">pitch</text>
      </svg>

    </div>
  );
}

const TAG_COLORS = ["#f66", "#6f6", "#66f", "#ff6"];

function CornersView({ tagCorners, imageSize }) {
  if (!tagCorners || tagCorners.length === 0) return null;
  const { width: iW, height: iH } = imageSize;
  const svgW = 260;
  const svgH = Math.round(svgW * (iH / iW));
  const toX = (px) => (px / iW) * svgW;
  const toY = (py) => (py / iH) * svgH;
  return (
    <svg width={svgW} height={svgH} style={{ background: "#0a0a0a", borderRadius: 6 }}>
      {tagCorners.map(({ id, pts }) => {
        const color = TAG_COLORS[id % TAG_COLORS.length];
        const polyPts = pts.map(([x, y]) => `${toX(x)},${toY(y)}`).join(" ");
        const cx = pts.reduce((s, [x]) => s + x, 0) / 4;
        const cy = pts.reduce((s, [, y]) => s + y, 0) / 4;
        return (
          <g key={id}>
            <polygon points={polyPts} fill={color} fillOpacity={0.1} stroke={color} strokeWidth={1.5} />
            {pts.map(([x, y], i) => (
              <g key={i}>
                <circle cx={toX(x)} cy={toY(y)} r={3.5} fill={color} />
                <text x={toX(x) + 5} y={toY(y) - 3} fill={color} fontSize="8">{i}</text>
              </g>
            ))}
            <text x={toX(cx)} y={toY(cy)} fill={color} fontSize="10" textAnchor="middle"
                  dominantBaseline="middle" fontWeight="bold">{id}</text>
          </g>
        );
      })}
    </svg>
  );
}

const rowStyle = { display: "flex", justifyContent: "space-between", gap: 12, fontSize: "0.75rem", padding: "0.15rem 0" };

function Row({ label, value }) {
  return (
    <div style={rowStyle}>
      <span style={{ color: "#888" }}>{label}</span>
      <span style={{ color: "#ddd", fontFamily: "monospace" }}>{value}</span>
    </div>
  );
}

export default function DebugOverlay({ eyeCm, screenWidthCm, screenHeightCm, tagRotation, tagCorners, imageSize, calibratedFx, embedded = false, widthPx = 290 }) {
  const [vp, setVp] = useState(() => physicalViewport(screenWidthCm, screenHeightCm));

  useEffect(() => {
    const update = () => setVp(physicalViewport(screenWidthCm, screenHeightCm));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [screenWidthCm, screenHeightCm]);

  const f = frustumAt(eyeCm, vp.widthCm, vp.heightCm);
  const rot = tagRotation ?? { pitch: 0, yaw: 0, roll: 0 };

  return (
    <div
      style={{
        background: "rgba(20,20,20,0.92)",
        border: "1px solid rgba(255,255,255,0.12)",
        borderRadius: 10,
        padding: "0.9rem",
        color: "#eee",
        backdropFilter: "blur(6px)",
        // Flat-overlay placement; in 3D (embedded) the parent <Html> positions it.
        // Embedded uses a fixed border-box width so its physical cm size is exact.
        ...(embedded
          ? { position: "relative", boxSizing: "border-box", width: widthPx }
          : { position: "absolute", bottom: "1rem", left: "1rem", zIndex: 10, width: 290 }),
      }}
    >
      <div style={{ fontSize: "0.8rem", fontWeight: 600, marginBottom: "0.5rem", color: "#aaa" }}>
        Debug — camera / frustum
      </div>
      <Row label="Frame size" value={imageSize ? `${imageSize.width}×${imageSize.height}` : "–"} />
      <Row label="Calibrated fx" value={calibratedFx != null ? calibratedFx.toFixed(0) : "default (70° FOV)"} />
      <Row label="Eye (x,y,z) cm" value={`${f.ex.toFixed(1)}, ${f.ey.toFixed(1)}, ${f.ez.toFixed(1)}`} />
      <Row label="Viewport cm" value={`${vp.widthCm.toFixed(1)} × ${vp.heightCm.toFixed(1)}`} />
      <Row label="FOV H/V" value={`${f.hFovDeg.toFixed(1)}° / ${f.vFovDeg.toFixed(1)}°`} />
      <Row label="Frustum @1cm" value={`L${f.left.toFixed(2)} R${f.right.toFixed(2)} T${f.top.toFixed(2)} B${f.bottom.toFixed(2)}`} />
      <Row label="Tag pitch/yaw/roll" value={`${rot.pitch.toFixed(1)}° / ${rot.yaw.toFixed(1)}° / ${rot.roll.toFixed(1)}°`} />
      <div style={{ marginTop: "0.6rem", display: "flex", justifyContent: "center" }}>
        <TopDownDiagram ex={f.ex} ez={f.ez} W={f.W} />
      </div>
      <div style={{ fontSize: "0.68rem", color: "#666", marginTop: "0.3rem", textAlign: "center" }}>
        top-down — blue = screen, orange = eye, green = frustum
      </div>
      <div style={{ marginTop: "0.6rem" }}>
        <TagOrientationIcon pitch={rot.pitch} yaw={rot.yaw} roll={rot.roll} />
      </div>
      {tagCorners && tagCorners.length > 0 && (
        <div style={{ marginTop: "0.6rem" }}>
          <CornersView tagCorners={tagCorners} imageSize={imageSize ?? { width: 640, height: 480 }} />
          <div style={{ fontSize: "0.68rem", color: "#666", marginTop: "0.3rem", textAlign: "center" }}>
            raw corners — numbers = corner index, color = tag id
          </div>
        </div>
      )}
    </div>
  );
}
