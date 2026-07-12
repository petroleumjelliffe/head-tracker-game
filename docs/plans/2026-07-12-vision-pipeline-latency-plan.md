# Vision Pipeline Latency Reduction — Plan

**Date:** 2026-07-12
**Branch:** main
**Status:** Analysis only (no code changes yet)

## Goal

Reduce end-to-end latency ("glass-to-photon") in the AprilTag head-tracking
pipeline so the diorama parallax responds tightly to head motion.

## Preference on record

Favor **low latency** over precision when tuning detection (see Step 2). Accept
some loss of corner precision and max tracking range in exchange for speed.

---

## The pipeline today (glass-to-photon path)

```
camera sensor → AVFoundation buffer → cap.read() → BGR→gray → CLAHE
→ AprilTag detect → solvePnP → EMA smooth → json.dumps → WS → React setState → 3D render
```

Everything from `cap.read()` through `send_json` runs **serially on the single
asyncio event-loop thread**, and each iteration ends with a hard
`asyncio.sleep(0.033)`. That structure — not the math — is where most latency
hides.

---

## Ranked latency sources

### 1. Stale-frame buffering — likely the biggest offender (~30–130ms)
`backend/main.py:131` calls `cap.read()` synchronously in the loop.
AVFoundation keeps an internal frame queue; because the loop processes slower
than the camera produces (sleep + detect > frame period), `read()` returns an
*old* frame from the back of the queue, not the newest one. We track the past.
`CAP_PROP_BUFFERSIZE=1` is often ignored on macOS AVFoundation, so the real fix
is a **dedicated capture thread that continuously grabs and keeps only the
latest frame**; the detector always pulls the freshest one.

### 2. The `asyncio.sleep(0.033)` cap — up to 33ms + halves throughput
`backend/main.py:188` hard-caps to ~30fps and adds pure dead time every
iteration. Should be paced by camera frame availability, not a fixed sleep.

### 3. Synchronous capture + detect block the event loop
`cap.read()` and `detect_pose()` are blocking CPU calls inside a coroutine.
While they run, nothing else on the loop moves (config recv, send). Move
detection to `asyncio.to_thread`/executor so capture, detect, and send pipeline.

### 4. `quad_decimate=1.0` — full-res detection is the slowest setting (~10–30ms)
`backend/detector.py:9`. `quad_decimate=2.0` typically gives **2–4× faster
detection** at the cost of some corner precision / max range. For a close-range
head tracker with large bundle tags, usually a great trade.

### 5. Capture resolution unbounded
`CAP_PROP_FRAME_WIDTH/HEIGHT` are never set, so cvtColor + CLAHE + detect may
run on 720p/1080p. Cost scales with pixel count. Capping to 640×480 cuts every
downstream stage quadratically.

### 6. CLAHE every frame (~1–4ms)
`backend/detector.py:129` runs full-frame CLAHE unconditionally. Useful in poor
light, pure cost otherwise — make conditional or drop.

### 7. EMA smoothing lag — perceived latency (~60ms @ 30fps)
`ALPHA=0.35` (`backend/main.py:125`) is a first-order lag ≈ (1−α)/α ≈ 1.9
frames. A **One-Euro filter** gives a strictly better jitter/lag trade-off:
smooths hard when still, barely lags on fast head motion — the standard choice
for head tracking.

### 8. React setState as the render transport
`src/hooks/useAprilTagTracking.js:58-78` fires ~8 `setState`s per message → a
React reconcile per frame. The 3D transform should be driven from a `ref` read
in a rAF loop, with React state reserved for UI overlays. Opens the door to
**client-side extrapolation** (predict forward by measured end-to-end latency)
to visually cancel remaining lag.

### 9. Debug payload serialization
`tag_corners` ships raw per-tag corner arrays every frame via `json.dumps` on
the loop thread. Fine for debugging, but gate behind a flag for the hot path.

---

## Proposed plan (ordered by impact ÷ effort)

- **Step 0 — Instrument first.** ✅ *Done.* Env-gated `Profiler`
  (`backend/profiling.py`, enable with `PIPELINE_PROFILE=1`) times each stage
  and logs a 30-frame average. See baseline below.
- **Step 1** — ✅ *Done & measured (see results below).*
  `backend/camera.py` `FrameGrabber` runs `cap.read()` on a background thread
  and serves only the freshest frame (drop-to-latest) + `BUFFERSIZE=1`; the
  `sleep(0.033)` is gone and the loop is paced by frame availability;
  `detect_pose` runs via `asyncio.to_thread`. The `capture` profiler stage is
  replaced by `wait` (time blocked waiting for a fresh frame). (Kills sources
  1, 2, 3 — the bulk of true latency.)
- **Step 2** — ✅ *Done & measured (see results below).* `quad_decimate=2.0`,
  capture capped to 640×480, CLAHE conditional. All three tunable via env
  (`PIPELINE_QUAD_DECIMATE`, `PIPELINE_CAM_WIDTH`/`HEIGHT`, `PIPELINE_CLAHE`).
  (Sources 4, 5, 6 — "favor low latency" tuning.) **Note:** capping resolution
  invalidates a previously calibrated `fx` (it's pixel-based); recalibrate at
  the new resolution or clear the stored value to use the 70° FOV estimate.
- **Step 3** — ✅ *Done.* Replaced the fixed-α EMA with a One-Euro filter
  (`backend/filters.py`), speed-adaptive per-axis smoothing. Outlier gate kept
  (holds through solvePnP flips). Tune via `PIPELINE_EURO_MINCUTOFF` (jitter
  when slow) and `PIPELINE_EURO_BETA` (lag on fast motion). Also exposed as a
  live **"Smoothing β" slider** in the frontend (persisted, pushed over the WS
  config channel). Default beta = **0.2** (chosen by feel on-device); slider
  range 0–0.5. Verified: ~3.3× jitter reduction when still. (Source 7.)
- **Step 4** — ✅ *Done (extrapolation deferred).* The hook now writes pose to a
  full-rate `poseRef` that the R3F `useFrame` camera controller reads directly —
  the 3D camera no longer waits on a React render. React state (UI readouts,
  debug overlay) is throttled to ~12Hz. Debug corner arrays are gated behind a
  `send_corners` flag (on only when the overlay is open), so they're not
  serialized every frame otherwise. Latency-compensating **extrapolation was
  deliberately deferred** to avoid disturbing the β=0.2 feel just dialed in — it
  can be layered into the `useFrame` reader later. (Sources 8, 9.)

Steps 0–1 remove the bulk of *true* latency; Steps 3–4 attack *perceived*
latency.

---

## Baseline measurements (2026-07-12, MacBook Air)

Representative 30-frame averages from `PIPELINE_PROFILE=1`, tag in view:

```
capture=28.0  cvt=0.2  clahe=1.0  detect=34.3  pnp=0.1  send=0.1
work=63.6  interval=101.1  (~10 fps)
```

| Stage      | ms   | Interpretation                                              |
|------------|------|-------------------------------------------------------------|
| `detect`   | ~35  | Dominant CPU cost. Full-res, `quad_decimate=1.0`. → Step 2. |
| `capture`  | ~28  | High-res blocking `cap.read()`. → resolution cap + Step 1.  |
| `clahe`    | ~1   | Cheap; low priority.                                        |
| `cvt`      | ~0.2 | Negligible.                                                 |
| `pnp`      | ~0.1 | Negligible.                                                 |
| `send`     | ~0.1 | Negligible.                                                 |
| **work**   | ~64  | Total CPU per frame.                                        |
| **interval** | ~101 | ~10 fps. `interval − work ≈ 37ms` = `sleep(0.033)` + idle. |

Key takeaways:

1. **`detect` (~35ms) and `capture` (~28ms) are the whole budget.** cvt/clahe/
   pnp/send are noise — don't optimize them.
2. **~37ms/frame is pure dead time** from `asyncio.sleep(0.033)`. Deleting it
   alone lifts ~10 → ~15 fps (source #2).
3. **Hidden staleness (not in these numbers):** the loop runs at ~10 fps while
   the camera produces ~30 fps, so the driver buffers 2–3 frames. The detected
   frame is **~66–100ms old before processing starts**, on top of the 100ms
   interval. This is the invisible latency the capture-thread fix (source #1)
   targets, and why true glass-to-photon is likely 150–200ms+.

Projected after Steps 1–2: drop the sleep, cap resolution + `quad_decimate=2.0`
(detect ~35→~12ms, capture ~28→~10ms), capture thread serving fresh frames →
`work` ~25ms, interval bounded by the ~30 fps camera (~33ms) with **fresh**
frames. Roughly 3× the frame rate and elimination of the 66–100ms staleness.

## Step 1 results (2026-07-12, MacBook Air)

```
wait=0.1  cvt=0.1  clahe=1.0  detect=47.3  pnp=0.1  send=0.1
work=48.6  interval=50.4  (~20 fps)
```

| Metric   | Baseline | Step 1 | Change                                     |
|----------|----------|--------|--------------------------------------------|
| capture  | 28.0     | —      | Moved off critical path (background thread) |
| wait     | —        | 0.1    | Fresh frame always ready → no idle wait     |
| detect   | 34.3     | 47.3   | ↑ due to capture/detect CPU contention      |
| interval | 101      | 50     | **~2× faster (≈10 → ≈20 fps)**              |

Takeaways:

- **`wait ≈ 0.1ms`** confirms drop-to-latest is working: detection (47ms) is
  slower than the ~33ms camera period, so a fresh frame is always waiting and
  stale frames are dropped. The 66–100ms hidden staleness is **eliminated** —
  end-to-end latency improved more than the 2× throughput number alone shows.
- **`capture` left the budget** — the 28ms read + 33ms sleep (~61ms/frame) are
  gone from the critical path.
- **`detect` rose 34→47ms** because capture-decode now runs *concurrently* with
  detection (they were serial before), contending for CPU on a fanless Air.
  Step 2's resolution cap should reduce decode cost and ease this contention, so
  it should help detect twice over.
- **Now cleanly detection-bound** (`interval ≈ detect`). Step 2 (`quad_decimate`
  + resolution cap) is the direct next lever; target is the ~30 fps camera
  ceiling with low, fresh-frame latency.

## Step 2 results (2026-07-12, MacBook Air)

```
wait=30.2  cvt=0.0  clahe=0.2  detect=2.3  pnp=0.1  send=0.1
work=33.0  interval=34.4  (~29 fps)
```

| Metric   | Step 1 | Step 2 | Change                                          |
|----------|--------|--------|-------------------------------------------------|
| detect   | 47.3   | ~3     | **~15× faster** (quad_decimate 2.0 + 640×480)   |
| wait     | 0.1    | ~30    | Now blocking on the camera, not compute         |
| interval | 50     | 34.5   | **~29 fps — the camera's frame-rate ceiling**   |

Takeaways:

- **We are now camera-bound, not compute-bound.** Detection finishes in ~3ms,
  then the loop blocks ~30ms for the next camera frame (`wait`). Real CPU work
  per frame is only ~4ms; ~30ms/frame is idle headroom.
- **Full journey: ~10 → ~29 fps (~3×), and a larger latency reduction** once the
  eliminated 66–100ms staleness is counted. End-to-end is now ≈ one camera frame
  (~34ms) + ~4ms compute + fresh frames.

### Remaining levers (now that compute is nearly free)

1. **Faster camera FPS** — the only remaining latency lever, but **not a free
   code change** (probed 2026-07-12):
   - The **built-in MacBook camera is hard-locked at 30 fps** — requesting 60 fps
     (even 640×480 + MJPG) measured exactly 30.0 fps. We're already at its ceiling.
   - OpenCV's **AVFoundation backend ignores FOURCC** (`fourcc` reads back as -1),
     so MJPG can't be forced. Since most 60 fps USB webcams only expose 60 fps in
     MJPG, an external cam may still get stuck at 30 fps through OpenCV on macOS.
   - Reliable 60 fps therefore likely requires **capturing via AVFoundation
     directly (Swift)** for real format/fps control — see the native-app section.
2. **Buy back precision for free** — detect can grow to ~30ms before it costs
   frame rate, so raise resolution (e.g. 960×540) or lower `quad_decimate`
   toward 1.0 to recover corner precision / range at zero latency cost (via the
   env knobs). Requires recalibrating `fx`.

## Risk to watch

With "favor low latency" tuning, watch for **tracking dropout at distance**:
smaller effective resolution + decimation means bundle tags need more pixels to
stay detected. If it loses lock when leaning back, walk `quad_decimate` /
resolution back first.

---

## Would another language or a native app help?

Short answer: **not much for the CV math, but potentially yes for the
transport/render hop — and only *after* the architectural fixes above.**

### Why a language rewrite alone buys little

The heavy compute is already native C/C++:

- `cvtColor`, `CLAHE`, `solvePnP` → OpenCV (C++)
- AprilTag detection → the AprilRobotics C library (releases the GIL)
- Camera capture → AVFoundation via OpenCV's C++ backend

Python is only orchestration glue. The dominant latency sources in this plan —
stale buffering (#1), the sleep cap (#2), serial processing (#3), EMA lag (#7) —
are **architectural, not language-bound**. Rewriting the pipeline in Rust or
C++ before fixing the architecture would just reproduce the same latency in a
faster language. Fix the architecture (Steps 0–1) and Python captures most of
the achievable win, because the per-frame Python overhead (object creation,
asyncio) is small next to camera acquisition + detection time.

### Where native genuinely helps

1. **Removing the WS + browser render hop.** Today the path is
   Python → JSON → WebSocket → browser → React → three.js/WebGL. A single-process
   native app (capture → detect → render in one address space) removes JSON
   serialization (#9), the socket, and the browser compositor's vsync latency,
   and lets us share one frame timestamp end-to-end for real measurement and
   prediction. This is the strongest structural argument for going native —
   worth ~1–2 frames.

2. **Direct camera acquisition.** Native AVFoundation
   (`AVCaptureVideoDataOutputSampleBufferDelegate`) delivers each frame with a
   presentation timestamp the instant the sensor produces it — no polling, no
   OpenCV buffer queue. That attacks latency source #1 *at the source* rather
   than working around it. (The Python capture-thread in Step 1 mitigates the
   same problem without a rewrite.)

3. **GPU preprocessing (Metal).** cvtColor/CLAHE on GPU — real but marginal;
   these stages are small.

### If we do go native, which stack

- **Swift + Metal (macOS-native)** — the natural choice here: first-class
  AVFoundation camera access and lowest-latency present path on a Mac. FFI to
  the AprilTag C lib for detection. Best camera-latency story.
- **Rust (wgpu + nokhwa + apriltag FFI)** — single portable binary, strong
  concurrency; AprilTag ecosystem less mature than Python's bindings.
- **C++ (OpenCV + AprilTag + OpenGL/Vulkan)** — most direct reuse of the
  existing native libs, most implementation effort.

Note: **ARKit face tracking is not an option** on this MacBook Air — it needs a
TrueDepth camera (iPhone/iPad Face ID hardware). The plain RGB FaceTime camera
can't do metric depth, which is exactly why this project moved to AprilTag.

### Recommendation / sequencing

Do **not** rewrite yet. Architecture before language:

1. Do Step 0 (instrument) and measure the real end-to-end budget.
2. Do Step 1 and re-measure.
3. Only if the residual latency is then dominated by the **WS/browser render
   hop** or by **camera acquisition OpenCV won't let us fix** does a native
   (Swift/Metal) rewrite become justified — and at that point it's a
   *frontend/transport* rewrite, not a CV-math rewrite.
