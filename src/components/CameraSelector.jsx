import React, { useState } from "react";

const BACKEND = "http://localhost:8000";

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
  width: 400,
  color: "#eee",
};
const btnStyle = {
  padding: "0.5rem 1.4rem",
  borderRadius: 8,
  border: "none",
  cursor: "pointer",
  fontSize: "0.95rem",
  fontWeight: 600,
};

export default function CameraSelector({ currentIndex, onSelect, onClose }) {
  const [cameras, setCameras] = useState(null);
  const [detecting, setDetecting] = useState(false);
  const [selected, setSelected] = useState(currentIndex);
  const [error, setError] = useState(null);

  async function handleDetect() {
    setDetecting(true);
    setError(null);
    try {
      const resp = await fetch(`${BACKEND}/cameras`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      setCameras(data.cameras);
      const readable = data.cameras.filter((c) => c.readable);
      if (readable.length > 0 && !readable.find((c) => c.index === selected)) {
        setSelected(readable[0].index);
      }
    } catch {
      setError("Backend not reachable — start uvicorn first.");
    } finally {
      setDetecting(false);
    }
  }

  const readable = cameras?.filter((c) => c.readable) ?? [];
  const blocked = cameras?.filter((c) => !c.readable) ?? [];
  const permissionDenied = cameras !== null && readable.length === 0;

  return (
    <div style={overlayStyle}>
      <div style={boxStyle}>
        <h2 style={{ margin: "0 0 0.4rem", fontSize: "1.2rem" }}>Select Camera</h2>
        <p style={{ color: "#888", fontSize: "0.82rem", margin: "0 0 1.2rem", lineHeight: 1.5 }}>
          Click <strong style={{ color: "#ccc" }}>Detect</strong> to scan for cameras.
          macOS will prompt VS Code for camera access — click{" "}
          <strong style={{ color: "#ccc" }}>Allow</strong>, then{" "}
          <strong style={{ color: "#ccc" }}>Retry</strong> if no cameras appear.
        </p>

        {error && (
          <p style={{ color: "#f87", fontSize: "0.85rem", marginBottom: "0.8rem" }}>⚠ {error}</p>
        )}

        {cameras === null ? (
          <div style={{ textAlign: "center", padding: "0.5rem 0 1.2rem" }}>
            <button
              style={{ ...btnStyle, background: "#3a8ef6", color: "#fff" }}
              disabled={detecting}
              onClick={handleDetect}
            >
              {detecting ? "Detecting…" : "Detect Cameras"}
            </button>
          </div>
        ) : permissionDenied ? (
          <div style={{ marginBottom: "1rem" }}>
            <p style={{ color: "#f87", fontSize: "0.85rem", marginBottom: "0.5rem" }}>
              No readable cameras — permission may have been denied.
            </p>
            {blocked.length > 0 && (
              <p style={{ color: "#aaa", fontSize: "0.82rem", marginBottom: "0.8rem" }}>
                {blocked.length} device(s) found but frames could not be read.
                Open System Settings → Privacy &amp; Security → Camera and enable VS Code.
              </p>
            )}
            <button
              style={{ ...btnStyle, background: "rgba(255,255,255,0.1)", color: "#ccc" }}
              disabled={detecting}
              onClick={handleDetect}
            >
              {detecting ? "Detecting…" : "Retry"}
            </button>
          </div>
        ) : (
          <div style={{ marginBottom: "1rem" }}>
            {readable.map((cam) => (
              <label
                key={cam.index}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.75rem",
                  padding: "0.6rem 0.8rem",
                  marginBottom: "0.4rem",
                  background: selected === cam.index
                    ? "rgba(58,142,246,0.15)"
                    : "rgba(255,255,255,0.04)",
                  border: `1px solid ${selected === cam.index
                    ? "rgba(58,142,246,0.4)"
                    : "rgba(255,255,255,0.08)"}`,
                  borderRadius: 8,
                  cursor: "pointer",
                  fontSize: "0.9rem",
                }}
              >
                <input
                  type="radio"
                  name="camera"
                  value={cam.index}
                  checked={selected === cam.index}
                  onChange={() => setSelected(cam.index)}
                />
                <span style={{ flex: 1 }}>
                  {cam.name || `Camera ${cam.index}`}
                  <span style={{ color: "#666", fontSize: "0.78rem", marginLeft: 8 }}>
                    index {cam.index}
                  </span>
                </span>
                <span style={{ color: "#6f6", fontSize: "0.8rem" }}>● live</span>
              </label>
            ))}
            {blocked.length > 0 && (
              <p style={{ color: "#666", fontSize: "0.78rem", marginTop: "0.4rem" }}>
                {blocked.length} virtual/blocked device(s) not shown.
              </p>
            )}
            <button
              style={{
                ...btnStyle,
                background: "rgba(255,255,255,0.06)",
                color: "#888",
                fontSize: "0.82rem",
                padding: "0.3rem 0.9rem",
                marginTop: "0.5rem",
              }}
              disabled={detecting}
              onClick={handleDetect}
            >
              {detecting ? "Detecting…" : "Retry"}
            </button>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: "0.5rem" }}>
          <button
            style={{ ...btnStyle, background: "rgba(255,255,255,0.08)", color: "#aaa" }}
            onClick={onClose}
          >
            Cancel
          </button>
          {readable.length > 0 && (
            <button
              style={{ ...btnStyle, background: "#3a8ef6", color: "#fff" }}
              onClick={() => onSelect(selected)}
            >
              Use Camera {selected}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
