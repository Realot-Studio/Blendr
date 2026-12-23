# Characters, clothes and faces

## Dress them properly
- Dress every character so they look presentable and classic (the familiar blocky avatar look).
- Clothes, hair and colours must match personality, age, role and place. A nervous student and a confident shop owner should be recognisable from their silhouettes alone.
- Use `wardrobe.list_items`, `wardrobe.apply_outfit`, `wardrobe.equip`, `wardrobe.set_color` and `wardrobe.set_skin`. Vary background characters; never ship clones.

## Fix the fit
If hair, a hat, a cape or clothing sits badly, adjust it with `wardrobe.set_offset {id, slot, x, y, z, rx, ry, rz, scale}`.
- x, y, z move right, up and forward, as a fraction of the body part's width (0.05 is a small nudge).
- rx, ry, rz rotate in degrees. For the `back` slot the pivot is the neck: a larger rx swings a cape further out behind.
- `{reset: true}` restores the default. Pass `frame` to animate it, for example a cape lifting while the character runs.

## Faces carry the acting
- Attach a face with `face.apply {id, preset}`; browse with `face.list_presets`; fine-tune with `face.set`; animate with `face.key` or `face.animate`; lip movement with `face.talk`.
- Make faces expressive and show age and gender clearly and tastefully: eye shape and lashes, brow weight, blush, mouth style.
- Change expression on story beats, with a short transition. Add blinks and eye direction.
- The face is wrapped on the head. If you resize the head, call `face.refit`.
- Do not hide the face with a mask or large glasses unless the story needs it: the viewer must read the emotion.
