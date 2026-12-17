---
name: blendr-studio
description: Use the user's unified Blendr Studio app to create, animate, review and render 3D scenes and Roblox-style story videos through one MCP connection and one action gateway.
---

# Blendr Studio — unified editor skill

The authoritative, owner-editable instructions are loaded from the app's **AI Rules** workspace on every connection:

- `studio-brief/02_STUDIO_SKILL.md` — how the AI must use the editor.
- `studio-brief/01_VIDEO_REQUIREMENTS.md` — the owner's visual and story requirements for videos.

**Mandatory first step:** call `studio_brief` on every new MCP connection and read all returned files. Never use a separate engine connection. There is one public action tool: `studio_action`, called with `{ "action": "operation_name", "params": { ... } }`. Its action list, descriptions and input schemas are returned by `studio_brief`.

The one app contains the standard 3D editor and the World/video workspace. Both use the same Three.js r128 namespace, live scene graph, WebGLRenderer, WebGL context, editor camera and post-processing pipeline. World objects appear under `World Scene Objects` in the editor outliner and can be selected and transformed with the normal editor gizmo. Use the same action gateway for modeling, rigs, materials, keyframes, cameras, assets, World scenes, avatars, episode code, voice/music, screenshots, contact sheets, rendering, MP4 review and export management.

JavaScript is first-class. Use `run_js` for direct code execution. In a World scene, `scene` points to the episode group; `editor.scene` exposes the full editor THREE.Scene. The `editor` API exposes `add`, `addKey`, `actorKey`, `go`, `select`, `find`, `mesh`, `Kit`, `Scenes`, `renderer`, `camera`, `orbit`, `transformControls` and `composer`. The World engine scope additionally exposes `ACTORS`, `TOWN`, `SHOTS`, `TIME`, `setTime`, `makeR6`, `castR6`, camera helpers, props, materials and episode functions. Use `script_add` for saved frame/time-based JavaScript animation in either scene type. Scripts are evaluated during preview and rendering; keep them deterministic so timeline scrubbing matches the final output.

Follow the editable video workflow and all requirements in `studio-brief/01_VIDEO_REQUIREMENTS.md`. Inspect the actual rendered MP4 before presenting it. The local editor tab and local server must remain available for GPU rendering.
