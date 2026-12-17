# Blendr Studio guide — unified editor and World engine

You control one Blendr Studio app and one MCP connection. The public MCP surface has only two tools: `studio_brief` (mandatory first read on every connection) and `studio_action` (the single gateway for every editor and World-engine operation). Every action name in this guide is passed as `studio_action`'s `action` value, with its arguments inside `params`; none of the action names below are separate MCP tools.

The **World** workspace exposes the full story/video engine inside the editor's main viewport: R6 characters, outfits, faces, poses, sets, props, weather, lighting moods, camera paths, captions, voice alignment, music, preview, contact sheets, rendering, review and exports. The normal 3D workspaces remain available in the same app for modeling, materials, rigs, face tools, cameras, animation, assets and the editor renderer. The app routes shared operations to the active scene automatically.

The same R6 source (`town/engine/20_r6.js`) is used by the editor and World workspace. There is one live Three.js scene graph, one WebGLRenderer, one WebGL context, one editor camera and one post-processing pipeline. World runtime content lives under the `World Scene Objects` group inside the editor's actual scene; the World workspace is a production workflow, not a second application or renderer.

## Craft references (use `studio_action` with `action="town_help"`, read each only at its step)
- `story`: structure, writing rules, hook, viral baseline. Read BEFORE writing the script; show the user script + checkpoint, build after their yes.
- `directing`: staging ideas per feeling, places with people, cast and faces, acting. Read when planning each place.
- `camera`: shot size per sentence, move vs cut, 9:16 framing, routes. Read when planning each place.
- `fixes`: symptom -> cause -> fix table. Read when a sheet or render looks wrong.
Rules of the road: one video = one fresh chat; plan and build place by place (get the user's OK on place 1 before the rest); one contact sheet (8-12 frames) per place; ask the user feeling-level questions (eerie or funny?), never technique; after criticism: look, change ONE thing, show the same moment again, keep the old version as another slug.

## Workflow (loop until it looks great, then render once)
0. Story first: call `studio_action` with `action="town_help"` and `params={"topic":"story"}`; prepare the script + checkpoint with the user.
1. Use `studio_action` with `action="town_help"`, `"town_list"` and `"town_catalog"` (faces, poses, moods, camera moves, TOWN shots).
2. Start from a model: `studio_action` with `action="town_episode_read"` and `params={"slug":"library_test"}` (set + cast + 5 flying takes). Copy its structure.
3. Write the story with `studio_action` → `action="town_episode_set"`; pass `slug`, `files` and `script` in `params` (placeholder timings) -> it saves, builds and reports errors with `file:line`.
4. **Watch it**: use `studio_action` → `action="town_contact_sheet"` with `params={"fps":2}` (use fps 6-8 on a fast move, or `start/end` to zoom in time). Fix with `action="town_episode_edit"` and look again. Check: no blown whites, camera never inside geometry, faces readable, moods match the story, text legible, no empty foreground.
5. Voice: the user generates it in ElevenLabs and drops the file in `town/episodes/<slug>/voice/voice.mp3` (or `.wav`). Then use `studio_action` → `action="town_align_words"` with the exact narration to time every word to the real voice and rebuild (cuts/captions follow the voice). Re-check with a sheet.
6. Final render: use `studio_action` → `action="town_render_video"` (1080x1920@30 default, voice + music mixed, H.264 mp4). Poll with `action="town_render_status"` and `params={"wait_s":60}.
7. QC the real file: use `studio_action` → `action="town_watch_video"` with `name` and `fps=2`. Fix and re-render if needed.
8. **Present**: use `studio_action` → `action="town_return_video"` with `name`; return the poster sheet + link in your reply (the file is stored in `town/exports/`). Do NOT render in the cloud sandbox: it takes ~15 min per 12 s; the editor does it in seconds to a minute.

Everything you save lives on the user's disk (`town/episodes/<slug>/src/*.js`, `voice/words.json`, `config.json`). Episode files concatenate in name order after the engine: `52_*` props, `60_*` sets, `70_shots.js` cast + shots, `90_render.js` page contract. Top-level names are GLOBAL across the engine: prefix your own (e.g. `lb_`), never reuse GOLD, RED, WOOD, desk, bell, PROPS, W, key, box, mesh, SHOTS...

## Cinematic rules (always)
- **Light follows the story**: set `time:'<mood>'` per shot. day (friendly), golden/cozy (warm, hopeful, resolution), sad/overcast (lonely), tense (danger), dramatic (reveal/conflict), dawn/dusk (beginnings/endings), night, storm. Change mood at story turns. Tune via `TIME.<mood>.g` (expo, tone, contrast, sat, lift, gain, vig, grain), never by cranking intensities.
- **Surfaces are never plain**: call `enrichMaterials()` at the end of `90_render.js`; build sets with `richMat('wood'|'plaster'|'brick'|'tile'|'fabric'|'carpet'|'stone'|'wallpaper', [colours], repeatX, repeatY)`, trim (skirting, crown, window frames), props (plants, lamps, globes, posters) and warm PointLights indoors (positions are world space).
- **Camera flies**: one long take per beat (2.5-5 s), moving the whole time; cut only when place/subject changes (~5 takes in 12 s). `path:[{u,at,dist,yaw,pitch,fov?,roll?}]` (Catmull-Rom) or moves `arc arcPush sweep rise dive spiral through drift push pushDrift punch craneUp craneDown truck orbit pull reveal`. `sway` (handheld, default .5), `fov0/fov1`, `ease` smooth|inout|linear|out, `dir:-1` to mirror. Land camera arrivals on the action (key actor poses at waypoint times). Portrait fov is ~35 deg horizontal: a 30-wide set needs dist ~60.
- Faces carry the acting: change `face:` on every beat (talk/worried/shock/determine/smug/sad/rire_yeux_fermes... or the editor's names: laugh joy sparkle starry sob teary furious scared evil sleepy tired gloom deadpan wink embarrassed shy nervous cat uwu closed dizzy pout kiss proud yawn annoyed cutesmile serious), pair with a pose. Stackable overlays: sueur rousseur rougeurs blush tears vein gloom + beard/glasses ones.

## Engine API (units = studs; adult R6 = 5.2 tall; ground G = 0.3; yaw 0 = camera on +z)
- Actors: `makeR6({h, top, topCol, top2, pants, pantsCol, shoes, hair, hairCol, acc:[..], overlays:[..], face, seed})`; `kid(seed,{h})` random townsperson. tops: tee hoodie jacket plaid track suit uniform dress overalls lab. tops also: sweater cardigan coat blouse varsity webtee corset cropstar bowcrop starhoodie tank. hair: messy spiky curly girl bun side buzz bald long bob ponytail twin_tails braids. acc: police tophat crown chain sash tie bowtie glasses sunglasses goggles headband hardhat headphones bow flower earrings hairclip hairclips flowerclip bowhair cross scarf backpack. Ask for `town_catalog` through `studio_action` to retrieve the full lists of faces / poses / overlays.
- Animate: `key(actor, t, {at:[x,y,z], ry, pose, face, ease:'smooth'|'out'|'in'|'linear', visible, scale})`. `at` without ease teleports (do it at cuts). ry 0 faces +z; -PI/2 faces world -x. Call `snapKeysToCuts(SHOTS)` once in 90_render.
- Timing: `W('phrase', n, end)` = onset of a phrase in words.json (throws with the phrase name if absent: check spelling/apostrophes). `WORDS` array, `DURATION`.
- Camera shot = `{t0, t1, at:[x,y,z], dist, yaw, pitch, fov?, move | path, time?, sway?}`; `TOWN.shots.aerial|street|plaza|hallLow...` are tested framings: `{...TOWN.shots.street, t0, move}`.
- Props from `52_weather.js` (copy into an episode that needs them): moneyPill(text,{h,t0}), bidPaddle, weatherLot, auctionStage, greyCloud, yardTornado, photographer, sunBeam.
- Helpers: mesh/box/rbox/cyl/ball(..., parent), canTex(w,h,draw), texMat, plastic(color,opts), wxTex/wxRedraw/wxText (text textures), popScale(u), hash(n), col('#hex').
- Page contract (`90_render.js`): define `window.renderAt(t)`, `window.DURATION`, `window.CUTS`, `window.EVENTS`, then `document.fonts.load('700 64px Poppins').then(()=>{window.renderAt(0);window.ready=true})`. Captions: `drawCaption(captionAt(CAPS,t),t)` with `CAPS=captionWords(WORDS,DURATION)`; omit for visual-only tests (`og.clearRect(0,0,VW,VH)`).
- Debug: Use `studio_action` with `action="town_eval"` and `params={"code":"return ACTORS.length"}` to run inside the engine scope.
- Set pieces: build shelves/rooms as hollow frames (a solid box swallows its contents); update matrices before baking InstancedMesh.

## Audio
Voice = ElevenLabs (the user makes it; Scruffy Duck voice id 8VJBrRk4O7tFoB5kqxa6, eleven_v4, stability 0, similarity .8, style .8, prefix `[excited] [storytelling] [fast-paced]`, ~157 wpm: 10 s ~ 26-28 words). Music bed default `town/music/bed_eleven.mp3` mixed 10.8 dB under the voice (config `music`, `music_db`; `music:false` = none). Final audio is AAC in Chrome/Edge (Opus if the browser has no AAC encoder).

## Sharing the editor and the engine (you may use both, whenever it helps)
The editor actions (`spawn_avatar`, `create_character`, `style_avatar`, `set_expression`, `save_character`, library...) and World engine draw their R6 characters from the **same source file**, so nothing has to be rebuilt to move between them:
- **Wardrobe**: `makeR6({ outfit: 'goth_web', ... })` takes any editor outfit name (24: tee hoodie jacket plaid track suit uniform dress overalls lab cardigan sweater blouse_skirt coat varsity summer_dress pastel_hoodie denim_overalls street_zip goth_web star_hoodie corset_denim black_star pink_bow). Explicit fields (`topCol`, `hair`, `acc:[..]` are added) win over the preset. In the editor, pass the same names to `spawn_avatar` through `studio_action`.
- **Ready-made characters**: `castR6('goth_girl', { face: 'wink' })`. Names: street_kid goth_girl cosmo denim_girl emo pinky jock cozy nerd sundress (`R6.cast` lists them; add your own entries there for a recurring cast).
- **Hair names** from the editor (messy_fringe_boy, emo_fringe, fluffy_boy, wavy_long_bangs, long_straight_part, high_bun_wisps, bob_bangs, twin_buns) resolve to the nearest town hair.
- **Expressions**: the editor's expression names are also town `face:` names (list above). A custom editor expression (params object) has no town twin: pick the closest named face.
- **One file**: `town/engine/20_r6.js` is the source of truth. After changing it, run `node town/sync-r6.mjs` (copies it into the editor's `r6src` block in index.html) so both sides stay identical.
- The same avatar source keeps character appearance consistent. Characters and other World runtime objects are children of the editor's live scene and can be selected in the editor outliner and manipulated with its transform controls.
- **Body shape**: `gender: 'female'` gives the slimmer hourglass torso, thinner arms and legs and a slightly smaller head (default is the straight male R6 body). The 10 ready-made characters set it; the editor's `spawn_avatar gender=` already did.
- **Strand hair** (clumps combed along curves, much fuller than the block hair): hair names messy_fringe_boy emo_fringe fluffy_boy wavy_long_bangs long_straight_part high_bun_wisps bob_bangs twin_buns wavy_flower (long dark waves draped over the shoulders). Custom ones: add an entry to `R6.hairSpecs` (spec format documented above `strandHairGeo` in 20_r6.js); the editor picks up new entries automatically.
- **Skin**: soft baked shading (edge falloff, warm elbows and knees) is painted under every outfit in both the editor and the engine. Leg warmers: `acc: ['legwarmers:#f4f1f4']`. Pose `stand` = relaxed arms slightly away from the body.


## One studio (read this first)

There is no engine-versus-editor choice and no second MCP. On every connection, read `studio_brief` first; it reloads the owner-editable skill and video requirements from `studio-brief/`. Then use only `studio_action` for all work.

The unified scene actions are `list_scenes`, `new_scene` (`kind="world"` for a World scene), `switch_scene` (`scene="world:<slug>"`), `screenshot`, `render_start`, `render_status`, and `run_js`. Their schemas are included in the `studio_brief` response. The World-specific operations are still available as action names such as `town_episode_set`, `town_contact_sheet`, `town_render_video`, `town_watch_video` and `town_return_video`; call them through `studio_action`, not as standalone tools.

JavaScript is first-class. `run_js` executes in the active scene's full scripting environment. In World scenes it runs inside the World engine scope. `script_add`, `script_list`, `script_toggle` and `script_remove` manage saved per-frame JavaScript animation scripts shared by preview and renders. The named owner-editable AI skill is `studio-brief/02_STUDIO_SKILL.md`; visual/video rules are in `studio-brief/01_VIDEO_REQUIREMENTS.md`.
