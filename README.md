# Blendr Studio — unified 3D and video editor

Blendr Studio is one browser app with one MCP connection. The standard 3D editor and World story/video systems share one live Three.js scene graph, renderer, WebGL context, editor camera and post-processing pipeline. All capabilities are exposed through one editor UI and one AI action gateway. The World workspace exposes scene, character, source-code, audio, camera/mood, review, render and export controls. The AI Rules workspace contains editable instructions that the AI must read on every new connection.

## Start the app

1. Install Node.js 18 or later.
2. Start the local server with **START.bat** (Windows) or `./start.sh` (Mac/Linux).
3. Open `http://localhost:8765/index.html` in Chrome or Edge.
4. Open **MCP** and connect. The AI receives only `studio_brief` and `studio_action`; it must call `studio_brief` first on every new connection.
5. Use **World** for the built-in story/video engine and **AI Rules** to edit the instructions the AI reads.

Keep the local server running while saving scenes or rendering. Finished World videos are stored in `town/exports/`.

## Main workspaces

- **Layout / Animate / Rigging / Face / Materials / Camera / Render / Assets / Scenes / Movie** — the original 3D editor's creation and animation tools.
- **World** — create/open story scenes; preview and scrub; change a mood; add R6 characters; edit episode JavaScript; write narration; upload and align voice; select music; generate contact sheets; render MP4; inspect the actual MP4; present or delete exports; read the complete engine catalog.
- **AI Rules** — edit, add, import, export and save the named skill and video requirement Markdown files.
- **MCP** — a single connection with one mandatory briefing tool and one action router.

## Owner-editable AI instructions

These files are the source of truth and are re-read from disk for each new MCP connection:

- `studio-brief/02_STUDIO_SKILL.md` — named skill: Blendr Studio workflow and tool-use rules.
- `studio-brief/01_VIDEO_REQUIREMENTS.md` — visual style, story/pacing and production requirements.

Edit them directly or in the app's **AI Rules** workspace. Files are saved locally in `studio-brief/`. The `skill/blendr-town-studio/SKILL.md` file is a portable copy of the one-connection skill summary.

## JavaScript and animation

`run_js` gives the AI direct JavaScript access to the active editor scene in either workspace. In World mode, `scene` adds objects to the World episode group while `editor.scene` exposes the complete editor scene; the `editor` API also exposes modeling, keyframe, camera, Movie Kit, and renderer functions. `script_add`, `script_list`, `script_toggle` and `script_remove` manage persistent per-frame animation scripts saved in `studio/scripts.json`. World episode JavaScript sources are editable in the World workspace under `town/episodes/<scene>/src/`.

## Project structure

- `index.html` — the editor application and inlined unified Studio layer.
- `studio/studio.js` — unified UI, AI brief loader, action router and cross-scene script runner.
- `town/town-bridge.js` — local-file bridge that runs World engine code against the editor's shared Three.js scene, renderer and camera.
- `studio/build.mjs` — rebuilds the inlined World bridge and Studio UI, including shipped Markdown defaults, in `index.html`.
- `studio-brief/` — owner-editable skill and video requirements.
- `town/engine/` — World rendering and scene engine, including Poly Haven integration.
- `town/episodes/` — editable World scene source, voice files and word timings.
- `town/exports/` — rendered MP4 videos.
- `town/music/` and `town/audio/` — audio assets.

After editing `town/town-bridge.js`, `studio/studio.js` or shipped Markdown defaults, run `node studio/build.mjs` to rebuild the inlined app. After editing `town/engine/20_r6.js`, run `node town/sync-r6.mjs` and then `node studio/build.mjs`. Normal edits made in the AI Rules workspace are loaded from local disk on the next connection.

## Rendering and architecture

World video rendering uses the local device's GPU and browser video APIs; keep the editor tab open. Both the normal editor and World systems use the same Three.js r128 namespace, live `THREE.Scene`, `WebGLRenderer`, WebGL context, camera and post-processing composer. World-generated objects live under a group in the shared scene and appear in the editor object tree; top-level World objects can be selected and transformed with the standard gizmo. The PMREM environment generator creates a temporary helper scene only for environment-map baking, not a second interactive renderer. The World episode files remain editable source for its higher-level story/character/camera systems.
