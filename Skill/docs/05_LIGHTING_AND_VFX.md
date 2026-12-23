# Lighting and VFX

**Never leave the lighting flat.** The finished film must use global illumination (light bounce), shaped key, fill and rim light, shadows and the VFX that suit the story. **Turn VFX on as the last stage of the work**, so editing stays fast.

## Plan the light (during the build, cheap)
- Pick a mood per beat: `lighting.apply_preset` (day, golden_hour, sunset, dusk, night, overcast, foggy, noir, studio), then refine.
- Light in layers: a key with a clear direction, a soft fill, a rim to separate characters from the background, and practical lights (lamps, windows, signs) with warm and cool contrast. `lighting.create_three_point` is a good start for a hero shot.
- Set the sky, fog and ambient light: `world.set_sky`, `world.set_fog`, `world.set_ambient`.
- Dynamic lighting follows the story: warmer for hope, cooler and dimmer for loneliness, hard contrast for tension. Key light colour and intensity over time. It should be **noticeable but not obvious**.
- Keep detail in highlights and shadows: no blown-out white, no crushed black.

## VFX pass (last)
1. `performance.set_quality_profile {profile: "final"}` turns on shadows, post-processing, global illumination, god rays and ambient occlusion.
2. Tune the bounce light and rays: `film.set_vfx {gi: true, giAmount: 1.0, giRadius: 4, godrays: true, godrayStrength: 0.6}`. God rays need a sun or bright sky behind something that breaks up the light.
3. Grade: `film.apply_grade` or `film.set_properties`. Use depth of field (`film.set_dof`) to pull the eye to the subject.
4. Particles: `fx.create_effect` (rain, snow, fire, smoke, sparks, dust, mist). Colour and transparency with `fx.set_appearance {id, color, alpha}`; both can be keyed (`opt.tint.r`, `opt.tint.g`, `opt.tint.b`, `opt.alpha` with `sub: "opt"`).
5. Accents: `film.light_overlay` for leaks and flares, used rarely.
6. Capture frames from every shot. Strong effects that hide the subject must be turned down.
