# Troubleshooting (look here when a sheet or render looks wrong)

| You see | Why | Fix |
|---|---|---|
| Camera inside a wall, prop or person; shoulder fills frame | station too close or wrong side | raise `dist`, change `yaw`, check `town_contact_sheet` at every waypoint; keep 12+ studs for full shots |
| View swings to sky or floor in a turn | blended directions as vectors | change yaw/pitch in the waypoints, not big flips; or cut |
| Subject slides out of frame in a move | two very different angles on one subject | cut, or keep yaw close |
| Long drifts show empty street | slow pan between far-apart subjects | hold the old framing, then `sweep` quickly, or cut |
| Pans judder | mid-speed pure rotation, no motion blur | travel with the subject, or turn slowly/fast |
| Video feels lifeless and too close | eye-level long-lens, one person per shot | player camera, people in every place (CAMERA.md) |
| Two-shot shows empty floor or backs of heads | actors too far apart, or facing away | 2.5-3 studs apart, turned ~45 degrees to camera |
| Night take almost black, faces unreadable | grade too dark | raise `lift`/`gain` in `TIME.<mood>.g`, add warm practical lights; faces must read |
| Too harsh or blown out | strong dir light + high exposure | lower `expo`/`contrast`, use softer mood (`golden`, `overcast`); never crank intensities |
| Plain white boxes | no materials | `richMat`, trim, props, `enrichMaterials()` at the end of 90_render |
| Colours shrill | many competing hues | one colour world per place, saturation 0.45-0.75 |
| Hat/hair hides the eyes | accessory covers face | choose other hair/acc; check the cast sheet |
| Character looks faceless after turning | look target too far to the side | within ~35 degrees of body direction |
| Smiles while screaming | talking-mouth faces are friendly | one strong face for shouts |
| Pops from sitting to standing, prop vanishes | state change inside a shot | cut exactly on that moment (`snapKeysToCuts`) |
| Body jumps at end of a walk | turn began while walking | end walk before turn, change pose on a cut |
| Sinks into or floats over floor | placed by head or wrong ground | `at` y is ground (G = 0.3) |
| Text or prop shows far too early | `W('word')` matched an earlier occurrence | use a longer phrase or the occurrence index |
| Empty shelves, hidden contents | contents inside a solid box; stale matrices | hollow frames; update matrices before baking InstancedMesh |
| Error on load | name clash with engine global | prefix own names (`lb_`), read the `file:line` in the tool result |
| Render slow | many actors/lights | fewer shadow-casting lamps, hide unused actors with `visible:false` |
| Render fails: WebCodecs missing | not Chrome/Edge or not localhost | open the editor from http://localhost:8765 in Chrome/Edge |
| Voice and cuts drift | estimated word timings | `town_align_words` with the exact narration after the voice file exists |
| Voice flat or slow | digits or long pauses in script | numbers as words, regenerate; target 3.5-4.7 words/s |

Fix one thing at a time: measure, look, change one thing, show the same moment again, keep the old version (new slug or suffix) so the user can go back.
