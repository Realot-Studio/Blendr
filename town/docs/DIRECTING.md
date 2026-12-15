# Directing, acting, cast and world (read when you plan each place)

## Staging ideas
Show it, then top it: first the viewer sees exactly what the sentence says, then push it further ("a big chicken" becomes a chicken taller than the houses). One strong idea per moment, let it land. For each sentence find 2-3 ways to show it and pick the one that is most surprising and still reads on a phone with sound off. Angles: literal and over the top; the rule in daily life (menu, sign, bus stop); contrast (calm narration over chaos, deadpan face next to chaos); the reaction (one screams, one keeps eating); the thing in the world (sign, clock, screen that says it without words).
Write the chosen idea as a comment above the shot. After planning place 1, show the user a short list of your biggest staging ideas: they are the director.

| Feeling | What works |
|---|---|
| Funny | exaggerated scale and numbers; two normal reactions, the third absurd; deadpan hold 1 s; running gag with the same sound/pose; pop in/out; comic stickers; body comedy in a wide shot, pause 0.3-0.6 s before the payoff, hold 1 s after |
| Exciting | ticking clock or countdown in the world; push-in 2-4 s on the decision; short shake on impact; slow motion once at the peak; each failed try bigger than the last |
| Mysterious | reactions before the thing; show the thing in part (shadow, glow behind a door); pull-back that reveals; text that only makes sense later |
| Eerie | stillness: everyone stops, room sound drops; many identical people (twins are the effect here); all faces turn to camera together; one practical light, slow red pulse; moods `night`/`tense` |
| Warm | `golden`/`cozy` light, slower moves, a small gesture, the one close-up on the key reaction |

## Places with personality
- The town's rule is visible in the place (what would this shop/classroom look like under the rule?).
- One landmark per place the viewer recognises on return. A revisited place shows what changed.
- Every place has its people doing what the place is for (queue, eat, work, wait), in depth (foreground, middle, background), reacting to the event 0.25 s late and staggered, calm during the punchline. Never cheering or dancing into the lens. "More is not better" is about random people and effects, not the people who belong there.
- Crowds: clone extras, no sync, switch states on beats. Keep them away from the camera lane.
- Story props from simple parts (the engine's `box/rbox/cyl/ball`, `richMat`), props that tell the story, text in the world via `canTex`/`wxText`.
- Mood per place; change only on a story turn. Faces must stay readable in every mood: if a night take is too dark, raise `TIME.<mood>.g.lift`/`gain` or add a soft warm PointLight near the actors, not harsh intensities.

## Cast and faces
- A recurring hero per channel with one signature look (one colour, one emblem or iconic piece), reused every video: save the choice in the episode config / a `cast` file in `town/episodes/`. Show 2-3 hero options as a sheet in a real place and let the user pick.
- Each main character owns one strong saturated colour, different from the others and from the place; side characters calmer tones; vary skin tones. No neon, no pattern mixes, no text on shirts.
- Side roles read from one piece (acc: police, tophat, crown, chef hat via overlays...). Check gender reads from hair + face on the cast sheet (short hair/cap reads male, long hair/bun/girl hair reads female).
- Keep the face free: no hair over eyes, no accessory hiding the mouth.
- Face dosing: calm talking face most of the time, blinks, talk-mouth switches only on real dialogue. Shock at most about twice per video. Big faces on the beat word only. On grunts/shouts use ONE strong expression face, not the talking faces (they look friendly).
- Characters near an event react 6-8 frames after it, head first, body 3-6 frames later.

## Acting without facial animation
- Pose to pose: 1-3 key poses per sentence; anticipation 4-8 frames, the move, 10-20 % overshoot, settle, then a moving hold (never a dead freeze). Poses: arms up, shock, point, shrug, hand to mouth, facepalm, head down, look up.
- Silhouette: arms in front of the torso vanish; lift them away or show three-quarter.
- Comedy in the wide shot, feelings in the medium/close shot; hold 1 s after a punchline.
- Extras: random phase, smaller motion than the hero, never in sync.
- Activity, not idle: every character does the place's job in a loop (sweeping, typing, eating, scrolling a phone).
- Walks end before the next turn starts; switch to a big pose/animation exactly on a cut. A state change inside a running shot (sit to stand, prop vanishes, teleport) pops: put a cut on that moment.
- Never partial transparency on bodies (flicker). Vanish = quick blinks, white flash, burst of small cubes that shrink. One effect at a time.
- Stickers: small, one at a time, 0.5-2 s, never over a face.

## Check before rendering
- With sound off can a viewer tell what happens in every shot?
- Does every big idea come from a script sentence? Remove noise.
- Is there at least one moment per place someone would show a friend?
