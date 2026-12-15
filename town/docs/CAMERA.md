# Camera and shot decisions (read when you plan each place)

Default: a player camera, not an interview. A test built with one person at eye level on a long lens felt dead (66 % one person, 54 % close-ups). The hits: 25-60 % of shots with 2+ people, 7-15 % close-ups, wide lens, camera often above head height, the place and its people in the picture. Re-shooting with a player camera took two-or-more-people frames from 0 to 44 %.

Base framing: fov 55-70, camera 7-13 studs high looking down 15-30 degrees, 9-16 studs from the subject, with the place and its people in frame. Long lens/close-ups are an accent (10-15 %), more in drama/horror.
Portrait note: the frame is only 0.5625 x its height wide, so two-shots must be tight (characters 2.5-3 studs apart) and a 30-wide set needs dist ~60.

## Shot size per sentence
| Sentence is about | Shot | Notes |
|---|---|---|
| new place, new day, crowd, "everyone" | Wide / drone | a new place needs a wide within 2 s |
| body action, physical comedy | Full | comedy reads in the long shot |
| normal narration, two characters | Medium, two-shot | the default |
| feeling, decision, spoken line | Medium pushing in; medium close-up only for the key reaction | close-ups for every feeling make a one-face video |
| punchline face, shock, twist | Close-up as a punch-in, at most 1-1.5 s, never two in a row | emphasis by contrast |
| a thing the narrator names | Insert of the object | hold 0.5 s + 0.25 s per word of text on it |
Mix: 45-55 % wide/full, 30-40 % medium, 10-15 % MCU/CU, 5-10 % inserts. Hook is the exception: a character big by 1.5 s, then pull back to show the place.

## Move or cut
Keep moving while the narration stays in the same place (glide station to station in 1.5-3 s). Cut when: the place/time changes; a punchline lands (cut or punch-in on the stressed word, hold 30+ frames); another character's reaction matters (0.8-1.5 s); an object must be read; the next framing needs a turn over 90 degrees or a size change over 3x in under 1 s.
- New picture lands on the word that names it, 0-3 frames early. Same-subject shots differ by 30+ degrees or 1.5x size.
- Keep the 180-degree line per scene; cross only with a continuous move or an insert.
- At least one visible change per sentence; no static picture over 3 s unless stillness is the point. Wide shots with life may run 3-6 s.
- Every move needs a reason (someone walks, a sound, a reveal). Move the camera instead of zooming (parallax); fov zoom only for comic crash zooms (3-5 frames). Ease in and out.
- Frames are rendered one by one with no motion blur: a pan between ~4 deg/s and a whip strobes. Travel with the subject, or turn slowly or fast.
- During a dialogue exchange hold still and cut between speakers.

| Move (engine names) | Use |
|---|---|
| craneDown / rise / dive | open a place, scale, 2.5-5 s |
| truck / drift / pushDrift | follow a walker, travel between stations |
| push / arcPush | tension, "this matters", 2-4 s |
| pull / reveal | reveal the place or the problem |
| orbit / arc / spiral | a still moment that should feel big, 20-60 degrees, never over 90 |
| sweep | transition between subjects |
| through | travel through a doorway or gap |
| punch | comic punch-in |

## Framing in 9:16
- Faces and key things inside x 120-900 px, y 240-1260 px of 1080x1920. Eyes on the upper third. Look room: a character looking right sits at x 0.38-0.42.
- Stage for the camera like theatre: whoever speaks faces the camera at ~45 degrees; arguments in pure profile hide both faces; groups open to the camera in a horseshoe, never a closed circle with backs to the lens.
- Flat drawn faces vanish in pure profile: stage meetings three-quarter or over the shoulder.
- Keep look targets within ~35 degrees of the body direction.
- Big things read big only when near: a giant 40 studs away looks normal, at ~28 with a low camera looking up it is huge.
- Send escape paths away from the camera, never through the lens.
- Seated characters' heads sit ~1.5 lower: lower the camera.
- Nothing in front of the face: check every take on a contact sheet for trees, awnings, lamps, other actors, props between camera and character.
- Captions must not cover a face: keep them in the lower third (55-80 % height).

## Building a route in the engine
One station per sentence (a `path` waypoint or a shot), timed to the first word of its sentence with `W('phrase')`. Blend yaw/pitch, never direction vectors. Never let speed drop to zero between stations. Two stations on one subject from very different angles swing it out of frame: cut instead. After a character turns, use a fixed camera position. Verify every waypoint with `town_contact_sheet` (fps 4-8 on the move).
