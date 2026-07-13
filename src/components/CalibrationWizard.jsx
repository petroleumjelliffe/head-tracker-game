import React, { useState } from "react";

const STORAGE_KEY = "apriltag_calibration";

// iMac 24" M1 display: 4480×2520 at 218 PPI → 52.2cm × 29.4cm physical
const DEFAULTS = {
  tag_size_mm: 34,             // 34 mm per tag in the 4-tag bundle label (measured)
  screen_width_cm: 52,         // physical width of the displayed image
  screen_height_cm: 29,        // physical height of the displayed image
  camera_to_screen_top_cm: 2,  // vertical: lens down to the TOP edge of the screen
  camera_to_screen_x_cm: 0,
  tag_to_eye_y_cm: 10,
  tag_to_eye_z_cm: 2,
  fx: 0,
  fy: 0,
  euro_beta: 0.2,              // One-Euro responsiveness (higher = snappier/less lag)
};

// eslint-disable-next-line react-refresh/only-export-components
export function loadCalibration() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? { ...DEFAULTS, ...JSON.parse(stored) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

// eslint-disable-next-line react-refresh/only-export-components
export function saveCalibration(cal) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cal));
}

// eslint-disable-next-line react-refresh/only-export-components
export function toBackendConfig(cal) {
  return {
    tag_size_m: cal.tag_size_mm / 1000,
    fx: cal.fx,
    fy: cal.fy || cal.fx,
    camera_to_screen_x_cm: cal.camera_to_screen_x_cm,
    // Backend wants camera → screen CENTER; derive it from camera → top edge
    // plus half the physical screen height.
    camera_to_screen_y_cm: cal.camera_to_screen_top_cm + cal.screen_height_cm / 2,
    tag_to_eye_y_cm: cal.tag_to_eye_y_cm,
    tag_to_eye_z_cm: cal.tag_to_eye_z_cm,
    euro_beta: cal.euro_beta,
  };
}

const inputStyle = {
  background: "rgba(255,255,255,0.1)",
  border: "1px solid rgba(255,255,255,0.2)",
  borderRadius: 6,
  color: "#fff",
  padding: "0.4rem 0.6rem",
  width: 90,
  fontSize: "0.95rem",
};

const rowStyle = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "1rem",
  padding: "0.35rem 0",
  fontSize: "0.9rem",
  color: "#ccc",
};

const btnStyle = {
  padding: "0.5rem 1.4rem",
  borderRadius: 8,
  border: "none",
  cursor: "pointer",
  fontSize: "0.95rem",
  fontWeight: 600,
};

function Field({ label, hint, value, onChange, unit }) {
  return (
    <div style={rowStyle}>
      <span>
        {label}{" "}
        {hint && <span style={{ fontSize: "0.75rem", color: "#888" }}>{hint}</span>}
      </span>
      <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <input
          type="number"
          style={inputStyle}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <span style={{ color: "#888", fontSize: "0.8rem" }}>{unit}</span>
      </span>
    </div>
  );
}

export default function CalibrationWizard({
  onComplete,
  onPreview,
  wsConnected,
  liveDistance,
  livePixelWidth,
}) {
  const [step, setStep] = useState(1);
  const [cal, setCal] = useState(loadCalibration);
  const [knownDistance, setKnownDistance] = useState(70);
  const [captures, setCaptures] = useState([]);   // [{distance_cm, pixel_width}]

  function set(key, val) {
    setCal((c) => ({ ...c, [key]: val }));
  }

  function handleCapture() {
    if (!livePixelWidth || knownDistance <= 0) return;
    setCaptures((c) => [
      ...c,
      { distance_cm: knownDistance, pixel_width: livePixelWidth, tz: liveDistance },
    ]);
  }

  function computeFx() {
    if (captures.length === 0) return 0;
    const tag_size_cm = cal.tag_size_mm / 10;
    const vals = captures.map(({ distance_cm, pixel_width }) =>
      (pixel_width * distance_cm) / tag_size_cm
    );
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return Math.round(avg);
  }

  function handleStep2Complete() {
    const fx = captures.length > 0 ? computeFx() : 0;
    const updatedCal = fx > 100 ? { ...cal, fx, fy: fx } : cal;
    if (fx > 100) setCal(updatedCal);
    onPreview?.(updatedCal);   // push calibrated fx to backend so Step 3 shows real distance
    setStep(3);
  }

  function handleFinish() {
    saveCalibration(cal);
    onComplete(cal);
  }

  const tagDetected = livePixelWidth != null && livePixelWidth > 0;
  const canCapture = wsConnected && tagDetected && knownDistance > 0;

  const overlayStyle = {
    position: "fixed", inset: 0,
    background: "rgba(0,0,0,0.85)",
    display: "flex", alignItems: "center", justifyContent: "center",
    zIndex: 1000,
    backdropFilter: "blur(4px)",
  };

  const boxStyle = {
    background: "#1e1e1e",
    border: "1px solid rgba(255,255,255,0.15)",
    borderRadius: 12,
    padding: "2rem",
    width: 440,
    color: "#eee",
    maxHeight: "90vh",
    overflowY: "auto",
  };

  return (
    <div style={overlayStyle}>
      <div style={boxStyle}>

        <div style={{ marginBottom: "1.2rem" }}>
          <span style={{ fontSize: "0.8rem", color: "#888" }}>Step {step} of 3</span>
          <h2 style={{ margin: "0.3rem 0 0", fontSize: "1.2rem" }}>
            {step === 1 && "Physical Measurements"}
            {step === 2 && "Camera Calibration"}
            {step === 3 && "Verify Distance"}
          </h2>
        </div>

        {/* ── Step 1 ── */}
        {step === 1 && (
          <>
            <p style={{ color: "#aaa", fontSize: "0.85rem", marginBottom: "1rem" }}>
              Measure with a ruler. Saved between sessions.
            </p>
            <Field
              label="Printed tag size" hint="(square side)"
              value={cal.tag_size_mm} onChange={(v) => set("tag_size_mm", v)} unit="mm"
            />
            <div style={{ borderTop: "1px solid rgba(255,255,255,0.06)", margin: "0.6rem 0" }} />
            <Field
              label="Screen width" hint="(displayed image, physical)"
              value={cal.screen_width_cm} onChange={(v) => set("screen_width_cm", v)} unit="cm"
            />
            <Field
              label="Screen height" hint="(displayed image, physical)"
              value={cal.screen_height_cm} onChange={(v) => set("screen_height_cm", v)} unit="cm"
            />
            <div style={{ borderTop: "1px solid rgba(255,255,255,0.06)", margin: "0.6rem 0" }} />
            <Field
              label="Camera → top of screen" hint="(vertical — lens down to top edge)"
              value={cal.camera_to_screen_top_cm} onChange={(v) => set("camera_to_screen_top_cm", v)} unit="cm"
            />
            <Field
              label="Camera → screen center" hint="(horizontal, usually 0)"
              value={cal.camera_to_screen_x_cm} onChange={(v) => set("camera_to_screen_x_cm", v)} unit="cm"
            />
            <div style={{ borderTop: "1px solid rgba(255,255,255,0.06)", margin: "0.6rem 0" }} />
            <Field
              label="Tag → eye level" hint="(tag center down to eye level)"
              value={cal.tag_to_eye_y_cm} onChange={(v) => set("tag_to_eye_y_cm", v)} unit="cm"
            />
            <Field
              label="Tag → eye depth" hint="(forehead to eye plane, ~2cm)"
              value={cal.tag_to_eye_z_cm} onChange={(v) => set("tag_to_eye_z_cm", v)} unit="cm"
            />
            <div style={{ marginTop: "1.5rem", textAlign: "right" }}>
              <button
                style={{ ...btnStyle, background: "#3a8ef6", color: "#fff" }}
                onClick={() => setStep(2)}
              >
                Next →
              </button>
            </div>
          </>
        )}

        {/* ── Step 2 ── */}
        {step === 2 && (
          <>
            <p style={{ color: "#aaa", fontSize: "0.85rem", marginBottom: "1.2rem" }}>
              Sit at your normal playing position wearing the tag.
              Measure the distance from your webcam lens to your forehead with a tape measure,
              enter it below, then press Capture.
            </p>

            {!wsConnected && (
              <p style={{ color: "#f87", fontSize: "0.85rem", marginBottom: "0.8rem" }}>
                ⚠ Backend not connected — start the Python server first.
              </p>
            )}

            <Field
              label="My distance from camera"
              value={knownDistance}
              onChange={setKnownDistance}
              unit="cm"
            />

            <div style={{
              marginTop: "1rem",
              padding: "0.75rem 1rem",
              background: "rgba(255,255,255,0.04)",
              borderRadius: 8,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}>
              <span style={{ fontSize: "0.85rem", color: "#aaa" }}>
                {wsConnected
                  ? tagDetected
                    ? `Tag visible — backend reading: ${liveDistance != null ? liveDistance.toFixed(1) + " cm" : "…"}`
                    : "Connected — no tag detected yet"
                  : "Waiting for backend…"}
              </span>
              <button
                style={{
                  ...btnStyle,
                  background: canCapture ? "#3a8ef6" : "rgba(255,255,255,0.08)",
                  color: canCapture ? "#fff" : "#555",
                  cursor: canCapture ? "pointer" : "not-allowed",
                  padding: "0.4rem 1rem",
                }}
                disabled={!canCapture}
                onClick={handleCapture}
              >
                Capture
              </button>
            </div>

            {captures.length > 0 && (
              <div style={{ marginTop: "0.8rem" }}>
                {captures.map((c, i) => (
                  <div key={i} style={{ fontSize: "0.82rem", color: "#6f6", padding: "0.2rem 0" }}>
                    ✓ #{i + 1} — {c.distance_cm} cm known, {c.tz?.toFixed(1)} cm raw, fx = {Math.round((c.pixel_width * c.distance_cm) / (cal.tag_size_mm / 10))}
                  </div>
                ))}
                <div style={{ fontSize: "0.8rem", color: "#888", marginTop: "0.3rem" }}>
                  Average fx: {computeFx()} — capture more for better accuracy
                </div>
              </div>
            )}

            <p style={{ fontSize: "0.75rem", color: "#666", marginTop: "1rem" }}>
              Can skip if you just want to use the default focal length estimate (70° FOV).
            </p>

            <div style={{ marginTop: "1.2rem", display: "flex", justifyContent: "space-between" }}>
              <button
                style={{ ...btnStyle, background: "rgba(255,255,255,0.08)", color: "#aaa" }}
                onClick={() => setStep(1)}
              >
                ← Back
              </button>
              <button
                style={{ ...btnStyle, background: "#3a8ef6", color: "#fff" }}
                onClick={handleStep2Complete}
              >
                {captures.length > 0 ? "Next →" : "Skip →"}
              </button>
            </div>
          </>
        )}

        {/* ── Step 3 ── */}
        {step === 3 && (
          <>
            <p style={{ color: "#aaa", fontSize: "0.85rem", marginBottom: "1.2rem" }}>
              Sit at your normal playing distance wearing the tag.
              The readout should match a tape measure.
            </p>
            <div style={{
              textAlign: "center",
              padding: "1.5rem 0",
              fontSize: "2.8rem",
              fontWeight: 700,
              color: tagDetected ? "#6f6" : "#888",
            }}>
              {tagDetected && liveDistance != null
                ? `${liveDistance.toFixed(1)} cm`
                : "No tag detected"}
            </div>
            <p style={{ textAlign: "center", color: "#888", fontSize: "0.8rem" }}>
              fx: {cal.fx > 0 ? cal.fx : "default estimate (70° FOV)"}
            </p>
            <div style={{ marginTop: "1.5rem", display: "flex", justifyContent: "space-between" }}>
              <button
                style={{ ...btnStyle, background: "rgba(255,255,255,0.08)", color: "#aaa" }}
                onClick={() => { setCaptures([]); setStep(2); }}
              >
                ← Redo
              </button>
              <button
                style={{ ...btnStyle, background: "#3a8ef6", color: "#fff" }}
                onClick={handleFinish}
              >
                Done ✓
              </button>
            </div>
          </>
        )}

      </div>
    </div>
  );
}
