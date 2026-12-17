# Blendr Studio skill — one editor, one connection (OWNER-EDITABLE)

This is the named skill file the AI must read on every new MCP connection. Its path is `studio-brief/02_STUDIO_SKILL.md`. Edit it in the editor's **AI Rules** workspace or edit this Markdown file directly. The adjacent `01_VIDEO_REQUIREMENTS.md` is the visual rulebook and must also be read every time.

## The one-connection rule
There is one app: Blendr Studio. There is one MCP connection. The AI must never choose between an editor MCP and an engine MCP, and must never ask the owner to connect a second tool. The MCP surface exposes:

- `studio_brief`: mandatory first call on every new connection. It returns every owner-editable rules file in `studio-brief/`.
- `studio_action`: the only action gateway for every other operation. Call it as `{ "action": "operation_name", "params": { ... } }`. The `studio_brief` response contains the current action registry, descriptions and input schemas.

The owner can edit this skill and the video requirements in **AI Rules**. Saved files are reloaded from disk on each fresh connection. Do not rely on a previous chat's copy.

## Scenes and the editor UI
Blendr Studio is one editor with one Three.js renderer, one WebGL context and one live Three.js scene graph. The **World** workspace exposes the story/video systems as native editor capabilities, and **AI Rules** lets the owner edit the instructions. The World objects are children of the editor's shared scene, and can be selected in the normal object tree and manipulated with the editor transform controls:

- Core editor capabilities: modeling, materials, rigs, face tools, animation timeline, cameras, imported assets, audio, object selection and transform controls.
- Integrated World capabilities: R6 character generation, outfits, hair, faces, sets, props, weather, lighting moods, camera paths, acting/pose keys, captions, overlays, voice-word alignment, music and GPU MP4 rendering. These use the same editor scene, renderer and camera; the World workspace simply exposes their purpose-built controls and production workflow.

Use the **World** workspace for purpose-built story/video actions and episode management; these operations add their objects to the editor's shared scene. `list_scenes` reports both the editor's saved scenes and named production episodes; do not present them as different applications or different MCP connections. The World workspace has controls for scene creation/opening, preview playback and time scrubbing, mood preview, character creation, narration, voice upload/alignment, music, full episode JavaScript source, screenshots/contact sheets, video rendering, render status/cancellation, MP4 review/presentation and export deletion.

## JavaScript is first-class
Use `run_js` for direct JavaScript in either workspace. Both scopes address the same live Three.js scene graph. In a World scene, `scene` is the episode group proxy (so `scene.add()` creates persistent episode objects); `editor.scene` is the full editor `THREE.Scene`. The `editor` API exposes `add(type)`, `addKey/addKeyframe`, `actorKey`, `go`, `select`, `find`, `mesh`, `Kit`, `Scenes`, `renderer`, `camera`, `orbit`, `transformControls` and `composer`. World APIs include `THREE`, `scene`, `TOWN`, `ACTORS`, `SHOTS`, `TIME`, `setTime`, `key`, `makeR6`, `castR6`, `enrichMaterials`, `richMat`, camera and render functions, and all episode helpers. Use the appropriate scene reference but do not ask the owner to connect to another app.

Use `script_add` to save reusable per-frame JavaScript animation. It runs during preview, screenshots and renders in either scene type. Its function signature is `function(f, t, dt, api, S)`: `f` is the frame, `t` is time in seconds, `dt` is elapsed seconds, `api` exposes scene objects and helpers, and `S` is persistent script state. Use `script_list`, `script_toggle` and `script_remove` to manage scripts. Prefer deterministic frame/time-based animation so scrubbing and final renders agree.

For World scenes, episode source files are in `town/episodes/<slug>/src/`. Edit them in the visible World source editor or with the World episode actions. Save and rebuild, then inspect the result.

## Video workflow
1. Read `studio_brief` before doing any work. Read every file it returns, including `01_VIDEO_REQUIREMENTS.md` and this file.
2. Understand the user's story and exact narration. Do not invent plot points or change their message. Help shape pacing and visual presentation; show the plan before building when the user asks to approve the plan.
3. Build the first place/scene and inspect it using the World contact-sheet controls or the unified screenshot action. Fix visual issues before expanding the video.
4. Use the user's real voice recording where provided. Save/upload it and align the exact narration words to the actual recording. Captions and cuts must follow the voice, not guessed placeholder timing.
5. Review the rendered MP4 itself, not just the live preview. Confirm captions, audio, framing and final pacing against `01_VIDEO_REQUIREMENTS.md` before saying the task is finished.
6. Present the video using the export/presentation action and give the local file link returned by the engine. Be clear that local rendering requires the editor tab and local server to remain available.

## Shared runtime rules
There is one live editor `THREE.Scene`, one Three.js r128 `WebGLRenderer`, one WebGL context, one editor camera and one post-processing composer. The World runtime is evaluated against that same Three.js namespace and attaches generated objects under a `World Scene Objects` group in the editor's live scene graph. A small offscreen helper `THREE.Scene` is used only to precompute the environment map (PMREM); it is not a second viewport or renderer. World scene objects can be selected in the editor's object tree and transformed with the editor gizmo. Episode source files remain the editable source of truth for generated World scenes. Never claim that this has been browser-tested unless you have actually opened the app and verified the preview.
