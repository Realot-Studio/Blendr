# Blendr Studio MCP — Complete 241-tool catalogue

**Published tools: 241**

This catalogue is generated directly from `mcp-server/tool-definitions.json`. The schemas are authoritative; this document is a readable index.

## UI inventory and direct control

The live UI API lists every currently mounted control, including hidden tabs and menu actions. Inspector controls are conditional on selected object type; re-query after selecting a mesh, camera, light, title, particle emitter, bone, etc. Canvas gestures are represented by graph/timeline/scene tools.

### `studio.get_state`
Return the active project, timeline, selection, camera, and a full summary of editor objects.

- No arguments.

### `performance.get_settings`
Return edit-mode rendering performance settings.

- No arguments.

### `performance.set_settings`
Update edit-mode rendering quality. Final renders temporarily use full quality, textures, lights and shadows.

- `vertexRatio` (number) — Mesh simplification quality for editing (`0.05` is lowest, `1` is full quality).
- `shadows` (boolean) — Render shadows in edit mode.
- `lights` (boolean) — Render scene lights in edit mode.
- `frustumCulling` (boolean) — Render only meshes inside the active camera frustum.
- `cullingDistance` (number) — Maximum edit camera distance for mesh rendering.
- `rawMode` (boolean) — Hide textures in edit mode while keeping model geometry and base colors.

### `scene.list_objects`
List all editor objects with ids, hierarchy, transforms, type and mesh topology.

- `kind` (string) — Optional object kind filter.
- `includeHelpers` (boolean) — Include helper and hidden objects.

### `scene.list_scenes`
List all persisted project scenes and identify the active scene.

- No arguments.

### `scene.create_scene`
Create a new blank/default scene and make it active.

- `name` (string) — Optional scene name.

### `scene.duplicate_scene`
Duplicate a scene, including its project data and referenced assets, and make the copy active.

- `id` (string) — Scene id; defaults to the active scene.
- `name` (string) — Optional duplicate name.

### `scene.delete_scene`
Delete a scene. The project keeps at least one scene.

- `id` (string) — Scene id; defaults to the active scene.

### `scene.open_scene`
Load a persisted scene and make it active.

- `id` (string) **required** — Scene id.

### `scene.rename_scene`
Rename a persisted scene.

- `id` (string) **required** — Scene id.
- `name` (string) **required** — New scene name.

### `scene.add_object`
Create an object in the scene. Supported types include primitives, camera, light, group, empty, character, prop, particle effect, title and caption.

- `type` (string) **required** — Object type or primitive name: cube, sphere, cylinder, cone, capsule, torus, knot, ico, disc, ring, tube, plane, camera, light, sun, point, spot, group, empty, character, prop, fx, title, caption.
- `name` (string) — Optional object name.
- `position` (array) — Optional position vector [x,y,z].
- `color` (string) — Optional material or light color in #RRGGBB format.
- `options` (object) — Optional type-specific settings such as light type, prop type, title text, or character rig option.

### `scene.select_object`
Select a scene object by its stable id or exact name.

- `id` (string) **required** — Object id or name.

### `scene.duplicate_object`
Duplicate an object and its supported child hierarchy.

- `id` (string) **required** — Source object id or name.
- `offset` (array) — Position offset [x,y,z].

### `scene.delete_object`
Delete an object and its dependent keyframes / rig data.

- `id` (string) **required** — Object id or name.

### `scene.rename_object`
Rename a scene object.

- `id` (string) **required** — Object id or name.
- `name` (string) **required** — New object name.

### `scene.set_transform`
Set object transform. Rotation values are degrees. Omitted components remain unchanged.

- `id` (string) **required** — Object id or name.
- `position` (array) — Position [x,y,z].
- `rotationDeg` (array) — Euler rotation in degrees [x,y,z].
- `scale` (array) — Scale [x,y,z].

### `scene.set_visible`
Show or hide an object and its children.

- `id` (string) **required** — Object id or name.
- `visible` (boolean) **required** — True to show; false to hide.

### `scene.set_parent`
Reparent an object while preserving its world transform.

- `id` (string) **required** — Child object id or name.
- `parentId` (string) **required** — Parent object id/name, or empty string to unparent.

### `scene.set_property`
Set an inspector property or key it at a frame. Numeric values interpolate; text and boolean values use step keys.

- `id` (string) **required** — Object id or name.
- `sub` (string) — Optional base: empty, light, camera, material, title, opt, meta.
- `path` (string) **required** — Dot path relative to base, e.g. intensity, roughness, position.y.
- `value` (any) **required** — JSON-compatible inspector value. If frame is set, numbers interpolate and strings/booleans are held as discrete step keys.
- `frame` (integer) — Optional frame to key the value at instead of setting only the current value.
- `interpolation` (string) · choices: smooth, linear, step, bounce, elastic — Key interpolation: smooth, linear, step, bounce, elastic.

### `model.subdivide`
Subdivide a selected rigid mesh into four triangles per source triangle per level (1–3 levels).

- `id` (string) — Mesh id/name; defaults to current selection.
- `levels` (integer) — Subdivision levels (1–3).

### `model.recalculate_normals`
Recalculate smooth vertex normals for a mesh.

- `id` (string) — Mesh id/name; defaults to current selection.

### `model.set_shading`
Switch a mesh to flat or smooth shading.

- `id` (string) — Mesh id/name; defaults to current selection.
- `mode` (string) **required** · choices: flat, smooth — Shading mode.

### `model.mirror`
Create a mirrored duplicate along X, Y, or Z.

- `id` (string) — Mesh id/name; defaults to current selection.
- `axis` (string) **required** · choices: x, y, z — Mirror axis.
- `offset` (number) — Offset from source object.

### `model.apply_transforms`
Bake a mesh root transform into vertex positions.

- `id` (string) — Mesh id/name; defaults to current selection.

### `model.mesh_info`
Return topology, vertex count, triangle count, and mesh material info.

- `id` (string) — Mesh id/name; defaults to current selection.

### `uv.project`
Create actual UV coordinates using a seam-aware projection. Box atlas uses a six-face cross layout; sphere/cylinder split seams.

- `id` (string) — Mesh id/name; defaults to current selection.
- `mode` (string) **required** · choices: box, sphere, cylinder, planar — Projection mode.

### `uv.transform`
Scale, rotate, flip and offset an existing UV layout.

- `id` (string) — Mesh id/name; defaults to current selection.
- `scaleU` (number) — U scale.
- `scaleV` (number) — V scale.
- `offsetU` (number) — U offset.
- `offsetV` (number) — V offset.
- `rotateDeg` (number) — Rotation around UV center in degrees.
- `flipU` (boolean) — Flip horizontally.
- `flipV` (boolean) — Flip vertically.

### `uv.get_layout`
Return UV availability, bounds and mesh topology for a mesh.

- `id` (string) — Mesh id/name; defaults to current selection.

### `material.create`
Create a PBR material and optionally assign it to a mesh.

- `name` (string) **required** — Material name.
- `color` (string) — Albedo color #RRGGBB.
- `roughness` (number) — Roughness 0–1.
- `metallic` (number) — Metallic 0–1.
- `meshId` (string) — Optional mesh id/name to receive it.

### `material.set_properties`
Update PBR material scalar/color settings on a mesh.

- `id` (string) — Mesh id/name; defaults to current selection.
- `properties` (object) **required** — Properties may include albedoColor, emissiveColor (#RRGGBB), roughness, metallic, alpha, emissiveIntensity, environmentIntensity, indexOfRefraction, backFaceCulling, clearCoatIntensity and sheenIntensity.

### `texture.generate`
Generate an offline PNG procedural texture asset and optionally assign it to the selected mesh PBR slot.

- `type` (string) **required** · choices: checker, grid, stripes, gradient, noise, brick, wood, fabric, stone, metal — Pattern type.
- `name` (string) — Optional asset name.
- `colorA` (string) — First color #RRGGBB.
- `colorB` (string) — Second color #RRGGBB.
- `size` (integer) — Texture dimensions (64–2048).
- `scale` (integer) — Pattern density (1–64).
- `seed` (integer) — Noise seed.
- `slot` (string) · choices: albedo, normal, metalRough, emissive, ao, opacity — PBR texture slot.
- `meshId` (string) — Optional target mesh id/name.

### `texture.assign_asset`
Assign an imported/generated image asset to a PBR texture slot.

- `meshId` (string) — Target mesh id/name.
- `slot` (string) **required** · choices: albedo, normal, metalRough, emissive, ao, opacity — Texture slot.
- `assetId` (string) **required** — Image asset id.

### `texture.clear_slot`
Clear a texture slot from a mesh material.

- `meshId` (string) — Target mesh id/name.
- `slot` (string) **required** · choices: albedo, normal, metalRough, emissive, ao, opacity — Texture slot.

### `asset.list`
List imported images, audio files, and model assets.

- No arguments.

### `asset.import_image`
Import image bytes as a project asset. Supply base64 bytes without a data URL prefix.

- `name` (string) **required** — File name including extension.
- `mimeType` (string) **required** — Image MIME type such as image/png.
- `base64` (string) **required** — Base64-encoded image bytes.

### `camera.create`
Create a scene camera, optionally positioned and aimed at a target.

- `name` (string) — Optional camera name.
- `position` (array) — Position [x,y,z].
- `target` (array) — Look-at target [x,y,z].
- `fovDeg` (number) — Field of view in degrees.

### `camera.activate`
Set a camera active for preview and render.

- `id` (string) **required** — Camera id/name.

### `camera.cut`
Create a camera cut at a frame.

- `id` (string) **required** — Camera id/name.
- `frame` (integer) — Cut frame; defaults to playhead.

### `camera.move`
Generate keyframed camera motion.

- `id` (string) **required** — Camera id/name.
- `type` (string) **required** · choices: orbit, dolly_in, dolly_out, truck, crane_up, crane_down, pan, shake, push_to_target — Camera move type.
- `start` (integer) — Start frame.
- `length` (integer) — Move length in frames.
- `amount` (number) — Move strength.
- `targetId` (string) — Optional look-at target id/name.

### `lighting.create`
Create a point, spot, or sun light.

- `type` (string) **required** · choices: sun, point, spot — Light type.
- `name` (string) — Optional name.
- `position` (array) — Light position.
- `color` (string) — Light color #RRGGBB.
- `intensity` (number) — Light intensity.

### `lighting.apply_preset`
Apply a cinematic world and lighting setup.

- `preset` (string) **required** · choices: day, golden_hour, sunset, dusk, night, overcast, foggy, noir, studio — Lighting preset.

### `animation.set_frame`
Move the playhead to a frame.

- `frame` (number) **required** — Frame number.

### `animation.play`
Start timeline playback.

- No arguments.

### `animation.pause`
Pause timeline playback.

- No arguments.

### `animation.set_range`
Set frame range and duration.

- `start` (integer) **required** — Start frame.
- `end` (integer) **required** — End frame.

### `animation.set_fps`
Set timeline frame rate.

- `fps` (integer) **required** — FPS (1–120).

### `animation.keyframe_set`
Create or replace a keyframe. Numeric values interpolate; text and boolean values are held as step keys.

- `id` (string) **required** — Object id/name, or "film".
- `sub` (string) — Optional base name: light, camera, material, title, opt, meta.
- `path` (string) **required** — Dot path of numeric property.
- `frame` (integer) — Frame; defaults to playhead.
- `value` (any) — Optional value; omit to capture the current property value.
- `interpolation` (string) · choices: smooth, linear, step, bounce, elastic — Interpolation.

### `animation.keyframe_delete`
Delete a keyframe for a property at a frame.

- `id` (string) **required** — Object id/name, or "film".
- `sub` (string) — Optional base name.
- `path` (string) **required** — Property path.
- `frame` (integer) — Frame; defaults to playhead.

### `animation.keyframe_list`
List all keyframe tracks for an object, or all tracks when no id is supplied.

- `id` (string) — Optional object id/name.

### `animation.key_selected`
Key the selected object position, rotation and scale at the current frame.

- `id` (string) — Optional object id/name; defaults to selected.

### `rig.create_armature`
Create a new armature root with a starter bone.

- `name` (string) — Armature name.

### `rig.auto_rig`
Run the built-in automatic rigging workflow on a character root.

- `id` (string) — Character root id/name; defaults to selected.

### `rig.list_bones`
List bones and their ids from the current rigs.

- No arguments.

### `expression.apply`
Apply a built-in or saved facial expression to a character with compatible blendshapes.

- `id` (string) — Character/head id; defaults to selected.
- `name` (string) **required** — Expression preset name.
- `amount` (number) — Expression strength 0–1.

### `expression.key`
Key an expression preset at a given frame.

- `id` (string) — Character/head id; defaults to selected.
- `name` (string) **required** — Expression preset name.
- `amount` (number) — Expression strength.
- `frame` (integer) — Frame; defaults to playhead.

### `title.add`
Add a title card to the active camera at an optional frame range.

- `text` (string) — Main title text.
- `subtitle` (string) — Subtitle text.
- `start` (integer) — Fade start frame.
- `end` (integer) — Fade end frame.
- `background_opacity` (number) — Card background opacity 0–1.

### `caption.add`
Add a camera-attached dialogue caption.

- `text` (string) **required** — Caption text.
- `start` (integer) — Start frame.
- `end` (integer) — End frame.
- `y` (number) — Vertical position fraction.

### `audio.import`
Import audio from base64 bytes and place a clip at the current playhead.

- `name` (string) **required** — Audio file name.
- `mimeType` (string) **required** — Audio MIME type.
- `base64` (string) **required** — Base64-encoded audio bytes.

### `audio.list_clips`
List audio clips on the timeline with positions, trims, volume and fades.

- No arguments.

### `sequencer.add_overlay`
Add an image overlay clip from an imported image asset.

- `assetId` (string) **required** — Image asset id.
- `start` (integer) — Start frame.
- `frames` (integer) — Duration in frames.

### `sequencer.list_overlays`
List image overlay clips.

- No arguments.

### `render.capture_frame`
Render the requested frame as a PNG image and return it as MCP image content.

- `frame` (integer) — Frame number; defaults to playhead.

### `render.storyboard`
Render a contact sheet of frames for visual review of the whole movie.

- `frames` (array) — Optional specific frame list.
- `columns` (integer) — Contact sheet columns (1–6).
- `width` (integer) — Thumbnail width in pixels.

### `render.export_png_sequence`
Render the complete output range to a ZIP of numbered frame images. The MCP server returns it as a generic file attachment.

- No arguments.

### `render.export_video`
Alias for `render.request_video`. Queue a local frame-exact video export; poll `render.export_status` for progress. The finished video is downloaded in the editor.

- `preset` (draft, standard, cinema, shorts, max) — Resolution / quality preset; FPS always comes from the timeline.
- `startFrame`, `endFrame` (integers) — Optional inclusive export range.
- `camera` (string) — Optional camera ID or exact name.
- `includeAudio` (boolean) — Include timeline audio (default true).
- `format` (mp4 or webm) — MP4 is preferred; WebM is an alternative where supported.


### `render.list_recoverable_exports`
List interrupted, failed or cancelled local video exports that have durable frame checkpoints. Each result includes the job ID, preset, saved-frame count and timeline range.

### `render.resume_export`
Resume a saved export from the last consecutively checkpointed frame. The current scene must match the original export scene. Missing frames are rendered again; video encoding is rebuilt from all saved frame images.

- `jobId` (string, required) — Saved export job ID.

### `render.discard_export_checkpoint`
Delete the saved frame images and metadata for an interrupted, failed or cancelled export.

- `jobId` (string, required) — Saved export job ID to discard.

### `project.get_data`
Return serialized scene, assets index, animation tracks, shots, film settings and project metadata as JSON.

- No arguments.

### `project.export`
Package the project and embedded assets as a .blendr archive and return a generic file attachment.

- No arguments.

### `script.execute`
Execute a JavaScript script against the same Blendr scripting API available in the Script panel. The script can create, edit, animate, import supported data, and initiate renders. This is powerful: only connect trusted MCP clients.

- `code` (string) **required** — JavaScript code. Use the global Blendr object.

### `scene.create_group`
Create a named transform group in the scene.

- `name` (string) — Group name.
- `position` (array) — Optional group position [x,y,z].

### `scene.create_empty`
Create an editor Empty / transform locator.

- `name` (string) — Empty name.
- `position` (array) — Position [x,y,z].

### `scene.duplicate_array`
Create a linear array of registered duplicates from a selected scene object.

- `id` (string) **required** — Source object id or exact name.
- `count` (integer) — Number of copies (clamped by editor).
- `offset` (array) — Per-copy positional offset [x,y,z].

### `model.create_prop`
Create a complete built-in movie prop (multi-mesh grouped asset).

- `type` (string) **required** — Prop type returned by model.list_prop_types.
- `name` (string) — Optional object name.
- `position` (array) — World position [x,y,z].
- `rotationY` (number) — Y rotation in degrees.
- `scale` (number) — Uniform scale.
- `options` (object) — Additional type-specific prop settings.

### `model.scatter_props`
Scatter a built-in prop type across a circular area.

- `type` (string) **required** — Prop type.
- `count` (integer) — Number of props; maximum 200.
- `radius` (number) — Scatter radius.
- `center` (array) — Center [x,y,z].
- `minScale` (number) — Minimum random uniform scale.
- `maxScale` (number) — Maximum random uniform scale.

### `model.create_water`
Create a translucent water surface mesh.

- `size` (number) — Square water surface size.
- `color` (string) — Water color #RRGGBB.
- `y` (number) — Water surface height.

### `model.list_prop_types`
List completed procedural movie prop types available to model.create_prop / model.scatter_props.

- No arguments.

### `fx.create_effect`
Create a ready-to-use particle effect: rain, snow, fire, smoke or sparks.

- `type` (string) **required** — Particle effect name: rain, snow, fire, smoke, sparks.
- `position` (array) — Emitter position [x,y,z].
- `rate` (number) — Emission rate multiplier.
- `speed` (number) — Particle speed multiplier.
- `spread` (number) — Emitter spread multiplier.

### `world.get_settings`
Read world sky, ambient light, fog, HDRI and grid settings.

- No arguments.

### `world.set_sky`
Set the procedural sky gradient; this clears the active HDR environment.

- `top` (string) — Upper sky color #RRGGBB.
- `bottom` (string) — Horizon / lower sky color #RRGGBB.

### `world.set_fog`
Enable or disable linear world fog.

- `enabled` (boolean) — False disables fog.
- `color` (string) — Fog color #RRGGBB.
- `near` (number) — Fog start distance.
- `far` (number) — Fog end distance.

### `world.set_ambient`
Set ambient light intensity, ambient sky / ground tints and environment reflection intensity.

- `intensity` (number) — Ambient intensity 0–5.
- `skyColor` (string) — Ambient sky tint #RRGGBB.
- `groundColor` (string) — Ambient ground tint #RRGGBB.
- `environmentIntensity` (number) — Environment reflection intensity 0–5.

### `world.clear_hdri`
Remove the loaded HDRI and restore the procedural sky.

- No arguments.

### `world.toggle_grid`
Toggle the editor viewport ground grid.

- No arguments.

### `film.get_settings`
Read cinematic grade, post-processing toggles, resolution and quality settings.

- No arguments.

### `film.set_properties`
Set cinematic film parameters (all are keyframeable through scene.set_property using id="film").

- `properties` (object) **required** — Numeric film values. Supported keys: fade, exposure, contrast, warm, sat, bars, vig, grain, aber, bloom, bloomThreshold, dofFocus, dofFStop, dofFocal.

### `film.apply_grade`
Apply a finished cinematic grade preset.

- `grade` (string) **required** — Preset: natural, warm_sunset, cold_blue, noir, vintage, dreamy, horror, cyberpunk or vivid.

### `film.set_dof`
Enable or disable depth of field and configure focus distance, f-stop and focal length.

- `enabled` (boolean) **required** — Enable depth of field.
- `focus` (number) — Focus distance.
- `fStop` (number) — Camera f-stop.
- `focalLength` (number) — Lens focal length in mm.

### `film.set_ssao`
Enable or disable screen-space ambient occlusion.

- `enabled` (boolean) **required** — True enables SSAO.

### `film.reset`
Reset cinematic film settings to defaults.

- No arguments.

### `camera.track_target`
Make a camera continuously aim at a target object.

- `id` (string) **required** — Camera id or name.
- `targetId` (string) — Target object id or name; omit to clear tracking.

### `camera.list_cuts`
List the movie camera cut / shot schedule.

- No arguments.

### `camera.remove_cut`
Remove the closest camera cut around a timeline frame.

- `frame` (number) — Timeline frame; defaults to current frame.
- `tolerance` (number) — Maximum frame distance from the requested frame.

### `animation.save_clip`
Save the keyed animation of an object or rig subtree as a reusable named clip.

- `id` (string) **required** — Root object or armature id / name.
- `name` (string) **required** — New clip name.

### `animation.apply_clip`
Apply a saved animation clip to a compatible object / rig by matching descendant names.

- `id` (string) **required** — Target object or armature id / name.
- `name` (string) **required** — Saved clip name.
- `frame` (number) — Start frame.
- `loops` (integer) — Number of repetitions.

### `animation.delete_clip`
Delete a saved reusable animation clip.

- `name` (string) **required** — Clip name.

### `animation.list_clips`
List saved animation clips and animation clips imported with GLTF / GLB models.

- No arguments.

### `animation.generate_walk_cycle`
Generate a loopable walk cycle for the built-in auto-rigged humanoid bone naming convention.

- `id` (string) **required** — Character / rig root id or name.
- `start` (number) — First keyframe.
- `steps` (integer) — Alternating pose count.
- `stepFrames` (integer) — Frame spacing between poses.
- `swing` (number) — Arm / leg angular swing in radians.
- `bob` (number) — Hip vertical bounce amplitude.

### `animation.play_imported_clip`
Play a GLTF / GLB animation clip imported with a model.

- `id` (string) — Imported clip id.
- `name` (string) — Imported clip name alternative.
- `loop` (boolean) — Loop the clip.

### `rig.add_bone`
Create a bone in an existing armature.

- `rigId` (string) **required** — Armature id.
- `parentId` (string) — Optional parent bone id; omit to parent to armature.
- `name` (string) — Bone name.
- `position` (array) — Local head position [x,y,z].
- `length` (number) — Visual bone length.

### `rig.add_child_bone`
Create a child bone below the specified bone.

- `id` (string) **required** — Parent bone id or name.
- `length` (number) — Optional child offset / bone length.

### `rig.add_sibling_bone`
Create a sibling bone beside an existing bone.

- `id` (string) **required** — Reference bone id or name.

### `rig.set_bone_length`
Scale the first child bone offset to change the parent bone length.

- `id` (string) **required** — Parent bone id or name.
- `length` (number) **required** — New bone length.

### `rig.rename_bone`
Rename a rig bone.

- `id` (string) **required** — Bone id or name.
- `name` (string) **required** — New bone name.

### `rig.bind_mesh`
Bind an unskinned mesh to an armature using automatic distance-based weights.

- `meshId` (string) **required** — Mesh id or name.
- `rigId` (string) **required** — Armature id.
- `power` (number) — Distance weighting power.
- `influences` (integer) — Maximum influences (1–4).

### `rig.unbind_mesh`
Remove skin weights and detach a mesh from its armature.

- `meshId` (string) **required** — Skinned mesh id or name.

### `rig.normalize_weights`
Normalize each vertex skin-weight sum to 1.

- `meshId` (string) **required** — Skinned mesh id or name.

### `rig.smooth_weights`
Smooth the skin weights across connected mesh vertices.

- `meshId` (string) **required** — Skinned mesh id or name.
- `passes` (integer) — Smoothing passes.

### `rig.create_ik`
Create a CCD inverse-kinematics chain on a limb tip bone.

- `tipId` (string) **required** — Tip bone id or name (hand / foot).
- `length` (integer) — Number of parent bones included.

### `rig.remove_ik`
Remove an IK chain by tip bone id or chain index.

- `tipId` (string) — Tip bone id or name.
- `index` (integer) — IK chain index, when tipId is not supplied.

### `rig.flip_ik`
Reverse the bend direction of an IK chain.

- `index` (integer) **required** — IK chain index.

### `rig.bake_ik_to_fk`
Bake an IK chain into ordinary FK rotation keys over the playback range and disable the IK chain.

- `index` (integer) **required** — IK chain index.
- `step` (integer) — Sample every N frames.

### `rig.reset_pose`
Restore one bone subtree or the entire rig to its captured rest pose.

- `id` (string) — Optional bone or armature root id; when supplied, resets that bone subtree. Omit to reset all bones.

### `rig.capture_rest_pose`
Capture the current rest pose for all bones, or for a specified bone and its descendant bone chain.

- `id` (string) — Optional bone or armature root id; when supplied, captures the entire bone subtree.

### `rig.key_pose`
Insert rotation keys for a bone or all bones at the current frame.

- `id` (string) — Optional bone or armature root id; when supplied, keys that bone subtree.

### `rig.mirror_pose`
Mirror the current pose across the character local YZ plane.

- `id` (string) — Optional bone or armature root id; when supplied, mirrors that bone subtree.

### `rig.set_xray`
Toggle translucent x-ray display for skinned meshes.

- `enabled` (boolean) **required** — True enables x-ray.

### `sequencer.remove_overlay`
Remove a title/image overlay clip from the movie sequencer.

- `id` (string) **required** — Overlay clip id.

### `sequencer.split_overlay`
Split a sequencer overlay at a timeline frame.

- `id` (string) **required** — Overlay clip id.
- `frame` (number) — Split frame; defaults to playhead.

### `sequencer.duplicate_overlay`
Duplicate an overlay clip immediately after its current end.

- `id` (string) **required** — Overlay clip id.

### `sequencer.reorder_overlay`
Move an overlay one layer up or down.

- `id` (string) **required** — Overlay clip id.
- `direction` (string) **required** — up or down.

### `audio.remove_clip`
Remove an audio clip from the movie timeline.

- `id` (string) **required** — Audio clip id.

### `audio.split_clip`
Split an audio clip at a timeline frame.

- `id` (string) **required** — Audio clip id.
- `frame` (number) — Split frame; defaults to playhead.

### `audio.duplicate_clip`
Duplicate an audio clip immediately after its current end.

- `id` (string) **required** — Audio clip id.

### `audio.update_clip`
Update audio clip edit settings.

- `id` (string) **required** — Audio clip id.
- `properties` (object) **required** — Allowed keys: start, inPoint, outPoint, volume, pitch, speed, fadeIn, fadeOut, mute, name.

### `render.get_settings`
Read render dimensions, video bitrate, fps and frame range.

- No arguments.

### `render.set_settings`
Set render output resolution, quality bitrate and/or frames per second.

- `width` (integer) — Output width 160–7680.
- `height` (integer) — Output height 90–4320.
- `qualityMbps` (number) — Video bitrate from 1 to 60 Mbps.
- `fps` (integer) — Timeline and render frame rate (1–120).

### `library.status`
Check Sketchfab search/download authorization and Poly Haven library availability.

- No arguments.

### `library.sketchfab_connect`
Connect Sketchfab search, metadata and model imports using the user API token.

- `apiToken` (string) **required** — Sketchfab API token from Settings → Password & API. The editor attempts this token for the Download API too.

### `library.sketchfab_set_oauth_token`
Optional compatibility fallback: add a user OAuth2 access token if Sketchfab rejects API-token authentication for the Download API. This is not required to connect, search or attempt an import.

- `oauthAccessToken` (string) **required** — Sketchfab user OAuth2 access token.

### `library.sketchfab_disconnect`
Disconnect Sketchfab and clear API / OAuth access tokens from the editor session.

- No arguments.

### `library.search_sketchfab`
Search Sketchfab models and return names, metadata and thumbnail URLs. Imports attempt the connected API token first; a saved OAuth token is only a fallback. For each candidate, call library.preview_thumbnail with its thumbnailUrl so the AI can inspect the actual image before choosing an import.

- `query` (string) — Search phrase.
- `sortBy` (string) — Sort: -relevance, -likeCount, -viewCount or -publishedAt.
- `limit` (integer) — Maximum results 1–24.

### `library.get_sketchfab_model`
Retrieve detailed Sketchfab metadata for a model UID, including downloadable status, author, license and thumbnail.

- `modelId` (string) **required** — 32-character Sketchfab model UID.

### `library.search_polyhaven`
Search Poly Haven HDRIs, 3D models or PBR textures. Returns metadata and thumbnails. These assets are CC0. For each candidate, call library.preview_thumbnail with its thumbnailUrl; call library.get_polyhaven_files to compare available maps and resolutions before importing.

- `type` (string) — Asset type: hdris, models or textures.
- `query` (string) — Search phrase matched against name, category and tags.
- `limit` (integer) — Maximum results 1–50.

### `library.preview_thumbnail`
Fetch and return an actual image for an asset thumbnail so the AI can visually inspect it before import. The server returns the downloaded bytes as an MCP image content block, not just a URL.

- `thumbnailUrl` (string) **required** — Thumbnail URL copied unchanged from a Sketchfab / Poly Haven search result.
- `name` (string) — Optional asset name for the image caption.

### `library.import_polyhaven_asset`
Import a Poly Haven model, apply an HDRI to the world, or import and optionally assign a PBR texture set.

- `assetId` (string) **required** — Poly Haven asset slug returned by library.search_polyhaven.
- `type` (string) **required** — Asset type: models, hdris or textures.
- `resolution` (string) — Requested resolution: 1k, 2k, 4k, 8k where available.
- `position` (array) — Optional world position for imported 3D models.
- `meshId` (string) — Optional target mesh id for assigning downloaded texture maps.

### `library.import_sketchfab_url`
Import a Sketchfab model-page URL after verifying its downloadable status. The connected API token is attempted first; a saved OAuth token is only a fallback.

- `url` (string) **required** — Full Sketchfab model page URL, e.g. https://sketchfab.com/3d-models/model-name-<uid>.

### `library.import_model_url`
Import a direct URL to a GLB, GLTF, OBJ, STL or ZIP model file (CORS and host access must allow retrieval).

- `url` (string) **required** — Direct HTTP(S) model file URL.

### `scene.find_objects`
Find scene objects by case-insensitive name or object kind and return their IDs, transforms and mesh summaries.

- `query` (string) — Optional substring to match object names or object kinds.
- `kind` (string) — Optional exact kind filter, such as mesh, camera, light, bone or title.

### `animation.get_property_value`
Read an inspector property at the current timeline frame. Use id="film" for film-wide properties.

- `id` (string) **required** — Object ID/name, or the literal "film".
- `sub` (string) — Optional property owner such as light, camera, material, title, ps, opt, hinge, pivot, meta or bone.
- `path` (string) **required** — Dot-separated property path, e.g. position.x, intensity, roughness or text.

### `lighting.create_three_point`
Create a cinematic three-point lighting rig (key, fill and rim spotlights) aimed at a scene point.

- `center` (array) — World-space aim point [x,y,z].

### `lighting.list_presets`
List the built-in cinematic lighting presets and their sky, sun, fog and film-grade settings.

- No arguments.

### `camera.create_from_view`
Create a new scene camera matching the current editor viewport position, target and field of view.

- No arguments.

### `camera.list_cameras`
List all scene cameras with stable IDs, transforms, object properties and whether each camera is currently active.

- No arguments.

### `library.get_polyhaven_asset`
Get one Poly Haven asset record plus its available download formats and resolutions.

- `assetId` (string) **required** — Asset slug from library.search_polyhaven.
- `type` (string) — Asset type: hdris, models or textures.

### `library.get_polyhaven_files`
Inspect the downloadable file tree for a Poly Haven asset, including available resolution, maps, format, file size and URL.

- `assetId` (string) **required** — Poly Haven asset slug from library.search_polyhaven.

### `library.refresh_polyhaven`
Clear cached Poly Haven asset indexes so the next search fetches the latest library listing.

- `type` (string) — Optional asset type: hdris, models or textures. Omit to refresh all.

### `scene.set_pivot_mode`
Set the selected object transform pivot to its object origin, its custom pivot or the global 3D cursor.

- `mode` (string) **required** — Pivot mode: origin, custom or cursor.
- `id` (string) — Optional object ID/name to select before changing the pivot mode.

### `scene.set_custom_pivot`
Place the selected object custom pivot at an explicit world-space point. The object keeps its current visible position.

- `id` (string) **required** — Scene object ID or exact name.
- `position` (array) **required** — World-space pivot position [x,y,z].

### `scene.set_3d_cursor`
Move the editor 3D Cursor to a world-space coordinate for cursor-based pivoting.

- `position` (array) **required** — World-space cursor position [x,y,z].

### `scene.cursor_to_selection`
Move the 3D Cursor to the selected object origin, or to the supplied object ID/name.

- `id` (string) — Optional object ID/name to select before moving the cursor.

### `expression.list`
List built-in and user-saved facial expression presets.

- No arguments.

### `expression.list_morphs`
List morph targets / blendshapes on the supplied object subtree, or all scene meshes when id is omitted.

- `id` (string) — Optional character root / head / mesh ID or name.

### `expression.save`
Save the current morph-target weights on a character subtree as a reusable named expression.

- `id` (string) **required** — Character root, head or mesh ID/name.
- `name` (string) **required** — Name for the saved expression preset.

### `expression.delete`
Delete a user-saved expression preset by name.

- `name` (string) **required** — Saved expression name.

### `expression.reset`
Reset morph-target influences to zero on the selected object subtree, or across all editor meshes if id is omitted.

- `id` (string) — Optional character root/head/mesh ID or name.

### `expression.key_all_morphs`
Create keyframes for every morph target in the selected object subtree at a specified frame.

- `id` (string) — Optional character root/head/mesh ID or name.
- `frame` (integer) — Timeline frame; defaults to the current frame.

### `studio.get_ui_inventory`
List every currently mounted editor tab, panel, menu action, toolbar, timeline and UI control, including hidden workspace tabs. Inspector controls vary by selected object type; re-query after changing selection.

- No arguments.

### `ui.list_controls`
Discover all mounted UI controls including inspector fields, graph/timeline controls, menu actions, toolbar buttons, dropdown options and hidden tabs. Returns stable control IDs for ui.inspect_control, ui.set_control and ui.click_control.

- `query` (string)
- `group` (string)
- `tab` (string)
- `type` (string)
- `includeHidden` (boolean)
- `limit` (integer)

### `ui.inspect_control`
Inspect one control by ID, including its current value, label, group, tab, available options, constraints and whether it is clickable.

- `controlId` (string) **required**

### `ui.set_control`
Set a mounted input, checkbox, range, color, text, number or dropdown control by the ID returned from ui.list_controls. The editor native change handlers are invoked so the same operation as the UI is performed.

- `controlId` (string) **required**
- `value` (any)

### `ui.click_control`
Click a mounted button, menu action, tab or other clickable editor control by the ID returned from ui.list_controls. This invokes the editor control itself.

- `controlId` (string) **required**

### `graph.list_curves`
List animation graph curves and every keyframe for the selected object or an explicit object/film owner. Includes property path, values, interpolation and evaluated current value.

- `id` (string)

### `graph.evaluate_curve`
Sample an animation graph curve across a frame range for plotting, preview or analysis.

- `id` (string) **required**
- `sub` (string)
- `path` (string) **required**
- `from` (number)
- `to` (number)
- `samples` (integer)

### `graph.add_keyframe`
Add a key to an animation graph curve. Numeric values are interpolated; text and boolean values use discrete step keys. If value is omitted, the current property value is keyed.

- `id` (string) **required**
- `sub` (string)
- `path` (string) **required**
- `frame` (number)
- `value` (any)
- `interpolation` (string) · choices: smooth, linear, step, bounce, elastic, custom

### `graph.update_keyframe`
Edit an existing graph keyframe value, frame position and/or interpolation. Identifies the key by owner, sub-property, path and its current frame.

- `id` (string) **required**
- `sub` (string)
- `path` (string) **required**
- `frame` (number)
- `newFrame` (number)
- `value` (any)
- `interpolation` (string) · choices: smooth, linear, step, bounce, elastic, custom

### `graph.set_interpolation`
Set interpolation for one keyframe or every keyframe on a graph curve.

- `id` (string) **required**
- `sub` (string)
- `path` (string) **required**
- `frame` (number)
- `interpolation` (string) · choices: smooth, linear, step, bounce, elastic, custom

### `graph.delete_keyframe`
Delete one keyframe from a graph curve at the specified frame.

- `id` (string) **required**
- `sub` (string)
- `path` (string) **required**
- `frame` (number)

### `graph.delete_curve`
Delete an entire animation graph curve and all of its keyframes.

- `id` (string) **required**
- `sub` (string)
- `path` (string) **required**

### `timeline.set_loop`
Enable or disable timeline playback looping.

- `enabled` (boolean) **required**

## Avatar faces (2D painted face on the head)

A face is a 2D picture parented to the head. Numeric controls are timeline-keyable; face / part style / colour are step keys.

### `face.list_presets`
List the 57 built-in (plus saved) painted avatar faces: id, name, category, eye/brow/mouth styles and effects.

- `category` (string) — Happy, Cute, Sad, Angry, Shock, Cool, Silly, Spooky, Tech or Custom.
- `query` (string) — 

### `face.list_options`
List every face control: eye/brow/mouth styles, effects, pose adjustments with ranges, strength sliders, colours and key groups.

- No arguments.

### `face.get`
Return the face state on a character: preset, resolved eye/brow/mouth, active effects and every keyframe track.

- `id` (string) — Character / head / face id or name; defaults to the selection.

### `face.apply`
Put a preset face on a character's head (creates the 2D face plane as a child of the head if missing). With frame, also keys the switch at that frame so the face changes there on the timeline.

- `id` (string) — Character / head / face id or name; defaults to the selection.
- `preset` (string) **required** — Preset id from face.list_presets.
- `keepAdjustments` (boolean) — Keep current sliders/overrides instead of resetting them.
- `strength` (number) — Overall intensity 0–2 (1 = as designed).
- `frame` (integer) — Timeline frame; omit to use the playhead (or, for set/apply, to not key).
- `interp` (string) — Interpolation for numeric keys.

### `face.set`
Set face controls now and optionally key them. params holds pose adjustments and strengths (eyeOpen, browTilt, mouthCurve, strength, eyeStrength, browStrength, mouthStrength, fxStrength, blink, scale, glow…); effects holds extras 0–1.5 (blush, tears, hearts…). Style overrides and colours are step keys.

- `id` (string) — Character / head / face id or name; defaults to the selection.
- `params` (object) — Numeric controls by name; see face.list_options.
- `effects` (object) — Effect amounts by name, e.g. {"blush":1,"tears":0.5}.
- `eyeStyle` (string) — Eye style override, empty string = from preset.
- `browStyle` (string) — 
- `mouthStyle` (string) — 
- `ink` (string) — Line colour hex or empty.
- `iris` (string) — Eye colour hex or empty.
- `accent` (string) — Accent/glow colour hex or empty.
- `key` (boolean) — Key the values at the playhead.
- `frame` (integer) — Timeline frame; omit to use the playhead (or, for set/apply, to not key).
- `interp` (string) — Interpolation for numeric keys.

### `face.key`
Key existing face values at a frame. Choose a group (style, strength, eyes, brows, mouth, effects, transform, colors, all) or list exact controls.

- `id` (string) — Character / head / face id or name; defaults to the selection.
- `group` (string) — 
- `controls` (array) — Exact controls, e.g. ["eyeOpen","fx.blush"].
- `frame` (integer) — Timeline frame; omit to use the playhead (or, for set/apply, to not key).
- `interp` (string) — Interpolation for numeric keys.

### `face.animate`
Author face acting in one call: a list of keys {frame, style?, params?, effects?, eyeStyle?, browStyle?, mouthStyle?, ink?, iris?, accent?, interp?}. Style/colour entries switch the face at that frame; numeric entries blend between keys. Untouched controls start from their defaults at the range start.

- `id` (string) — Character / head / face id or name; defaults to the selection.
- `keys` (array) **required** — 

### `face.preview`
Return an image of a face (or a contact sheet of several presets) so you can see it before applying.

- `id` (string) — Character / head / face id or name; defaults to the selection.
- `presets` (array) — Preset ids to show as a sheet; omit to preview the current face.
- `size` (integer) — 
- `columns` (integer) — 

### `face.randomize`
Give a character a random stylish face combination.

- `id` (string) — Character / head / face id or name; defaults to the selection.
- `seed` (number) — 

### `face.save_preset`
Save the character's current face (styles, strengths, colours, effects) as a reusable custom preset.

- `id` (string) — Character / head / face id or name; defaults to the selection.
- `name` (string) **required** — 

### `face.delete_preset`
Delete a saved custom face preset.

- `id` (string) **required** — Custom preset id, e.g. custom-my-face.

### `face.refit`
Re-fit the face plane to the head's front (after changing the head or posing).

- `id` (string) — Character / head / face id or name; defaults to the selection.

### `face.remove`
Remove the face from a character.

- `id` (string) — Character / head / face id or name; defaults to the selection.


## Wardrobe (avatar clothing)
Dress the default character: separate **upper**, **outer** (jackets), **lower**, **socks**, **shoes**, plus **hair**, **hat**, **headphones**, **hairacc**, **face** (glasses/mask), **neck**, **back** (bags/wings/cape/tail) and **waist** (belts). 87 items, male/female/unisex, every item has 1–3 recolourable colours.
`wardrobe.list_items`, `list_outfits`, `list_skins`, `get`, `equip`, `unequip`, `set_color`, `set_skin`, `apply_outfit`, `animate`, `clear`, `refit`, `preview`.
Pass `frame` to any change (or use `wardrobe.animate`) to key it — outfit fields are step keys on the character row, so costume changes happen exactly at the frame.
Scripting: `Blendr.wardrobe.equip('Character','upper','hoodie',['#8a8d96'])`, `Blendr.wardrobe.outfit('Character','coquette_pink')`.

## Added: instructions, captions, fit and quality

`docs.read` must be called first; an earlier call to another tool does not run and returns the documents instead.

- `docs.read` — CALL THIS FIRST. Returns every instruction document for making videos here. Read all of it before using any other tool.
- `caption.add` — Add a caption clip on the timeline. Give text (words are timed automatically) or words[] with exact frames. Drawn over the picture in preview and every render.
- `caption.list` — List caption clips with every word timing and style, plus available presets and animations.
- `caption.update` — Change a caption clip: text, clip range (words scale with it), preset or any style value. applyToAll copies the style to every caption.
- `caption.set_word` — Set one word of a caption: its text, start/end frame, colour ("" resets) and size multiplier.
- `caption.remove` — Delete a caption clip.
- `title.layout` — Resize and move a title card to any shape. x,y = centre and width,height = size, all in % of the frame. fit: shrink (never overflows), fill (grow text to the box), none.
- `fx.set_appearance` — Set the colour and alpha of a particle effect (on fire this tints the smoke). color "" restores natural colours. Key it over time by keying opt.tint.r/g/b and opt.alpha.
- `wardrobe.set_offset` — Adjust how a worn item sits (hair, cape, clothing...). Pass frame to animate it.
- `performance.set_quality_profile` — draft: very low editor quality for fast building and animating. final: full meshes, shadows, global illumination, god rays, ambient occlusion and editor VFX, for the last VFX pass before export.
