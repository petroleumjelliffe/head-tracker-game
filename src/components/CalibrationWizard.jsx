import React, { useState } from "react";

const STORAGE_KEY = "apriltag_calibration";

const DEFAULTS = {
  tag_size_mm: 89,
  screen_width_cm: 60,
  screen_height_cm: 34,
  camera_to_screen_y_cm: 20,
  camera_to_screen_x_cm: 0,
  tag_to_eye_y_cm: 10,
  tag_to_eye_z_cm: 2,
  fx: 0,
  fy: 0,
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

function saveCalibration(cal) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cal));
}

// eslint-disable-next-line react-refresh/only-export-components
export function toBackendConfig(cal) {
  return {
    tag_size_m: cal.tag_size_mm / 1000,
    fx: cal.fx,
    fy: cal.fy || cal.fx,
    camera_to_screen_x_cm: cal.camera_to_screen_x_cm,
    camera_to_screen_y_cm: cal.camera_to_screen_y_cm,
    tag_to_eye_y_cm: cal.tag_to_eye_y_cm,
    tag_to_eye_z_cm: cal.tag_to_eye_z_cm,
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
  padding: "0.3rem 0",
  fontSize: "0.9rem",
  color: "#ccc",
};

function Field({ label, hint, value, onChange, unit }) {
  return (
    <div style={rowStyle}>
      <span>
        {label}{" "}
        <span style={{ fontSize: "0.75rem", color: "#888" }}>{hint}</span>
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

const CAPTURE_DISTANCES = [30, 60, 90];

const btnStyle = {
  padding: "0.5rem 1.4rem",
  borderRadius: 8,
  border: "none",
  cursor: "pointer",
  fontSize: "0.95rem",
  fontWeight: 600,
};

export default function CalibrationWizard({
  onComplete,
  wsConnected,
  liveDistance,
  livePixelWidth,
}) {
  const [step, setStep] = useState(1);
  const [cal, setCal] = useState(loadCalibration);
  const [captures, setCaptures] = useState([]);

  function set(key, val) {
    setCal((c) => ({ ...c, [key]: val }));
  }

  function handleCapture(distanceCm) {
    if (liveDistance == null || livePixelWidth == null) return;
    setCaptures((c) => [
      ...c.filter((x) => x.distance_cm !== distanceCm),
      { distance_cm: distanceCm, measured_tz: liveDistance, pixel_width: livePixelWidth },
    ]);
  }

  function computeFx() {
    if (captures.length < 1) return 0;
    const tag_size_cm = cal.tag_size_mm / 10;
    const fxValues = captures.map(
      ({ distance_cm, pixel_width }) => pixel_width * distance_cm / tag_size_cm
    );
    const sorted = [...fxValues].sort((a, b) => a - b);
    return Math.round(sorted[Math.floor(sorted.length / 2)]);
  }

  function handleStep2Complete() {
    const fx = computeFx();
    if (fx > 100) {
      setCal((c) => ({ ...c, fx, fy: fx }));
    }
    setStep(3);
  }

  function handleFinish() {
    const final = { ...cal };
    saveCalibration(final);
    onComplete(final);
  }

  const overlayStyle = {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,0.85)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
    backdropFilter: "blur(4px)",
  };

  const boxStyle = {
    background: "#1e1e1e",
    border: "1px solid rgba(255,255,255,0.15)",
    borderRadius: 12,
    padding: "2rem",
    width: 420,
    color: "#eee",
    maxHeight: "90vh",
    overflowY: "auto",
  };

  return (
    <div style={overlayStyle}>
      <div style={boxStyle}>
        <div style={{ marginBottom: "1.2rem" }}>
          <span style={{ fontSize: "0.8rem", color: "#888" }}>
            Step {step} of 3
          </span>
          <h2 style={{ margin: "0.3rem 0 0", fontSize: "1.2rem" }}>
            {step === 1 && "Physical Measurements"}
            {step === 2 && "Camera Calibration"}
            {step === 3 && "Verify Distance"}
          </h2>
        </div>

        {step === 1 && (
          <>
            <p style={{ color: "#aaa", fontSize: "0.85rem", marginBottom: "1rem" }}>
              Measure with a ruler. These values are saved between sessions.
            </p>
            <Field label="Printed tag size" hint="(square side)" value={cal.tag_size_mm} onChange={(v) => set("tag_size_mm", v)} unit="mm" />
            <Field label="Screen width" hint="(ruler)" value={cal.screen_width_cm} onChange={(v) => set("screen_width_cm", v)} unit="cm" />
            <Field label="Screen height" hint="(ruler)" value={cal.screen_height_cm} onChange={(v) => set("screen_height_cm", v)} unit="cm" />
            <Field label="Camera → screen center" hint="(vertical)" value={cal.camera_to_screen_y_cm} onChange={(v) => set("camera_to_screen_y_cm", v)} unit="cm" />
            <Field label="Camera → screen center" hint="(horizontal offset)" value={cal.camera_to_screen_x_cm} onChange={(v) => set("camera_to_screen_x_cm", v)} unit="cm" />
            <Field label="Tag → eye level" hint="(vertical)" value={cal.tag_to_eye_y_cm} onChange={(v) => set("tag_to_eye_y_cm", v)} unit="cm" />
            <Field label="Tag → eye depth" hint="(forehead to eye)" value={cal.tag_to_eye_z_cm} onChange={(v) => set("tag_to_eye_z_cm", v)} unit="cm" />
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

        {step === 2 && (
          <>
            <p style={{ color: "#aaa", fontSize: "0.85rem", marginBottom: "1rem" }}>
              Hold the tag flat, facing the camera, at each distance. Press Capture.
            </p>
            {!wsConnected && (
              <p style={{ color: "#f87", fontSize: "0.85rem" }}>
                ⚠ Backend not connected. Start the Python server first.
              </p>
            )}
            {CAPTURE_DISTANCES.map((d) => {
              const done = captures.find((c) => c.distance_cm === d);
              return (
                <div
                  key={d}
                  style={{
                    ...rowStyle,
                    borderBottom: "1px solid rgba(255,255,255,0.06)",
                    paddingBottom: "0.5rem",
                    marginBottom: "0.5rem",
                  }}
                >
                  <span>
                    Hold at exactly <strong>{d} cm</strong>
                  </span>
                  {done ? (
                    <span style={{ color: "#6f6" }}>
                      ✓ {done.measured_tz.toFixed(1)} cm
                    </span>
                  ) : (
                    <button
                      style={{
                        ...btnStyle,
                        background: "rgba(255,255,255,0.12)",
                        color: "#fff",
                        padding: "0.3rem 0.9rem",
                      }}
                      onClick={() => handleCapture(d)}
                      disabled={!wsConnected || liveDistance == null || livePixelWidth == null}
                    >
                      Capture
                    </button>
                  )}
                </div>
              );
            })}
            <p style={{ fontSize: "0.75rem", color: "#888", marginTop: "0.5rem" }}>
              Live tz: {liveDistance != null ? `${liveDistance.toFixed(1)} cm` : "—"}
            </p>
            <div style={{ marginTop: "1.5rem", display: "flex", justifyContent: "space-between" }}>
              <button
                style={{ ...btnStyle, background: "rgba(255,255,255,0.08)", color: "#aaa" }}
                onClick={() => setStep(1)}
              >
                ← Back
              </button>
              <button
                style={{
                  ...btnStyle,
                  background: captures.length >= 2 ? "#3a8ef6" : "#333",
                  color: captures.length >= 2 ? "#fff" : "#666",
                }}
                disabled={captures.length < 2}
                onClick={handleStep2Complete}
              >
                Next →
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <p style={{ color: "#aaa", fontSize: "0.85rem", marginBottom: "1.2rem" }}>
              Stand at your normal playing distance and measure it. The readout
              below should match.
            </p>
            <div
              style={{
                textAlign: "center",
                padding: "1.5rem 0",
                fontSize: "2.5rem",
                fontWeight: 700,
                color: liveDistance != null ? "#6f6" : "#888",
              }}
            >
              {liveDistance != null
                ? `${liveDistance.toFixed(1)} cm`
                : "No tag detected"}
            </div>
            <p style={{ textAlign: "center", color: "#888", fontSize: "0.8rem" }}>
              fx computed:{" "}
              {cal.fx > 0 ? cal.fx : "using default estimate"}
            </p>
            <div style={{ marginTop: "1.5rem", display: "flex", justifyContent: "space-between" }}>
              <button
                style={{ ...btnStyle, background: "rgba(255,255,255,0.08)", color: "#aaa" }}
                onClick={() => {
                  setCaptures([]);
                  setStep(2);
                }}
              >
                ← Redo calibration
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
