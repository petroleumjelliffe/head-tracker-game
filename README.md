# Head-tracked 3D Board Game Viewer (Vibe-coded)

Side note: my first foray into vibe coding!  I'm working on a few projects I've had kicking around in my head for a while.

## Description

A head tracked viewer for a treaty game board. Move your head closer to the screen to zoom in move your head side to side to change viewing angle. Just like in real life.

This adds a level of immersion that they need for a clunky 3-D goggle headset. It's surprisingly effective, requires a little bit of fine-tuning.

## Setup

The app has two parts: a Python backend (webcam capture + AprilTag pose
detection) and a Vite/React frontend (the 3D viewer). Run both at once.

### Backend (Python)

From the repo root, create and activate a virtual environment, then install
the dependencies:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r backend/requirements.txt
```

> **Note:** `pupil-apriltags` and `opencv-python` may not have prebuilt wheels
> for very new Python versions (e.g. 3.14). If `pip install` tries to compile
> from source and fails, create the venv with Python 3.11 instead
> (`python3.11 -m venv .venv`).

Run the backend from **inside the `backend/` directory** (its imports are flat,
e.g. `from bundle import ...`, so it must be launched from there):

```bash
cd backend
uvicorn main:app --reload
```

The backend listens on http://localhost:8000 and serves the WebSocket at
`ws://localhost:8000/ws`.

### Frontend (Vite/React)

In a **separate terminal**, from the repo root:

```bash
npm install      # first time only
npm run dev
```

Vite prints the local URL when it starts (http://localhost:5173 by default; it
auto-picks the next free port if that one is taken). Open it in your browser
with the backend still running.

# Built With
Using ChatGPT-5, I described the general idea and asked for a project scaffold. We got it working on Safari if you want step-by-step from your face detection to the scene.

# Vibe Coding Notes
Duration: ~3 hours, start to finish.

As I played around with it, I realized the camera motion needed to be changed instead of rotating the camera around the origin when I move my head I need to translate it side to side. By moving up and down, I realized I was centered on the floor and so I added the camera height, not a fire along the way we added some sliders to help debug the exact parameter values.

# Original Inspipration
Way back in the year two thousand... and seven, before the Nintendo Switch there was the Wii.  A man named Johnny Lee had the genius idea to reverse the motion sensing abilities of the Wiimote, and use it to track your head's position instead of the Wiimote's.  

[The Demo video explains itself](https://www.youtube.com/watch?v=Jd3-eiid-Uw)

There's  ascene with targets you can walk around, and another showing paralllax effects of looking out a room window.  No 3d goggles, no stereo scopy needed.

I always thought this was such an impressive effect, but never saw it get used elsewhere.  Now that front cameras and face tracking code are comon place and trivial, i thought I'd give it a go.

