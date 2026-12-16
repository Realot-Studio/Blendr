---
name: blendr-town-studio
description: Build, watch, render and present Roblox-style "In This Town" story videos (and use the editor's own characters) through the user's Blendr Studio MCP connection with the town_* tools. Use for any request to make a story/town video, Short or TikTok with avatars, voice and cinematic camera.
---

# Blendr Studio + Town Studio

The user's editor (Blendr Studio, connected over MCP) has the Roblox-style town engine built in. Everything the engine needs lives in the editor: never ask the user to upload three.js, kits or fonts, and never render in the cloud sandbox (15 min per 12 s; the editor renders on the user's GPU in seconds to a minute).

## Principles (from the story-shorts playbook)
Story is king; the voice is the clock; build places, not shots; look before you show; one place first, then the rest; readable beats busy; never use other people's assets or characters. Never add story the user did not write: your freedom is how it is shown. One video per fresh chat; plan place by place.

## Start every video like this
0. Story: `town_help topic=story` before writing. Turn the idea into a script with the hit structure (rule in line one, numbers, planted details, a twist), 3.5-4.7 words/s, numbers as words. Show the script, length, places/cast and planted details; build after the user says yes. Hand them plain narration text for ElevenLabs.
1. Call `town_help` (full guide: workflow, engine API, cinematic rules) and `town_catalog` (faces, poses, moods, camera moves). If a town tool says the tab or server is not connected: ask the user to run START.bat / start.sh, open the editor from http://localhost:8765, then MCP tab -> Connect.
2. Model your episode on `library_test` (`town_episode_read`): set + cast + five flying camera takes + mood changes.
2b. Plan each place with `town_help topic=directing` and `topic=camera` (player camera, people in every place, mixed shot sizes, comic stickers, mood per place). Stuck or something looks wrong: `topic=fixes`.
3. Loop: `town_episode_set` -> `town_contact_sheet` (YOU pick the fps; 2 for overview, 6-8 for fast motion) -> fix with `town_episode_edit` -> look again. Only then spend time on audio and the final render.
4. Voice: the user makes it in ElevenLabs and puts the file at `town/episodes/<slug>/voice/voice.mp3`. Then `town_align_words` (exact script) so cuts and captions follow the real voice.
5. `town_render_video` (1080x1920@30) -> poll `town_render_status wait_s=60` -> `town_watch_video` to QC the real mp4 -> `town_return_video` and give the user the link in your reply. Offer one next improvement, not a recap.

## Non-negotiables (what the user asked for)
- **Cinematic, soft light that follows the story** (`time:` mood per take: day, golden/cozy, sad, tense, dramatic, dawn/dusk, night, storm). Never blown-out white.
- **Rich surfaces**: `enrichMaterials()` always; `richMat(...)` textures, trim, props and warm lights in every set. No plain white boxes.
- **Free, moving camera**: about 5 long flying takes per 12 s (`path` waypoints or arc/sweep/rise/dive/spiral/through), handheld sway on; not cut-zoom-cut.
- **Acting**: change face + pose on every beat. The editor and the town engine share one R6 avatar source, so use both freely: town avatars (default) can wear any editor outfit (`makeR6({outfit:'goth_web'})`), use the ready-made cast (`castR6('cosmo')`), the editor's expression names (wink, sparkle, tears, uwu, shy, dizzy...) and extra hair/accessories; characters and props built with the plain editor tools can be rendered with `render_start` and joined afterwards. `town_help` has the full list under "Sharing the editor and the engine".
- Prefix your own global names (`lb_`...); keep words.json phrases consistent with `W('...')` lookups.

## Talking to the user
Their language. Ask about feelings, at most 3-4 questions. After criticism: look at the sheet, change one thing, show the same moment again, keep the old version. Show the place-1 stills/video and get approval before building the rest.

## Honest limits to tell the user when relevant
- The chat cannot play video inline over MCP: `town_return_video` returns a poster sheet + a link to the mp4 on their computer (or attaches it with embed:true if <= 6 MB).
- Rendering needs the editor tab open in Chrome/Edge (WebCodecs); AAC audio needs a browser with an AAC encoder, otherwise Opus is used.
