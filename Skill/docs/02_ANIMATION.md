# How to animate

## Time
- At 30 fps one second is 30 frames. Convert every narration time to a frame before keying.
- Set the range with `animation.set_range`, move with `animation.set_frame`.

## Keys
- `animation.keyframe_set {id, path, frame, value, interpolation}`. Paths include `position.x`, `position.y`, `rotation.y`, `scaling.x`, `visibility`.
- Use `ease_in_out` for most movement, `ease_out` for something arriving, `ease_in` for something leaving, `linear` only for steady machines, `bounce` or `elastic` sparingly for comedy.

## Make it feel alive
- **Anticipation:** a small move the other way before a big action (crouch before a jump).
- **Follow-through:** head, arms, cape and hair settle a few frames after the body stops.
- **Offset the parts:** do not start the head, arms and body on the same frame. Two or three frames apart is enough.
- **Holds are not frozen:** breathing, a weight shift, a blink, a glance.
- **Arcs:** hands and heads move in curves, not straight lines.
- Blink every 2 to 4 seconds. Look before you turn: eyes and head lead, body follows.

## Useful tools
- `character.walk_path` for walking and running, `character.action` for jump, wave, sit and idle.
- `animation.generate_walk_cycle`, `animation.save_clip` and `animation.apply_clip` to reuse motion (change the timing for each character).
- `object.animate_in_out` for props that appear or leave.
- Rigged characters: `rig.auto_rig`, `rig.create_ik`, `rig.key_pose`, `rig.mirror_pose`.

## Acting to the narration
For every sentence decide: the pose, the face, the eye direction and one gesture. Change them on the stressed word, not after it.

## Check your work
`render.storyboard` shows many frames at once. Look for: sliding feet, limbs passing through the body, characters facing the wrong way, expressions that do not match the words, and anything that stops dead.
