# Performance and export

## While editing: draft
`performance.set_quality_profile {profile: "draft"}` sets very low editor quality: coarse meshes, shadows and editor VFX off, low frame rate. Stay here for all building and animating.

## Before export: final
`performance.set_quality_profile {profile: "final"}`, then do the VFX pass in `05_LIGHTING_AND_VFX.md`, then check every shot.

## Export
- `render.export_video {preset: "max", cameraOnly: true}` for the highest quality (3840x2160, or the matching vertical size for a 9:16 project). If the computer cannot manage it, use `"cinema"` or `"shorts"` and tell the user.
- `cameraOnly: true` renders only what the camera can see, like Blender's camera culling: effects and objects outside the view are skipped for that frame. `keepOffscreenShadows` (default true) keeps off-screen objects whose shadows are visible; set false only when no shadow matters.
- Poll `render.export_status` until it is done, then tell the user where the file is.
- Run `project.health` and `shots.coverage_check` before the final export.
- If an export is interrupted, use `render.list_recoverable_exports` and `render.resume_export`.
