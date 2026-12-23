# Blendr Studio v1.5.1 — implementation handoff

This ZIP contains the implementation pass for the December 2026 bug list and upgrade plan. The hosted video-link generator (`render.get_video_url`) and the “Send to Claude” video sender/button were deliberately not added, as requested.

## Implemented in this build

### MCP correctness and scene operations
- Numeric property paths are normalized to finite numbers; invalid strings are rejected on numeric properties. Numeric animation keys default to smooth interpolation while discrete/string values remain stepped.
- `rig.auto_rig` returns JSON-safe bone IDs and names rather than live Babylon objects.
- MCP `requestId` deduplication is cached in IndexedDB. The request intent is persisted before a scene-changing call; a call with a previously started/uncertain ID is not replayed automatically after reconnect/reload, preventing accidental duplicate imports and props.
- Sketchfab imports are rolled back when an import operation throws; prop batches clean up partially created objects; `scene.set_colors` validates the full request before applying changes; `studio.batch` preflights, supports dry run and rolls back the project/assets on failure for allowed operations.
- `studio.get_state` defaults to a compact summary and supports filtered/paged detail. `scene.list_objects` and `scene.find_objects` are paged.
- `rig.auto_rig`, Sketchfab auth status, HDRI result state, model-height normalization, target-aware camera creation, numeric animation paths, title/caption camera assignment and timeline-compatible animation settings are implemented. Imported glTF/GLB root conversion factors are baked into child transforms when uniformly scaled, preserving measured metre dimensions while normalizing the top-level scale; library imports no longer resize every unusually small/large prop to an arbitrary two-metre size. Use the optional `height` import argument to set an explicit final height in metres.
- Lighting looks/presets preserve the current HDRI and fog. Prop creation accepts colours and styles. Batch tools include `model.create_props`, `scene.set_colors` and `animation.keyframe_set_many`.

### Editing and movie workflow
- Edit Mode defaults to a 75% model quality ratio and 30 FPS cap, supports FPS cap and battery saver controls, reduced shadows/lights, LOD simplification, culling, and event-driven redraw while idle. Rendering pauses when the tab is hidden.
- The movie workflow includes the town generator, shot list editing/reordering, camera/lens/move metadata, camera coverage checks, film looks, transitions (cut/fade/dip), weather effects, path-based character movement with auto-ground, action clips with neutral return, face talk keys from audio, waveform/beat snapping, audio roles/ducking and a project health check.
- Camera coverage and health check tools are exposed through MCP. Existing path, snap-to-surface, layout-grid, lens, effects, title and audio tools remain available.

### Export path
- Video export is queued via `render.request_video` / `render.export_video`; use `render.export_status` to poll and `render.cancel_export` to cancel. Every completed rendered frame is saved to IndexedDB as a WebP Blob (PNG fallback) before the renderer advances.
- Presets: Draft 1280×720, Standard 1920×1080, Cinema 1920×1080, Shorts 1080×1920 and Max 3840×2160. The preset selects output size/quality; FPS always comes from the timeline.
- The inclusive timeline/export frame range determines the frame count and duration. Frame N is timestamped from N / timeline FPS. Rendering samples each frame in order, waits for scene readiness, retries a failed frame up to three times, checks encoded timestamps and frame count, mixes audio against frame time and pauses between frames while the tab is hidden.
- The final pass suppresses editor gizmos, selection highlights, grid and helper objects by default; `render.capture_frame` / `render.storyboard` also default to clean render output and support `includeHelpers` for debugging.
- MP4 H.264/AAC is preferred and WebM VP9/VP8 + Opus is available where browser codecs support it. Output verification checks decodability, duration, effective FPS and dimensions before a job is marked successful.
- Before export, Blendr autosaves the active scene and writes a recovery snapshot containing world, film, FX, camera, timeline and Edit Mode settings. The export uses `try/finally` restoration; after an interrupted export, startup reads the recovery marker and restores the saved editing settings. Durable export metadata and sequential frame checkpoints are kept in the same IndexedDB database as project data. After reload, in-progress jobs become `interrupted`; `render.list_recoverable_exports` lists them, `render.resume_export` resumes at the last complete frame, and `render.discard_export_checkpoint` deletes them. Encoding restarts from the checkpointed frame images, so already-rendered scene frames are not repeated. A scene fingerprint prevents resuming against a changed project. If the browser crashes while saving a frame, that uncommitted frame is rendered again; the renderer never skips ahead of the durable frame count.
- The completed video is available through the editor's local Download control. No hosted-video URL generator or Send-to-Claude sender is included.

## Known gaps (not represented as completed)

- **Worker export is not implemented.** Scene sampling and WebCodecs encoding still execute in the editor tab. Long exports still require the editor tab to remain open; hidden tabs pause frame rendering until visible again.
- There is no automatic speech-to-caption transcription pipeline. `face.talk` can key mouth movement from audio amplitude, and captions can be added/timed manually.
- A dedicated face-expression timeline lane is included in the Faces tab. It keys selected expressions at explicit start/end frames and uses the existing project-persisted face tracks.
- Match-cut transition automation, volumetric light shafts/god rays and a full automatic transcription workflow are not implemented. Automatic transcription of an imported audio clip needs a speech-to-text engine/model; the browser speech-recognition API only captures live microphone speech and is not a valid substitute for transcribing an existing clip.
- Browser codec support, large-scene memory and 4K canvas limits depend on the user's browser/device. Poly Haven HDRI swaps require network access.

## Follow-up changes in this ZIP

- Added durable frame-image checkpoints in IndexedDB (WebP with PNG fallback), per-frame commit ordering, resume from the last fully saved frame, scene-fingerprint validation, completed-export Blob persistence, a recovery panel with Resume / Discard controls, and MCP tools to list, resume and discard saved exports.

## Validation performed

- `node --check` on every `.js` / `.mjs` file under `src`, `mcp-server` and `tools`.
- Parsed `mcp-server/tool-definitions.json` and confirmed the MCP catalogue contains 231 tools, including the new town, batch, color, keyframe, queued-export and checkpoint-resume tools; confirmed `render.get_video_url` is absent.
- Started the MCP server locally and confirmed `/health` reports version 1.5.1 and 231 tools.
- A headless Chromium boot/render attempt could not complete in this container because its available WebGL/GPU backend failed to initialize and the process hung. The browser UI, actual 24/30 FPS movie output, model renders and restore-after-export behavior still require an interactive browser test.
