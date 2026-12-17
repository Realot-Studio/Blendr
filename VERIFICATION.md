# Blendr Studio unified build — verification notes

## Unified architecture

- Exactly one `new THREE.WebGLRenderer(...)` construction remains in the browser app.
- The World runtime receives the editor's existing `THREE` namespace, `THREE.Scene`, `WebGLRenderer`, camera and post-processing composer.
- World content is mounted under `World Scene Objects`, a `THREE.Group` child of the editor's live scene. It is not loaded in an iframe and does not create a second viewport or renderer.
- Existing editor objects remain visible in World mode; only explicitly marked demo/helper objects are hidden.
- The editor outliner and transform gizmo can select and edit World objects. Project loading preserves the shared World group.
- A PMREM helper scene is used offscreen only to bake environment lighting; it is not a second interactive scene or renderer.

## MCP and AI scripting

- The MCP connection publishes two tools: `studio_brief` and `studio_action`.
- `studio_brief` is required after every connection and loads the owner's current `studio-brief/*.md` and `*.txt` files from disk.
- `studio_action` exposes 112 editor/World operations through one `action` field.
- World-mode `run_js` has both the World engine scope and the `editor` API for editor modeling, selection, keyframes, Movie Kit, camera and rendering controls.
- Saved JavaScript animation scripts are stored in `studio/scripts.json` and are evaluated in previews and renders.

## Checks completed

- `node --check` passed for the bridge, Studio layer, engine files, starter episode sources, build script and local server.
- All 45 inline JavaScript blocks in the rebuilt `index.html` passed Node syntax validation.
- The local project API returned the starter episode and both editable AI-rule files.
- Static inspection found one WebGLRenderer construction and no iframe/contentWindow renderer boundary.

## Runtime test limitation

A full browser/WebGL smoke test could not be completed in this build environment. Headless Chromium failed to complete startup/rendering before the test timeout, so the project has not been visually verified in a real interactive Chrome session here. Use Chrome or Edge with internet access for the existing CDN-hosted editor dependencies, then open the World workspace and test a scene before production use.
