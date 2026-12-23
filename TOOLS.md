# Blendr Studio · MCP upgrade notes (v1.5.1)

## Movie rendering
- `render.request_video` and alias `render.export_video` queue a local frame-exact export and immediately return a `jobId` plus the exact timeline summary. Poll with `render.export_status`; stop with `render.cancel_export`.
- The export always uses timeline FPS and inclusive timeline frame range (or explicit inclusive `startFrame` / `endFrame`). Every frame is sampled in sequence, retried up to three times, timestamp-checked, and included in a strict frame-count check. Audio is mixed against frame time. Hidden tabs pause between frames.
- Presets: `draft` 1280×720, `standard` 1920×1080, `cinema` 1920×1080, `shorts` 1080×1920, `max` 3840×2160. Presets change resolution / bitrate only; they never override timeline FPS. MP4 H.264/AAC is preferred; WebM VP9/VP8 + Opus is available where supported.
- The editor snapshots the active scene, world, camera, timeline and Edit Mode settings before export. It switches to final quality, removes editor helpers by default, verifies decoded dimensions / duration / effective FPS, then restores the edit snapshot in `finally`. A recovery marker is retained if restoration fails or the tab reloads. Each completed rendered frame is committed as an IndexedDB Blob before the frame counter advances.
- Finished videos are downloaded from the editor. **This build intentionally does not include `render.get_video_url`, hosted-video-link generation, or a Send-to-Claude button/sender.**
- `render.export_summary` previews FPS, frame range, duration and output dimensions. `render.export_png_sequence` remains available for PNG ZIP output. `render.list_recoverable_exports`, `render.resume_export` and `render.discard_export_checkpoint` expose crash recovery to MCP; the editor also shows Resume / Discard controls after reload. Resume checks the original scene fingerprint, renders only missing frames, and re-encodes from the stored frame images.

## Scene, animation and movie tools
- `scene.generate_town`: builds a configurable, coloured town using `village`, `suburban`, `downtown` or `modern` style and `sparse`, `normal` or `dense` layout. It creates the road, buildings/houses and optional trees, lamps and cars as a single bounded prop batch.
- `model.create_props`, `scene.set_colors` and `animation.keyframe_set_many` support bounded batch edits. The batch APIs validate inputs and roll back newly created props / project changes on failure. `studio.batch` supports a dry-run plan and transactional project rollback for eligible calls.
- `shots.list`, `shots.set`, and `shots.coverage_check` manage shot names, cameras, shot lengths, lens, camera moves, transitions, reordering and camera coverage checks.
- `film.apply_look` changes the film grade while preserving the current HDRI and fog. Built-in looks include golden hour, teal/orange, noir, dreamy and vivid.
- `project.health`, `project.save_version`, `project.list_versions`, `project.restore_version`, `studio.undo`, `studio.redo`, `studio.get_journal`, summary/paged `studio.get_state`, and paged `scene.list_objects` / `scene.find_objects` support review and recovery.

## Reliability and rendering helpers
- Numeric animation/property paths remain numbers; nonnumeric values are rejected for numeric fields and numeric keys default to smooth interpolation.
- Repeated MCP calls with the same `requestId` replay a completed result. A request intent is persisted before side effects; an interrupted/uncertain request is not automatically repeated, preventing duplicate imports or scene objects. Inspect `studio.get_journal` / `studio.get_state` before retrying with a new ID.
- `rig.auto_rig` returns serializable bone IDs/names, not live Babylon objects. `title.add` / `caption.add` accept `cameraId`. `camera.create` accepts a target. `library.status` reports current Sketchfab token state; model imports can specify a target height in metres.
- `render.capture_frame` and `render.storyboard` hide gizmos, empties, grids and other editor helpers by default; set `includeHelpers:true` only for debugging.
- Edit Mode defaults to a 75% render scale and 30 FPS cap, with optional shadows/lights, low-poly LOD, frustum culling, FPS cap and battery saver. Viewport redraw is event-driven while idle and pauses when hidden.

## Known limitations
- Video rendering and scene sampling still run in the editor tab; encoding is not delegated to a dedicated worker.
- A browser crash during export restores the saved Edit Mode/project state on reload and preserves all fully checkpointed frames. A frame that was being saved at the instant of a crash may be rendered again; the export never advances past the last durable frame. Resuming requires the project to match the original scene. Checkpoint storage is subject to browser IndexedDB quota; reduce resolution or frame range if the browser reports insufficient storage.
- No hosted video URL or Send-to-Claude video delivery is present by request. Exported videos remain available as a local editor download.
