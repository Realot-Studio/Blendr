# Town Studio guide (read once per session)

You control a 3D movie editor in the user's browser. Two systems, one MCP:
- **Town Studio** (`town_*` tools): Roblox-style "In This Town" story videos. R6 avatars with 47 hand-drawn expressions (faces, incl. the editor's: wink, sparkle, tears, blush, dizzy, uwu, shy...), 30+ poses, a pastel city, cinematic lighting moods, flying camera, captions, voice + music. Renders on the user's GPU, faster than real time. **Default choice for story videos.**
- **Blendr editor** (the plain tools: create_character, add_prop, lighting_preset, camera_move, render_start ...): the editor's own skinned characters with blendshape faces, props and timeline. Use it when the user wants those models; check them with `screenshot`. Town videos and editor scenes still render separately (different renderers); join the two mp4 files afterwards if the user wants one video.
- **The editor and the engine share one avatar source** (`town/engine/20_r6.js`, embedded in the editor). You may freely use either side for the other: the same body, hair, tops, accessories, expression names, wardrobe presets and ready-made characters work in both. See "Sharing the editor and the engine" below.

## Craft references (call `town_help topic=...`, read each only at its step)
- `story`: structure, writing rules, hook, viral baseline. Read BEFORE writing the script; show the user script + checkpoint, build after their yes.
- `directing`: staging ideas per feeling, places with people, cast and faces, acting. Read when planning each place.
- `camera`: shot size per sentence, move vs cut, 9:16 framing, routes. Read when planning each place.
- `fixes`: symptom -> cause -> fix table. Read when a sheet or render looks wrong.
Rules of the road: one video = one fresh chat; plan and build place by place (get the user's OK on place 1 before the rest); one contact sheet (8-12 frames) per place; ask the user feeling-level questions (eerie or funny?), never technique; after criticism: look, change ONE thing, show the same moment again, keep the old version as another slug.

## Workflow (loop until it looks great, then render once)
0. Story first (`topic=story`): script + checkpoint with the user.
1. `town_help` (this), `town_list`, `town_catalog` (faces, poses, moods, camera moves, TOWN shots).
2. Start from a model: `town_episode_read slug=library_test` (set + cast + 5 flying takes). Copy its structure.
3. Write the story: `town_episode_set slug=<id> files={...} script="narration text"` (placeholder timings) -> it saves, builds and reports errors with `file:line`.
4. **Watch it**: `town_contact_sheet fps=2` (use fps 6-8 on a fast move, or `start/end` to zoom in time). Fix with `town_episode_edit` (small str-replace) and look again. Check: no blown whites, camera never inside geometry, faces readable, moods match the story, text legible, no empty foreground.
5. Voice: the user generates it in ElevenLabs and drops the file in `town/episodes/<slug>/voice/voice.mp3` (or `.wav`). Then `town_align_words slug script="<exact narration>"` times every word to the real voice and rebuilds (cuts/captions follow the voice). Re-check with a sheet.
6. Final render: `town_render_video name=<x>` (1080x1920@30 default, voice + music mixed, H.264 mp4). Poll `town_render_status wait_s=60`.
7. QC the real file: `town_watch_video name=<x> fps=2`. Fix and re-render if needed.
8. **Present**: `town_return_video name=<x>` -> poster sheet + link; put the link in your reply (the file is on the user's computer in `town/exports/`). Do NOT render in the cloud sandbox: it takes ~15 min per 12 s; the editor does it in seconds to a minute.

Everything you save lives on the user's disk (`town/episodes/<slug>/src/*.js`, `voice/words.json`, `config.json`). Episode files concatenate in name order after the engine: `52_*` props, `60_*` sets, `70_shots.js` cast + shots, `90_render.js` page contract. Top-level names are GLOBAL across the engine: prefix your own (e.g. `lb_`), never reuse GOLD, RED, WOOD, desk, bell, PROPS, W, key, box, mesh, SHOTS...

## Cinematic rules (always)
- **Light follows the story**: set `time:'<mood>'` per shot. day (friendly), golden/cozy (warm, hopeful, resolution), sad/overcast (lonely), tense (danger), dramatic (reveal/conflict), dawn/dusk (beginnings/endings), night, storm. Change mood at story turns. Tune via `TIME.<mood>.g` (expo, tone, contrast, sat, lift, gain, vig, grain), never by cranking intensities.
- **Surfaces are never plain**: call `enrichMaterials()` at the end of `90_render.js`; build sets with `richMat('wood'|'plaster'|'brick'|'tile'|'fabric'|'carpet'|'stone'|'wallpaper', [colours], repeatX, repeatY)`, trim (skirting, crown, window frames), props (plants, lamps, globes, posters) and warm PointLights indoors (positions are world space).
- **Camera flies**: one long take per beat (2.5-5 s), moving the whole time; cut only when place/subject changes (~5 takes in 12 s). `path:[{u,at,dist,yaw,pitch,fov?,roll?}]` (Catmull-Rom) or moves `arc arcPush sweep rise dive spiral through drift push pushDrift punch craneUp craneDown truck orbit pull reveal`. `sway` (handheld, default .5), `fov0/fov1`, `ease` smooth|inout|linear|out, `dir:-1` to mirror. Land camera arrivals on the action (key actor poses at waypoint times). Portrait fov is ~35 deg horizontal: a 30-wide set needs dist ~60.
- Faces carry the acting: change `face:` on every beat (talk/worried/shock/determine/smug/sad/rire_yeux_fermes... or the editor's names: laugh joy sparkle starry sob teary furious scared evil sleepy tired gloom deadpan wink embarrassed shy nervous cat uwu closed dizzy pout kiss proud yawn annoyed cutesmile serious), pair with a pose. Stackable overlays: sueur rousseur rougeurs blush tears vein gloom + beard/glasses ones.

## Engine API (units = studs; adult R6 = 5.2 tall; ground G = 0.3; yaw 0 = camera on +z)
- Actors: `makeR6({h, top, topCol, top2, pants, pantsCol, shoes, hair, hairCol, acc:[..], overlays:[..], face, seed})`; `kid(seed,{h})` random townsperson. tops: tee hoodie jacket plaid track suit uniform dress overalls lab. tops also: sweater cardigan coat blouse varsity webtee corset cropstar bowcrop starhoodie tank. hair: messy spiky curly girl bun side buzz bald long bob ponytail twin_tails braids. acc: police tophat crown chain sash tie bowtie glasses sunglasses goggles headband hardhat headphones bow flower earrings hairclip hairclips flowerclip bowhair cross scarf backpack. Ask `town_catalog` for the full lists of faces / poses / overlays.
- Animate: `key(actor, t, {at:[x,y,z], ry, pose, face, ease:'smooth'|'out'|'in'|'linear', visible, scale})`. `at` without ease teleports (do it at cuts). ry 0 faces +z; -PI/2 faces world -x. Call `snapKeysToCuts(SHOTS)` once in 90_render.
- Timing: `W('phrase', n, end)` = onset of a phrase in words.json (throws with the phrase name if absent: check spelling/apostrophes). `WORDS` array, `DURATION`.
- Camera shot = `{t0, t1, at:[x,y,z], dist, yaw, pitch, fov?, move | path, time?, sway?}`; `TOWN.shots.aerial|street|plaza|hallLow...` are tested framings: `{...TOWN.shots.street, t0, move}`.
- Props from `52_weather.js` (copy into an episode that needs them): moneyPill(text,{h,t0}), bidPaddle, weatherLot, auctionStage, greyCloud, yardTornado, photographer, sunBeam.
- Helpers: mesh/box/rbox/cyl/ball(..., parent), canTex(w,h,draw), texMat, plastic(color,opts), wxTex/wxRedraw/wxText (text textures), popScale(u), hash(n), col('#hex').
- Page contract (`90_render.js`): define `window.renderAt(t)`, `window.DURATION`, `window.CUTS`, `window.EVENTS`, then `document.fonts.load('700 64px Poppins').then(()=>{window.renderAt(0);window.ready=true})`. Captions: `drawCaption(captionAt(CAPS,t),t)` with `CAPS=captionWords(WORDS,DURATION)`; omit for visual-only tests (`og.clearRect(0,0,VW,VH)`).
- Debug: `town_eval code="return ACTORS.length"` runs inside the engine scope.
- Set pieces: build shelves/rooms as hollow frames (a solid box swallows its contents); update matrices before baking InstancedMesh.

## Audio
Voice = ElevenLabs (the user makes it; Scruffy Duck voice id 8VJBrRk4O7tFoB5kqxa6, eleven_v4, stability 0, similarity .8, style .8, prefix `[excited] [storytelling] [fast-paced]`, ~157 wpm: 10 s ~ 26-28 words). Music bed default `town/music/bed_eleven.mp3` mixed 10.8 dB under the voice (config `music`, `music_db`; `music:false` = none). Final audio is AAC in Chrome/Edge (Opus if the browser has no AAC encoder).

## Sharing the editor and the engine (you may use both, whenever it helps)
The editor (plain tools: `spawn_avatar`, `create_character`, `style_avatar`, `set_expression`, `save_character`, library...) and Town Studio draw their R6 characters from the **same source file**, so nothing has to be rebuilt to move between them:
- **Wardrobe**: `makeR6({ outfit: 'goth_web', ... })` takes any editor outfit name (24: tee hoodie jacket plaid track suit uniform dress overalls lab cardigan sweater blouse_skirt coat varsity summer_dress pastel_hoodie denim_overalls street_zip goth_web star_hoodie corset_denim black_star pink_bow). Explicit fields (`topCol`, `hair`, `acc:[..]` are added) win over the preset. In the editor the same names go to `spawn_avatar outfit=`.
- **Ready-made characters**: `castR6('goth_girl', { face: 'wink' })`. Names: street_kid goth_girl cosmo denim_girl emo pinky jock cozy nerd sundress (`R6.cast` lists them; add your own entries there for a recurring cast).
- **Hair names** from the editor (messy_fringe_boy, emo_fringe, fluffy_boy, wavy_long_bangs, long_straight_part, high_bun_wisps, bob_bangs, twin_buns) resolve to the nearest town hair.
- **Expressions**: the editor's expression names are also town `face:` names (list above). A custom editor expression (params object) has no town twin: pick the closest named face.
- **One file**: `town/engine/20_r6.js` is the source of truth. After changing it, run `node town/sync-r6.mjs` (copies it into the editor's `r6src` block in index.html) so both sides stay identical.
- Sharing the *look* does not merge the *scenes*: editor scenes and town episodes still render separately, then join the mp4 files.
- **Body shape**: `gender: 'female'` gives the slimmer hourglass torso, thinner arms and legs and a slightly smaller head (default is the straight male R6 body). The 10 ready-made characters set it; the editor's `spawn_avatar gender=` already did.
- **Strand hair** (clumps combed along curves, much fuller than the block hair): hair names messy_fringe_boy emo_fringe fluffy_boy wavy_long_bangs long_straight_part high_bun_wisps bob_bangs twin_buns wavy_flower (long dark waves draped over the shoulders). Custom ones: add an entry to `R6.hairSpecs` (spec format documented above `strandHairGeo` in 20_r6.js); the editor picks up new entries automatically.
- **Skin**: soft baked shading (edge falloff, warm elbows and knees) is painted under every outfit in both the editor and the engine. Leg warmers: `acc: ['legwarmers:#f4f1f4']`. Pose `stand` = relaxed arms slightly away from the body.
