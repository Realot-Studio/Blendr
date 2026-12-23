# Town Studio guide (read once per session)

You control a 3D movie editor in the user's browser. Two systems, one MCP:
- **Town Studio** (`town_*` tools): Roblox-style "In This Town" story videos. R6 avatars with 20 hand-drawn expressions (faces), 30+ poses, a pastel city, cinematic lighting moods, flying camera, captions, voice + music. Renders on the user's GPU, faster than real time. **Default choice for story videos.**
- **Blendr editor** (the plain tools: create_character, add_prop, lighting_preset, camera_move, render_start ...): the editor's own skinned characters with blendshape faces, props and timeline. Use it when the user wants those models; check them with `screenshot`. Town videos and editor scenes render separately (different engines); join the two mp4 files afterwards if the user wants one video.

## Workflow (loop until it looks great, then render once)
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
 always make sure that every place that the camera looks it should be filled with something 
 make the city feel alive do not make lighting flat make it look rich  and add npc around the place or city 
 feel alive the  and make sure you animate them doing someghing that you are supposed to be doing in that place 
even other charater animatsion stil be good.  and make sure that the animaton shows what the vice or narration is talking about
do not make it look  like ai flop and use models from sketfab to make the scene better. the hole scene does not have to be filled
make the camera 9:16 and only build a world that the camera will shwo do not add thinga the camera do not show
and that will make the scene look full even when it not.  and make sure you dress charaters
well and make them look presentatble dress them acroding to their personality and for their expression make sure they 
look arcoring to their geneder and age use thigs like blush eye back too empahasize age or geneder 
and make the charaters look classic. make their face expressive  and animate them too.  . add dynmaic lighting meaning lighting chnage based on the story  but 
its not too obviso but noticable make sure that visual chnage consytiletly so that you keep viewers engage and instead
of spaming cuts use flying camera , camera that move in cinematic ways  zoom in or out pan left or right and 
camera that feels like its being held by a human hand , push in etc just make  the final movie look polished 
and cinematic.
- **Light follows the story**: set `time:'<mood>'` per shot. day (friendly), golden/cozy (warm, hopeful, resolution), sad/overcast (lonely), tense (danger), dramatic (reveal/conflict), dawn/dusk (beginnings/endings), night, storm. Change mood at story turns. Tune via `TIME.<mood>.g` (expo, tone, contrast, sat, lift, gain, vig, grain), never by cranking intensities.
- **Surfaces are never plain**: call `enrichMaterials()` at the end of `90_render.js`; build sets with `richMat('wood'|'plaster'|'brick'|'tile'|'fabric'|'carpet'|'stone'|'wallpaper', [colours], repeatX, repeatY)`, trim (skirting, crown, window frames), props (plants, lamps, globes, posters) and warm PointLights indoors (positions are world space).
- **Camera flies**: one long take per beat (2.5-5 s), moving the whole time; cut only when place/subject changes (~5 takes in 12 s). `path:[{u,at,dist,yaw,pitch,fov?,roll?}]` (Catmull-Rom) or moves `arc arcPush sweep rise dive spiral through drift push pushDrift punch craneUp craneDown truck orbit pull reveal`. `sway` (handheld, default .5), `fov0/fov1`, `ease` smooth|inout|linear|out, `dir:-1` to mirror. Land camera arrivals on the action (key actor poses at waypoint times). Portrait fov is ~35 deg horizontal: a 30-wide set needs dist ~60.
- Faces carry the acting: change `face:` on every beat (talk/worried/shock/determine/smug/sad/rire_yeux_fermes...), pair with a pose.

## Engine API (units = studs; adult R6 = 5.2 tall; ground G = 0.3; yaw 0 = camera on +z)
- Actors: `makeR6({h, top, topCol, top2, pants, pantsCol, shoes, hair, hairCol, acc:[..], overlays:[..], face, seed})`; `kid(seed,{h})` random townsperson. tops: tee hoodie jacket plaid track suit uniform dress overalls lab. hair: messy spiky curly girl bun side buzz bald. acc: police tophat crown chain sash tie bowtie glasses sunglasses goggles headband hardhat. Ask `town_catalog` for the full lists of faces / poses / overlays.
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
