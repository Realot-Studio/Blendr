# Directing rules (always follow these)

## The frame
- **Everywhere the camera looks must have something in it.** No empty floor, blank wall or bare sky filling the shot by accident. Think in three layers: something near the lens, the subject, and something behind.
- **Frame for 9:16** (vertical) unless told otherwise.
- **Build only what the camera will show.** Do not spend objects on places no shot ever sees. A small, dense, well-dressed set looks richer than a large empty one.
- Keep faces and important actions away from the bottom quarter, where captions sit.

## A living world
- Places must feel alive. Add background people (NPCs), and give each one something that makes sense there: a vendor arranging goods, someone reading on a bench, two friends talking, a person walking a dog, a worker sweeping.
- Background characters are animated too. No statues. Offset their timing so they do not move in unison.
- Small motion sells it: drifting dust or smoke, leaves, flickering signs, a passing car, birds.
- `scene.generate_town` can give you a quick street to start from. Then restyle it so it does not look generated.

## Story first
- **The picture must show what the voice is saying, at the moment it says it.** If the narration says "she dropped the letter", we see the letter fall on that word.
- Every beat needs a clear subject, an action and an emotion.

## It must not look like AI slop
- Use good models. Search Sketchfab (`library.search_sketchfab`) and Poly Haven (`library.search_polyhaven`), preview the thumbnails, and import what fits one consistent style. Credit the creators when the licence asks for it.
- Keep one art style, one colour palette and one scale. Check scale against the character.
- Nothing floats, sinks into the floor or passes through other objects. Use `scene.snap_to_surface`.
- Avoid evenly spaced, copy-pasted, identically rotated objects. Vary position, rotation and size a little.
- No random glowing objects, no effect without a reason.

## The camera
- Prefer **one moving camera per beat** to a pile of jump cuts. Cut when the place, the subject or the time changes.
- Use cinematic moves: slow push in, pull out, pan left or right, orbit, crane up or down, truck alongside a walk, and a light hand-held sway so it feels held by a person.
- Ease every move in and out. Robotic constant-speed motion looks cheap.
- Change something visible every 2 to 4 seconds (framing, action, expression or light) so the viewer stays interested.

## Finish
The final film should look polished and cinematic. When in doubt, remove clutter and improve the light, the faces and the timing.
