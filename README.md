# Blendr Studio · Babylon

Roblox-style movie / animation editor, ported from the single-file Three.js app to **Babylon.js 9.40** and split into ES modules.
Runs fully offline: no CDN, no remote assets. Model-library downloads and direct model URLs require network access.

## Run
```
python3 -m http.server 8080      # or any static server
# open http://localhost:8080
```
(ES modules + import map need http://, not file://.)

## Why the Babylon folder was 101 MB (and what ships)
`node_modules/@babylonjs/core` is ~101 MB because every module is shipped three times (`.js`, `.js.map`, `.d.ts`) and the whole engine is in there.
The app only imports ~48 Babylon classes, so `tools/gen-vendor-entry.mjs` scans `src/` and `tools/build-vendor.mjs` (esbuild) tree-shakes them into **`vendor/babylon.js` (≈4.9 MB, ≈1.1 MB gzipped)** including the glTF + OBJ loaders. JSZip is `vendor/jszip.js` (96 KB).
No `node_modules` ships. To rebuild after changing Babylon imports: `npm install && npm run vendor`.

## Layout
```
index.html            shell + import map (babylon -> vendor/babylon.js)
css/studio.css
assets/default-character.glb   Roblox-type character (see credit)
src/core      app state, event bus, DOM helpers
src/engine    engine, environment (sky/IBL/fog/HDR), film (post stack), gizmos, shadows, camera view
src/scene     registry/proxies, selection, objects, lights, cameras, materials, importers, character, props, particles, titles
src/anim      tracks (AnimationGroup), cuts, easing, clips, camera moves, motion paths
src/rig       armatures/bones, skinning + weight paint, IK, pose tools
src/expressions  expression library (morph targets)
src/audio, src/sequencer, src/render, src/project, src/api, src/ui
tools         vendor build scripts
```

## What is Babylon-native
GizmoManager (move/rotate/scale), CameraGizmo + LightGizmo, UtilityLayerRenderer, HighlightLayer (selection), DefaultRenderingPipeline
(ACES, bloom, DOF, grain, chromatic aberration, vignette, ColorCurves), SSAO2, ShadowGenerator (PCF), ReflectionProbe/HDRCubeTexture IBL,
PBRMaterial (clear coat, sheen, IOR), ParticleSystem, Skeleton/Bone + SkeletonViewer, AnimationGroup/Animation (all keyframes compile to one
AnimationGroup scrubbed with `goToFrame`), Layer (letterbox bars, fades, image overlays), glTF/OBJ loaders, VertexData.

## Features
Primitives, lights (sun/point/spot + three-point), cameras with cuts, keyframes on anything (transform, light, camera, material, film),
timeline + graph editor with per-key interpolation, camera moves, clips + walk cycle, armatures, auto/manual skinning, weight paint, IK (CCD),
expression library (morph targets), Movie Kit (guided movie workflow, camera shot list, props, scatter, water, titles, dialogue captions, transitions), cinematic grading, image overlay clips,
audio clips (trim/split/fades/waveform), render to still / PNG zip / frame-exact MP4 or WebM (timeline FPS, audio mixed on frame time, output verification),
`.blendr` project archives (embedded assets), online Sketchfab / Poly Haven library, multi-scene workspaces with full IndexedDB scene/asset/settings persistence and automatic restart restore, `window.Blendr` scripting + Script console.

Rigging: Show Bones + Joints reveals a skeleton overlay and small selectable joint markers. Select a joint and use Rigging → Rotation hinge → Pick hinge point on mesh to set a custom pivot; Reset restores the joint pivot. New projects start with post-processing, god rays and light bounce off; enable them in Camera & FX.

Shortcuts: Ctrl/Cmd+Z undo · Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y redo · Q/W/E/R/H tools · X space · G snap · K auto-key · I key · Space play · 0 camera view · D duplicate · Del delete · ←/→ frame.

## Online library (Library tab)
- **Sketchfab**: connect with your Sketchfab *API token* (Settings → Password & API) to search models and retrieve metadata/thumbnails. The editor attempts model downloads with the same API token first. An older saved OAuth2 token can still be used as a fallback. Sketchfab's published Download API examples currently specify user OAuth2 Bearer authentication for that endpoint, so an API-token-only account may still receive an authorization error from Sketchfab; the editor no longer blocks the attempt or requires a second token before trying. Search results are limited to models flagged downloadable and non-paid, but the AI/editor does not decide usage rights for you: check each model's license and retain attribution where required. Sketchfab model-page URLs can be imported directly when the model is downloadable and your account is authorized. A page URL never bypasses creator download permissions.
- **Poly Haven** (CC0, no API key): browse HDRIs, models and PBR texture sets. The MCP companion server proxies the Poly Haven metadata API and sends the application-specific User-Agent required by the live API; the Library panel credits Poly Haven in its UI. Use `library.get_polyhaven_files` to inspect formats, texture maps and resolutions before importing. HDRIs replace the world environment, models import as glTF, and PBR maps are stored as project image assets and assigned to a selected mesh where supported.
- **Direct model URLs**: `.glb`, `.gltf`, `.obj`, `.stl`, and ZIP files can be imported when the host permits browser CORS and the file is a supported format. GLTF/OBJ companion files are fetched relative to the source URL. Imported assets retain author/license/URL credits where available.
- This is the only part of the app that uses the network, and only when you use it. Imported glTF/GLB dimensions are treated as metres; uniform synthetic-root unit factors are baked into the child transforms so the editable model root uses unit scale without changing its measured size. MCP model-import tools accept an optional `height` in metres when you want an explicit final height; otherwise the asset’s dimensions are preserved.

## VFX, god rays and light bounce
- **VFX: On / Off** (top-right box, or Camera & FX ▸ VFX & light bounce) controls what the *editor* draws: particles, shadows, post effects, god rays, light bounce. Off = faster. Renders always include them.
- **God rays**: screen-space light scattering from the Sun light, blocked by scene geometry. Visible when the camera faces the sun ("Look toward sun").
- **Light bounce (GI)**: screen-space, one bounce, with Bounce amount and Bounce distance sliders, plus warm fill from the ground. Surfaces off screen cannot bounce light onto others.
- Effects: rain (with splashes), snow, fire (flames, smoke, embers, flickering light), smoke, sparks (bounce), dust, mist.
- `vendor/babylon.js` also exports Babylon's `PostProcess` and `ShaderStore` (added by hand to the existing bundle; `npm run vendor` produces them from the imports in `src/`).

## Default character = base for future avatar creation
`src/scene/character.js` loads `assets/default-character.glb` (six independently selectable meshes: Head, Torso, Left/Right Arm, Left/Right Leg),
scales it to 1.8 units, and can auto-rig it (`Rigging ▸ Auto-rig default character`, a root plus one bone per body part). Extension points: `PART_NAMES`, `classifyParts`, `autoRigCharacter`.
Skins/colours/accessories can later be added as materials or child meshes on those parts.

## Removed (on purpose)
- Town / "create a movie with a script" JSON engine (cast, crowd, shots).
- R6 avatar / character builder. **The Expressions tab is a blendshape animator, not a face generator or a library of ready-made faces**: import a GLB/GLTF avatar head that already contains facial morph targets, select the avatar/head, open Expressions → Face model & setup guide, preview the Blendshape sliders, then Apply or Key a preset. OBJ and static meshes without morph targets cannot animate facial expressions.
- The former Three.js/Town MCP relay. The new browser-bridged MCP server is documented below; the Script tab remains available for local JavaScript automation.

## Limits
- Old Three.js `.blendr` files can't be opened (new format `BLENDR_BABYLON_PROJECT`).
- Draco/meshopt-compressed glTF aren't bundled (keeps the vendor build small; add the decoder import in `tools/babylon-side-effects.json` if you need it).
- Video export uses deterministic frame-by-frame sampling and WebCodecs encoding (MP4 H.264/AAC where supported; WebM VP9/VP8 + Opus where supported). The export inherits the timeline FPS and inclusive frame range, verifies the output, and restores Edit Mode settings. Video stays as a local editor download; no hosted-link generator or Send-to-Claude sender is included.
- Imported glTF animation clips can be previewed, not edited on the timeline.
- Post-processing also affects image overlays (they're drawn inside the scene).

## Persistence and loading
- The active workspace is stored in IndexedDB: scene project data, imported asset blobs, scene order/active scene, MCP connection settings, and remembered Sketchfab API/OAuth tokens.
- The exact leave state is also stored: timeline frame/playback state, selected object, active camera/camera view, editor orbit camera position, tool/space/snap/auto-key/pivot settings, 3D cursor, active workspace tab, panel open/scroll/control values, outliner collapse state and timeline zoom/scroll/key selection.
- Imported model textures are captured as IndexedDB image assets before scene/project saves, then reattached to their materials after restart.
- The Render tab includes Edit Mode performance controls: low-poly quality, shadows, lights, frustum culling, culling distance, editor FPS cap, battery saver and raw texture-free mode. Idle viewport redraw is event-driven and pauses while the tab is hidden. Final still/sequence/video renders temporarily switch to full quality, full textures, shadows, lights and maximum camera distance, then restore edit settings.
- On restart, Blendr restores the active scene and retries saved MCP connections. Sketchfab reconnects automatically when a remembered token is available; Poly Haven becomes available again when the saved MCP/relay proxy reconnects.
- Babylon remains a local, tree-shaken vendor bundle. `node_modules` is build-only and is not loaded by the browser; switching to a CDN would make startup depend on network/CDN availability and would not reduce the browser's runtime bundle.

## Credits
`default-character.glb`: "Roblox-type body (HAT)" by *aeo*, CC-BY-4.0. Babylon.js: Apache-2.0.


## Rotation pivot modes

The top toolbar now includes three rotation pivot modes:

- **Object Origin** rotates around the selected object's normal origin.
- **Custom Pivot**: choose the mode, click **Set Pivot**, then click a visible surface in the viewport. The pivot is stored with the object and restored from the project file.
- **3D Cursor**: click **Set Cursor** and choose a visible surface, or use **Cursor ← Selection** to place it at the selected object's origin. The pink XYZ marker shows the cursor.

The editor creates transparent transform wrappers for pivot rotation and reparents the selected object while preserving its world transform, so setting or moving a pivot does not make the object jump. These modes affect rotation; move and scale continue to act on the selected object itself. Press **Esc** to cancel a pending viewport pick.

## Modeling, UVs and offline texturing

The **Modeling** workspace adds editable primitives (including icosphere, disc, ring and tube), triangle subdivision, normal recalculation, flat/smooth shading, mirrored duplicates and Apply Transforms. These operations update Babylon vertex buffers and are stored as edited geometry in the project. Destructive topology edits are intentionally blocked on skinned meshes; unwrap before rigging for the cleanest result.

The **UV & Texture** workspace writes real UV coordinates to meshes. Available projections are Box Atlas (separate face islands), Sphere (seam-aware), Cylinder (seam-aware), and Planar. UV scale, offset, flip and rotate update the mesh UV buffer. Its preview draws the current triangle layout. The procedural generator creates project-embedded PNG maps: checker, grid, stripes, gradient, noise, brick, wood, fabric, stone and metal. Generated maps can be assigned to albedo, normal, metal/roughness, emissive, AO or opacity slots.

## Keyframes across inspector values

The diamond key control now covers inspector numbers, RGB colors, switches, title text and subtitles, as well as object names. Numeric values use the selected interpolation; switches, texture-slot assignments, object names and text use discrete/step keys. Transform axes, light and camera settings, PBR values, texture tiling, title styling and particle values are included where those controls are exposed. Relationship/workspace controls such as Parent, Track To and Local/Global space are structural choices rather than interpolated values. Use **K** for auto-key and the diamond beside a property to add/remove a key at the playhead.

## MCP server: let an AI operate the live editor

Blendr Studio now includes a **241-tool MCP server** in `mcp-server/`. It is a small dependency-free Node.js companion process; the editor remains a static app. The browser MCP panel connects the open editor to the companion server using Server-Sent Events. MCP tools then execute against the live project using the same editor modules and scripting API. The editor must remain open and connected while a tool is operating.

### Start it

Terminal 1 — serve the editor as usual:

```bash
python3 -m http.server 8080
```

Open `http://localhost:8080`.

Terminal 2 — start the MCP server from the project directory (Node.js 18+):

```bash
npm run mcp
```

The local MCP endpoint is `http://localhost:8787/mcp`. In the editor, open **MCP**, enter `http://localhost:8787`, then click **Connect editor**. The tab shows the published tools and lets you copy the endpoint. No npm install is required to run this companion server.

### Connect an AI client

Add the endpoint displayed in the MCP tab to an MCP-compatible client. A typical Streamable HTTP entry looks like:

```json
{
  "mcpServers": {
    "blendr-studio": {
      "url": "http://localhost:8787/mcp"
    }
  }
}
```

For clients running on a different machine, do not use a localhost URL. Put the MCP server behind an HTTPS tunnel or reverse proxy, then set `MCP_PUBLIC_URL` to that public base URL before starting the server. Example for macOS/Linux:

```bash
BLENDR_MCP_TOKEN="replace-with-a-long-random-secret" \
MCP_PUBLIC_URL="https://your-public-host.example" \
npm run mcp
```

On Windows PowerShell:

```powershell
$env:BLENDR_MCP_TOKEN = "replace-with-a-long-random-secret"
$env:MCP_PUBLIC_URL = "https://your-public-host.example"
npm run mcp
```

Enter the same token in the editor MCP tab and configure the MCP client with `Authorization: Bearer <token>`. Keep the service on localhost unless it is protected by an authenticated tunnel/reverse proxy and token. The server defaults to `127.0.0.1`; do not bind an unauthenticated instance to a public interface.

### Using the Cloudflare relay instead of the Node server

If Claude runs on the web and you do not want to run Node or a tunnel, deploy the Worker from the relay folder (`wrangler deploy`), paste its `https://…workers.dev` address into the MCP tab and press **Connect editor**. The editor detects a relay automatically (WebSocket link, code in `src/mcp/relay-client.js`) and shows a private `…/s/<secret>/mcp` endpoint to give Claude. The secret is remembered across reloads; **New relay secret** replaces it. Keep only one editor tab connected per secret. Through the relay, big exports (WebM, PNG zip, `.blendr`) are saved to this computer's Downloads folder instead of being sent to the AI; frames and storyboards still come back as images.

### Tool catalogue

The exact names, descriptions and JSON input schemas for all 241 tools are in `mcp-server/tool-definitions.json` and summarized in `mcp-server/TOOLS.md`. The catalogue now has 241 tool definitions. The core groups include:

- **Studio and scene:** inspect project state; search, list, add, select, group, duplicate in arrays, delete, rename, transform, parent and change exposed properties.
- **Modeling and UV:** create/scatter props and water, create particle effects, subdivide, recalculate normals, smooth/flat shade, mirror, apply transforms, inspect topology, project/transform/read UVs.
- **Materials and textures:** create PBR materials, edit material properties, generate procedural maps, assign/clear image slots and import images.
- **Cameras and cinematography:** create a camera from the current view, list/activate cameras, track targets, create cuts, add camera moves, remove cuts.
- **Lighting and world:** create individual lights or three-point rigs, inspect/apply lighting presets, set sky/fog/ambient light, load/clear HDRI and toggle the grid.
- **Film look:** edit film parameters, apply color grades, depth of field, SSAO and reset the film look.
- **Animation and rigging:** play/pause/scrub, set range/FPS, read/key/delete/list properties, generate walk cycles, save/apply clips, edit bones, bind meshes, smooth/normalize weights and create/bake IK.
- **Sequencer and sound:** add/remove/split/duplicate/reorder overlays, import/list/edit/split/duplicate/remove audio clips.
- **Asset libraries:** search Sketchfab and Poly Haven, inspect thumbnail images as real MCP image blocks, inspect Poly Haven file formats/resolutions, import Poly Haven models/HDRIs/PBR textures, import Sketchfab page URLs and direct model URLs.
- **Movie output and scripting:** capture a rendered frame, render a storyboard sheet, export a PNG-sequence ZIP, queue, inspect, resume or discard a checkpointed frame-exact MP4 / WebM movie export, read project data, export a complete `.blendr` archive, and run JavaScript through `script.execute`.

For an asset workflow, an AI can call `library.search_polyhaven` or `library.search_sketchfab`, then call `library.preview_thumbnail` with a result's `thumbnailUrl`. The server fetches the image and returns actual MCP image content for visual inspection; the AI can inspect several candidates before choosing one to import. For Poly Haven it can call `library.get_polyhaven_files` to compare available resolutions/maps, then `library.import_polyhaven_asset`. For Sketchfab it can call `library.import_sketchfab_url` with the model page URL using the connected API token first (with any saved OAuth token as a fallback).

An AI can use `render.storyboard` or `render.capture_frame` to inspect a visual result, then call `render.request_video` / `render.export_video` and poll `render.export_status` while the editor renders. The finished MP4/WebM is downloaded locally from the editor; this build does not include a hosted video-link generator or a Send-to-Claude video sender. PNG sequences and `.blendr` project archives remain separate export tools. `script.execute` exposes the `window.Blendr` scripting API as an advanced escape hatch for workflows not represented by a dedicated tool; its code runs with the editor page's privileges, so only connect trusted AI clients and protect remote servers with a token.

### Full UI and graph coverage from MCP

The MCP API now exposes the live editor UI itself, not just high-level scene commands. Call `studio.get_ui_inventory` to enumerate workspace tabs, panels, menu actions and control counts. Call `ui.list_controls` to list mounted controls (including hidden workspace tabs) with stable per-session IDs, labels, current values, dropdown options, limits, group and tab. Use `ui.inspect_control` to inspect one control, `ui.set_control` to set an input/select/checkbox/range/color/text/number field using its native event handlers, and `ui.click_control` to invoke a real editor button, menu action or tab. Re-query after selecting each object type: inspector fields are selection-dependent and only the current object's inspector is mounted.

The Graph Editor has dedicated `graph.*` tools to list curves, sample/evaluate curves, add/move/edit/delete keyframes, change interpolation and delete complete curves. Timeline looping is exposed through `timeline.set_loop`. Canvas-based viewport, graph and timeline gestures are represented by domain operations rather than being falsely represented as form fields.

### Important practical limits

This is a broad editor-control API, not a literally unlimited Blender replacement. The catalogue only advertises operations that are implemented in the editor; mesh editing is currently a focused set of real operations rather than a full Blender sculpt/retopology suite. There is no full Geometry Nodes, grease pencil, fluid simulation or full offline render-farm pipeline yet. Destructive subdivision and seam splitting are blocked for skinned meshes. Video output uses frame-exact WebCodecs encoding (MP4 H.264/AAC or WebM VP9/VP8 + Opus depending on browser support); use PNG-sequence ZIP when the browser lacks the required encoders. Export happens in the editor tab, and rendered video frames are checkpointed as individual WebP frame-image Blobs (PNG fallback) in IndexedDB after each successful frame. After a reload, Blendr restores Edit Mode, lists interrupted jobs, and can resume rendering from the last consecutively saved frame; encoding restarts from the stored frames. Resuming requires the current scene to match the original export scene. Checkpoints can be discarded from the recovery panel or via MCP. Browser storage quota and 4K frame size still constrain long exports. Render memory, browser canvas limits and available disk/network bandwidth still constrain very large movies. The browser editor must remain open for live MCP commands to execute.

## Faces tab (painted avatar faces)
`src/face/` paints 2D Roblox-style faces (57 presets, 24 eye / 9 brow / 17 mouth styles, 22 extras) onto a plane that is a **child of the head** (`<Character> Face` in the Outliner). Faces tab: pick/switch a face, restyle parts and colours, set how strongly eyes/brows/mouth/extras act, and press ◆ (or Auto-key) to key anything. Style switches are step keys, numbers blend. MCP: `face.*` tools (list_presets, apply, set, key, animate, preview, ...). Script: `Blendr.face`.

## Wardrobe
`Wardrobe` tab: 87 items for male/female avatars (separate upper wear, jackets, lower wear, socks, shoes, hair, headwear, headphones, hair accessories, glasses/mask, necklaces, back items, belts), per-item colours, skin tones, 12 one-click outfits, and timeline keys for costume changes. Clothes are painted shells + baked geometry fitted to the six body parts (`src/clothes/`). MCP: `wardrobe.*`.


### Expression timeline lane
The Faces tab includes an Expression timeline lane. Choose a face expression, set start and end frames, and key the expression at either point. You can also key a neutral expression at the end frame. Keys use the existing face animation tracks and are saved with the project.

## Captions, fitting and camera-only rendering

- **Captions** tab / timeline: caption clips with per-word timing, fonts (including uploaded), size, colours and animations. Drag clips and words on the timeline; drag the box in camera view. Drawn in preview and every export.
- **Title cards** can be resized to any box (inspector, or drag in camera view).
- **Wardrobe**: per-item move, size and rotation ("fit") controls; keyable.
- **Particles**: colour and alpha in the inspector.
- **Render**: "Camera-only rendering" skips effects and objects the camera cannot see.
- **AI instructions** live in `Skill/docs/` (listed in `Skill/docs/index.json`). The AI must call `docs.read` before other tools. Edit those files to change how it works; add new file names to `index.json`.
