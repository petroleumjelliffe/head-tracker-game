# Head-tracked 3D Board Game Viewer (Vibe-coded)

Side note: my first foray into vibe coding!  I'm working on a few projects I've had kicking around in my head for a while.

## Description

A head tracked viewer for a treaty game board. Move your head closer to the screen to zoom in move your head side to side to change viewing angle. Just like in real life.

This adds a level of immersion that they need for a clunky 3-D goggle headset. It's surprisingly effective, requires a little bit of fine-tuning.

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

