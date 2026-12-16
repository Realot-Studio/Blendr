# Town Studio guide (read once per session)

You control a 3D movie editor in the user's browser. Two systems, one creative workflow:
- **Town Studio** (`town_*` tools): Roblox-style story videos with animated R6 characters, classic hand-drawn faces, cinematic lighting, a flying camera, captions, voice and music. It now also supports the editor-inspired **Studio face painter** (40+ face presets and custom face parameters), expanded outfit textures, extra hair aliases, accessories and named character recipes. Town R6 actors still use the Town body and animation system.
- **Blendr editor** (the plain tools: `create_character`, `spawn_avatar`, `style_avatar`, `set_expression`, `add_prop`, `lighting_preset`, `camera_move`, `render_start` ...): the editor's full skinned characters, blendshape faces, saved custom assets, props and timeline. Use it when its rigged models, custom assets or timeline fit the shot better.

**The AI may use Town, the editor, or both together.** Do not force a whole video into one system. Pick the best tool for each shot, and keep one shared cast/look bible (character names, skin tone, hair shape/colour, outfit, accessories and expression style) so recurring characters stay recognizable. If both systems are used in one video, render their shots in their own renderer, then join/composite the clips in story order. The two renderers are separate; a saved custom editor character is not automatically imported as the same rigged mesh into Town, so recreate its look with a Town `character` / `outfit` preset when needed.

## Craft references (call `town_help topic=...`, read each only at its step)
- `story`: structure, writing rules, hook, viral baseline. Read BEFORE writing the script; show the user script + checkpoint, build after their yes.
- `directing`: staging ideas per feeling, places with people, cast and faces, acting. Read when planning each place.
- `camera`: shot size per sentence, move vs cut, 9:16 framing, routes. Read when planning each place.
- `fixes`: symptom -> cause -> fix table. Read when a sheet or render looks wrong.
Rules of the road: one video = one fresh chat; plan and build place by place (get the user's OK on place 1 before the rest); one contact sheet (8-12 frames) per place; ask the user feeling-level questions (eerie or funny?), never technique; after criticism: look, change ONE thing, show the same moment again, keep the old version as another slug.

## Workflow (loop until it looks great, then render once)
0. Story first (`topic=story`): script + checkpoint with the user.
1. `town_help` (this), `town_list`, `town_catalog` (classic + Studio faces, outfit/character presets, hair, accessories, poses, moods, camera moves, TOWN shots).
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
- Faces carry the acting: change `face:` on every beat (talk/worried/shock/determine/smug/sad/rire_yeux_fermes...), pair with a pose.

## Engine API (units = studs; adult R6 = 5.2 tall; ground G = 0.3; yaw 0 = camera on +z)
- Actors: `makeR6({h, top, topCol, top2, pants, pantsCol, shoes, hair, hairCol, acc:[..], overlays:[..], face, seed})`; `kid(seed,{h})` random townsperson.
- **Editor-inspired Studio faces:** set `faceStyle:'studio'` (or use one of the named character recipes, which already selects it). Examples: `makeR6({character:'anime_heroine'})`, `makeR6({character:'rival', face:'angry'})`, or `makeR6({faceStyle:'studio', face:'starry'})`. Face presets include neutral, smile, happy, laugh, grin, joy, sparkle, love, sad, cry, sob, angry, furious, worried, scared, shock, surprised, smug, evil, sleepy, tired, deadpan, blank, wink, embarrassed, determined, gloom, cat, closed, dizzy, shy, pout, kiss, uwu, proud, yawn, teary, starry, annoyed, nervous, cutesmile and serious. Custom parameter objects can be passed as a face value. Classic Town faces remain the default unless Studio mode is requested.
- **Character recipes:** `anime_hero`, `anime_heroine`, `best_friend`, `rival`, `school_student`, `scientist`, `cozy_friend`, `fantasy_guardian`. `character` is a starting recipe; explicit `makeR6` fields override it.
- **Extra outfit presets:** `street_zip`, `goth_web`, `star_hoodie`, `corset_denim`, `black_star`, `pink_bow`, `pastel_cardigan`, `cozy_sweater`, `varsity`, `long_coat`, `blouse_skirt`, `summer_dress`, `denim_overalls`, `science_coat`. Use `makeR6({outfit:'star_hoodie', faceStyle:'studio', face:'happy'})`.
- Hair includes the Town engine's actual `long`, `bob`, `ponytail`, `twin_tails` and `braids` meshes. Editor-specific hair names such as `messy_fringe_boy`, `emo_fringe`, `fluffy_boy`, `wavy_long_bangs`, `long_straight_part`, `high_bun_wisps`, `bob_bangs` and `twin_buns` are mapped to the closest available Town mesh.
- Extra tops include cardigan, sweater, coat, blouse, varsity, webtee, starhoodie, corset, cropstar, bowcrop and tank. Extra pants include cargo, starjeans and denimshorts. Accessories include bow / flower clips, headphones, hair clips and cross, plus the existing Town accessories. Ask `town_catalog` for the live lists of Studio faces, outfits, character recipes, hair, tops, bottoms, poses and accessories.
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


### Advanced character body shapes

`makeR6({ gender: 'female', bodyShape: 'feminine', outfit: 'pink_bow' })` selects a gently tapered, rounded feminine silhouette. Use `bodyShape: 'masculine'` or `'athletic'` for a broader shoulder profile, and `'classic'` for the original block silhouette. Clothing uses the same deformed torso geometry and painted clothing atlas, so tops and dresses follow the selected torso shape. This is a stylized rig option, not a fixed body ideal; choose proportions to suit the character and costume.
