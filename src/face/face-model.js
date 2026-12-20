// Face data model: presets, parameters, strengths and the resolver that turns a face state into drawable values. Pure data, no Babylon.
import { EYES, BROWS, MOUTHS, EFFECTS, EFFECT_ORDER, clamp } from './face-draw.js';

export const DEFAULT_INK = '#16141d', DEFAULT_IRIS = '#4f8bff', DEFAULT_ACCENT = '#ff6fa5', DEFAULT_SCLERA = '#ffffff', DEFAULT_BLUSH = '#ff6b8a';

/** The relaxed face every preset blends away from. A preset stores absolute pose values; strength blends NEUTRAL -> preset. */
export const NEUTRAL = {
  eyeOpen: 1, pupil: 1, lookX: 0, lookY: 0, lidTop: 0, lidAngle: 0, eyeSize: 1, eyeSpacing: 1, eyeY: 0, cross: 0, winkL: 0, winkR: 0,
  browRaise: 0, browTilt: 0, browAsym: 0,
  mouthCurve: 0.15, mouthOpen: 0, mouthWidth: 1, mouthShift: 0, mouthY: 0,
};

/** Every keyable pose control. `part` decides which strength slider scales it. min/max are the slider range of the *adjustment*, lo/hi clamp the final value. */
export const PARAMS = [
  { key: 'eyeOpen', part: 'eye', group: 'Eyes', label: 'Eye open', min: -1, max: 1, lo: 0, hi: 1.4, desc: 'Opens (+) or closes (-) both eyes.' },
  { key: 'pupil', part: 'eye', group: 'Eyes', label: 'Pupil size', min: -0.8, max: 0.8, lo: 0.15, hi: 1.6, desc: 'Pupil / iris detail size.' },
  { key: 'lookX', part: 'eye', group: 'Eyes', label: 'Look left / right', min: -1, max: 1, lo: -1, hi: 1, desc: 'Gaze direction, + = toward the character\'s left as seen on screen right.' },
  { key: 'lookY', part: 'eye', group: 'Eyes', label: 'Look up / down', min: -1, max: 1, lo: -1, hi: 1, desc: 'Gaze direction, + = down.' },
  { key: 'cross', part: 'eye', group: 'Eyes', label: 'Cross eyes', min: -1, max: 1, lo: -1, hi: 1, desc: '+ = eyes turn toward the nose, - = wall-eyed.' },
  { key: 'lidTop', part: 'eye', group: 'Eyes', label: 'Upper lid drop', min: -1, max: 1, lo: 0, hi: 1, desc: 'How far the upper lid covers the eye (sleepy / smug).' },
  { key: 'lidAngle', part: 'eye', group: 'Eyes', label: 'Lid slant', min: -1, max: 1, lo: -1, hi: 1, desc: '+ = angry slant, - = sad slant.' },
  { key: 'eyeSize', part: 'eye', group: 'Eyes', label: 'Eye size', min: -0.6, max: 0.8, lo: 0.4, hi: 1.8, desc: 'Scales both eyes.' },
  { key: 'eyeSpacing', part: 'eye', group: 'Eyes', label: 'Eye spacing', min: -0.4, max: 0.5, lo: 0.5, hi: 1.5, desc: 'Distance between the eyes.' },
  { key: 'eyeY', part: 'eye', group: 'Eyes', label: 'Eye height', min: -1, max: 1, lo: -1, hi: 1, desc: 'Moves the eyes up (-) or down (+).' },
  { key: 'winkL', part: 'eye', group: 'Eyes', label: 'Wink (character left)', min: 0, max: 1, lo: 0, hi: 1, desc: 'Closes the character\'s left eye (screen right).' },
  { key: 'winkR', part: 'eye', group: 'Eyes', label: 'Wink (character right)', min: 0, max: 1, lo: 0, hi: 1, desc: 'Closes the character\'s right eye (screen left).' },
  { key: 'browRaise', part: 'brow', group: 'Brows', label: 'Brow raise', min: -1, max: 1, lo: -1, hi: 1.2, desc: 'Lifts (+) or lowers (-) both brows.' },
  { key: 'browTilt', part: 'brow', group: 'Brows', label: 'Brow tilt', min: -1, max: 1, lo: -1, hi: 1, desc: '+ = sad (inner ends up), - = angry (inner ends down).' },
  { key: 'browAsym', part: 'brow', group: 'Brows', label: 'Brow asymmetry', min: -1, max: 1, lo: -1, hi: 1, desc: 'Raises one brow and lowers the other (skeptical).' },
  { key: 'mouthCurve', part: 'mouth', group: 'Mouth', label: 'Smile / frown', min: -1, max: 1, lo: -1, hi: 1, desc: '+ = smile, - = frown.' },
  { key: 'mouthOpen', part: 'mouth', group: 'Mouth', label: 'Mouth open', min: -1, max: 1, lo: 0, hi: 1, desc: 'Opens the mouth / tongue / teeth gap.' },
  { key: 'mouthWidth', part: 'mouth', group: 'Mouth', label: 'Mouth width', min: -0.6, max: 0.8, lo: 0.3, hi: 1.7, desc: 'Narrow to wide.' },
  { key: 'mouthShift', part: 'mouth', group: 'Mouth', label: 'Mouth shift / smirk side', min: -1, max: 1, lo: -1, hi: 1, desc: 'Slides the mouth sideways and picks the smirk side.' },
  { key: 'mouthY', part: 'mouth', group: 'Mouth', label: 'Mouth height', min: -1, max: 1, lo: -1, hi: 1, desc: 'Moves the mouth up (-) or down (+).' },
];
export const PARAM_BY_KEY = Object.fromEntries(PARAMS.map(p => [p.key, p]));

/** Default face state. Pose keys are ADJUSTMENTS (0 = leave the preset as designed). */
export function defaultState(style = 'smile') {
  return {
    style,
    eyeStyle: '', browStyle: '', mouthStyle: '',
    strength: 1, eyeStrength: 1, browStrength: 1, mouthStrength: 1, fxStrength: 1,
    ...Object.fromEntries(PARAMS.map(p => [p.key, 0])),
    blink: 0,
    scale: 1, x: 0, y: 0, rot: 0, opacity: 1, lineWidth: 1, glow: 0,
    ink: '', iris: '', accent: '',
    fx: Object.fromEntries(EFFECT_ORDER.map(k => [k, 0])),
  };
}
export const STRENGTH_PARAMS = [
  { key: 'strength', label: 'Overall intensity', desc: '0 = relaxed neutral face, 1 = the preset as designed, >1 exaggerated.' },
  { key: 'eyeStrength', label: 'Eyes strength', desc: 'How strongly the eyes act out the preset.' },
  { key: 'browStrength', label: 'Brows strength', desc: 'How strongly the brows act out the preset.' },
  { key: 'mouthStrength', label: 'Mouth strength', desc: 'How strongly the mouth acts out the preset.' },
  { key: 'fxStrength', label: 'Effects strength', desc: 'Strength of blush, tears, sweat, hearts and other extras.' },
];
export const EXTRA_PARAMS = [
  { key: 'blink', label: 'Blink', min: 0, max: 1, step: 0.01, desc: 'Closes both eyes (key 0 -> 1 -> 0 for a blink).' },
  { key: 'scale', label: 'Face scale', min: 0.5, max: 1.5, step: 0.01, desc: 'Scales the whole face on the head.' },
  { key: 'x', label: 'Face offset X', min: -0.5, max: 0.5, step: 0.01, desc: 'Slides the face left/right on the head.' },
  { key: 'y', label: 'Face offset Y', min: -0.5, max: 0.5, step: 0.01, desc: 'Slides the face up/down (negative = up).' },
  { key: 'rot', label: 'Face tilt °', min: -45, max: 45, step: 0.5, desc: 'Rotates the face on the head, degrees.' },
  { key: 'opacity', label: 'Opacity', min: 0, max: 1, step: 0.01, desc: 'Fades the whole face.' },
  { key: 'lineWidth', label: 'Line weight', min: 0.4, max: 2.2, step: 0.01, desc: 'Thickness of outlines and strokes.' },
  { key: 'glow', label: 'Neon glow', min: 0, max: 1.5, step: 0.01, desc: 'Adds a soft glow around the whole face.' },
];

/* ------------------------------------------------------------------ presets */
const P = (id, name, cat, eye, brow, mouth, pose = {}, fx = {}, o = {}) => ({ id, name, cat, eye, brow, mouth, pose, fx, ...o });
const TECH_BG = '#232a36', SPOOK_BG = '#2c2735';

export const BUILTIN_PRESETS = [
  // ---- Happy & cute
  P('smile', 'Classic Smile', 'Happy', 'dot', 'none', 'smile', { mouthCurve: 0.85, mouthWidth: 1.05 }),
  P('joy', 'Pure Joy', 'Happy', 'happy', 'arc', 'open', { mouthCurve: 0.95, mouthOpen: 0.62, mouthWidth: 1.12, browRaise: 0.45, eyeOpen: 1.1 }, { blush: 0.6 }),
  P('giggle', 'Giggle', 'Happy', 'happy', 'thin', 'grin', { mouthCurve: 0.85, mouthOpen: 0.35, mouthWidth: 1.05, browRaise: 0.35 }, { hatch: 0.9, sparkles: 0.5 }),
  P('proud', 'Proud', 'Happy', 'happy', 'arc', 'grin', { mouthCurve: 0.9, mouthOpen: 0, browRaise: 0.7, eyeOpen: 0.8 }, { shine: 0.8, sparkles: 0.4 }),
  P('uwu', 'UwU', 'Cute', 'sleepy', 'dot', 'cat', { mouthCurve: 0.9, mouthOpen: 0.15, eyeSize: 1.1, eyeY: 0.1 }, { blush: 1 }),
  P('kawaii', 'Kawaii', 'Cute', 'bead', 'dot', 'tiny', { mouthCurve: 0.9, eyeSize: 1.18, eyeY: 0.18, eyeSpacing: 1.04, lookY: 0.2 }, { blush: 0.8 }),
  P('starry', 'Starry Eyes', 'Cute', 'sparkle', 'arc', 'open', { mouthCurve: 0.9, mouthOpen: 0.42, browRaise: 0.5, eyeSize: 1.1 }, { sparkles: 1 }, { iris: '#7a5cff' }),
  P('love', 'In Love', 'Cute', 'heart', 'arc', 'open', { mouthCurve: 0.85, mouthOpen: 0.32, browRaise: 0.3 }, { hearts: 1, blush: 0.9 }, { accent: '#ff4d7e' }),
  P('puppy', 'Puppy Eyes', 'Cute', 'puppy', 'thin', 'tiny', { mouthCurve: -0.25, browTilt: 0.85, browRaise: 0.35, eyeSize: 1.22, lookY: 0.15 }, { blush: 0.4 }, { iris: '#7a5230' }),
  P('sweet', 'Anime Sweet', 'Cute', 'anime', 'arc', 'open', { mouthCurve: 0.8, mouthOpen: 0.28, mouthWidth: 0.8, browRaise: 0.3, eyeSize: 1.1 }, { blush: 0.7, sparkles: 0.4 }, { iris: '#c05cff' }),
  P('shy', 'Shy', 'Cute', 'dot', 'thin', 'wavy', { lookX: -0.7, lookY: 0.7, eyeSize: 1.1, browTilt: 0.6, browRaise: 0.25, mouthCurve: 0.25, mouthWidth: 0.5 }, { blush: 1.2, sweat: 0.5 }),
  P('hero', 'Anime Hero', 'Cool', 'anime', 'sharp', 'smirk', { browTilt: -0.35, mouthCurve: 0.7, lidTop: 0.08, eyeSize: 1.05 }, { sparkles: 0.15 }, { iris: '#2f7bff' }),
  // ---- Sad
  P('sad', 'Sad', 'Sad', 'bead', 'arc', 'line', { lookY: 0.7, lidTop: 0.15, lidAngle: -0.55, browTilt: 0.9, browRaise: 0.2, mouthCurve: -0.75, mouthWidth: 0.8, mouthY: 0.05 }),
  P('cry', 'Crying', 'Sad', 'puppy', 'thin', 'open', { lidAngle: -0.3, browTilt: 1, browRaise: 0.2, mouthCurve: -0.95, mouthOpen: 0.5, mouthWidth: 0.9 }, { tears: 1, blush: 0.3 }, { iris: '#6a7fb0' }),
  P('sob', 'Ugly Sob', 'Sad', 'squint', 'thin', 'open', { browTilt: 1, mouthCurve: -1, mouthOpen: 1, mouthWidth: 1.1 }, { tears: 1.4, blush: 0.4 }),
  P('gloomy', 'Gloomy', 'Sad', 'dot', 'thin', 'wavy', { lidTop: 0.45, browTilt: 0.7, browRaise: -0.2, mouthCurve: -0.35, mouthWidth: 0.6 }, { gloom: 1, bags: 0.6 }),
  P('tired', 'Exhausted', 'Sad', 'dot', 'thin', 'tiny', { lidTop: 0.58, browTilt: 0.3, browRaise: -0.2, mouthCurve: -0.15 }, { bags: 1 }),
  P('sleep', 'Sleeping', 'Sad', 'sleepy', 'none', 'o', { mouthOpen: 0.2, mouthCurve: 0 }, { zzz: 1, drool: 0.6 }),
  // ---- Angry
  P('angry', 'Angry', 'Angry', 'round', 'bar', 'teeth', { pupil: 0.55, lidAngle: 0.7, lidTop: 0.22, browTilt: -1, browRaise: -0.45, mouthCurve: -0.5, mouthOpen: 0.3 }, { vein: 1 }),
  P('furious', 'Furious', 'Angry', 'fierce', 'bushy', 'shark', { browTilt: -1, browRaise: -0.5, mouthCurve: -0.25, mouthOpen: 0.8 }, { vein: 1.2 }, { iris: '#ff2b2b', glow: 0.5, glowColor: '#ff3030' }),
  P('grumpy', 'Grumpy', 'Angry', 'dot', 'bar', 'line', { lidTop: 0.4, lidAngle: 0.4, browTilt: -0.6, browRaise: -0.3, mouthCurve: -0.8, mouthWidth: 0.7 }),
  P('evil', 'Evil Grin', 'Angry', 'fierce', 'sharp', 'shark', { browTilt: -0.8, mouthCurve: 0.9, mouthOpen: 0.28, mouthWidth: 1.25 }, { shine: 0.25 }, { iris: '#b04bff', glow: 0.3, glowColor: '#9a3cff' }),
  P('smug', 'Smug', 'Angry', 'dot', 'arc', 'smirk', { lidTop: 0.5, lidAngle: -0.1, browAsym: 0.8, browRaise: 0.3, mouthCurve: 0.8, mouthShift: 1 }, { shine: 0.5 }),
  P('cold', 'Cold Stare', 'Angry', 'anime', 'thin', 'line', { lidTop: 0.4, pupil: 0.75, browTilt: -0.4, browRaise: 0.1, mouthCurve: 0, mouthWidth: 0.6 }, {}, { iris: '#7aa7c7' }),
  P('unamused', 'Unamused', 'Angry', 'dot', 'arc', 'line', { lidTop: 0.6, browTilt: -0.15, browRaise: -0.1, mouthCurve: -0.15, mouthWidth: 0.6, lookX: 0.5 }),
  P('ugh', 'Ugh!', 'Angry', 'squint', 'bar', 'teeth', { browTilt: -0.6, browRaise: -0.3, mouthCurve: -0.8, mouthOpen: 0.3 }, { vein: 0.5 }),
  // ---- Shock & fear
  P('surprised', 'Surprised', 'Shock', 'round', 'arc', 'o', { pupil: 0.5, eyeOpen: 1.25, browRaise: 1, mouthOpen: 0.7, mouthCurve: 0 }),
  P('shocked', 'Shocked', 'Shock', 'round', 'bar', 'open', { pupil: 0.3, eyeOpen: 1.35, eyeSize: 1.2, browRaise: 1, mouthOpen: 1, mouthCurve: -0.15, mouthWidth: 0.9 }, { sweat: 1, exclaim: 1 }),
  P('scared', 'Terrified', 'Shock', 'round', 'arc', 'teeth', { pupil: 0.35, eyeOpen: 1.3, browTilt: 1, browRaise: 0.8, mouthCurve: -0.6, mouthOpen: 0.6 }, { sweat: 1, gloom: 0.7 }),
  P('nervous', 'Nervous', 'Shock', 'round', 'thin', 'wavy', { lookX: 0.8, pupil: 0.7, browTilt: 0.8, browRaise: 0.4, mouthCurve: 0, mouthWidth: 0.8 }, { sweat: 1 }),
  P('confused', 'Confused', 'Shock', 'round', 'arc', 'wavy', { lookX: 0.3, lookY: -0.4, pupil: 0.8, browAsym: 1, browRaise: 0.4, browTilt: 0.3, mouthCurve: -0.1, mouthWidth: 0.5, mouthShift: 0.5 }, { question: 1 }),
  P('dizzy', 'Dizzy', 'Shock', 'spiral', 'none', 'wavy', { mouthCurve: -0.2, mouthWidth: 0.9 }, { dizzy: 1 }),
  P('ko', 'Knocked Out', 'Shock', 'xx', 'none', 'tongue', { mouthCurve: -0.6, mouthOpen: 1, mouthShift: 0.8 }, { dizzy: 0.8 }),
  // ---- Cool
  P('cool', 'Cool Shades', 'Cool', 'shades', 'none', 'smirk', { mouthCurve: 0.7, mouthShift: 1 }),
  P('dwi', 'Deal With It', 'Cool', 'shades', 'none', 'grin', { mouthCurve: 0.9, mouthOpen: 0 }, { sparkles: 0.8, shine: 0.4 }),
  P('wink', 'Smooth Wink', 'Cool', 'bead', 'arc', 'smirk', { winkL: 1, browAsym: 0.6, browRaise: 0.3, mouthCurve: 0.9, mouthShift: -1 }, { sparkles: 0.7 }),
  P('money', 'Money Eyes', 'Cool', 'dollar', 'arc', 'grin', { browRaise: 0.6, mouthCurve: 1, mouthOpen: 0.3, mouthWidth: 1.15 }, { sparkles: 1 }),
  P('boss', 'Boss', 'Cool', 'cat', 'thin', 'smirk', { lidTop: 0.2, browTilt: -0.5, browRaise: -0.1, mouthCurve: 0.6 }, { scar: 0.8 }, { iris: '#ffcf3a' }),
  P('veteran', 'Veteran', 'Cool', 'round', 'bushy', 'line', { pupil: 0.6, lidTop: 0.15, browTilt: -0.2, mouthCurve: -0.1, mouthWidth: 0.8 }, { scar: 1, bandaid: 1, freckles: 0.0 }),
  // ---- Silly
  P('tongue', 'Tongue Out', 'Silly', 'dot', 'arc', 'tongue', { winkL: 1, browRaise: 0.5, browAsym: -0.5, mouthCurve: 0.85, mouthOpen: 0.9 }),
  P('goofy', 'Goofy', 'Silly', 'round', 'arc', 'buck', { cross: 0.8, eyeSize: 1.1, browAsym: 0.8, browRaise: 0.4, mouthCurve: 0.7, mouthOpen: 0.3 }),
  P('derp', 'Derp', 'Silly', 'round', 'thin', 'tongue', { lookX: 0.3, lookY: -0.8, cross: -0.6, pupil: 0.6, eyeOpen: 0.9, lidTop: 0.2, browRaise: 0.2, browTilt: 0.3, mouthCurve: 0.3, mouthOpen: 0.4, mouthShift: 0.6 }, { drool: 1 }),
  P('lol', 'LOL', 'Silly', 'squint', 'arc', 'open', { browRaise: 0.5, mouthCurve: 1, mouthOpen: 1, mouthWidth: 1.2 }, { tears: 0.8 }),
  P('mischief', 'Mischievous', 'Silly', 'cat', 'sharp', 'fang', { browAsym: 0.8, browTilt: -0.4, mouthCurve: 1, mouthWidth: 1.1 }, { sparkles: 0.3 }, { iris: '#4fd36a' }),
  P('blank', 'Blank', 'Silly', 'dot', 'none', 'line', { mouthCurve: 0, mouthWidth: 0.7 }),
  // ---- Spooky
  P('vampire', 'Vampire', 'Spooky', 'fierce', 'thin', 'fang', { browTilt: -0.6, browRaise: 0.1, mouthCurve: 0.6 }, { gloom: 0.5, bags: 0.4 }, { iris: '#e0112b', ink: '#12080c' }),
  P('ghost', 'Ghost', 'Spooky', 'hollow', 'none', 'o', { mouthOpen: 0.8, mouthCurve: -0.1 }, {}, { glow: 0.35, glowColor: '#bfe7ff', bg: SPOOK_BG, ink: '#0d0b18' }),
  P('pumpkin', 'Pumpkin', 'Spooky', 'jack', 'none', 'shark', { mouthCurve: 0.9, mouthOpen: 0.9, mouthWidth: 1.3 }, {}, { iris: '#ffb21a', glow: 0.8, glowColor: '#ff8a1a', bg: '#20180f', ink: '#ffb21a' }),
  P('zombie', 'Zombie', 'Spooky', 'round', 'cut', 'stitch', { pupil: 0.35, lidTop: 0.3, browTilt: 0.2, browRaise: -0.2, mouthCurve: -0.1 }, { bags: 1, scar: 0.9 }, { sclera: '#d6e1b4', ink: '#1c2410' }),
  P('demon', 'Demon', 'Spooky', 'fierce', 'sharp', 'shark', { browTilt: -1, browRaise: -0.3, mouthCurve: 0.8, mouthOpen: 0.6, mouthWidth: 1.3 }, { vein: 0.7, gloom: 0.3 }, { iris: '#ff4a00', glow: 0.6, glowColor: '#ff3000', bg: SPOOK_BG }),
  P('cat', 'Cat', 'Spooky', 'cat', 'none', 'cat', { mouthCurve: 0.5, mouthOpen: 0.2 }, { whiskers: 1, blush: 0.3 }, { iris: '#8be04e' }),
  // ---- Tech
  P('robot', 'Robot', 'Tech', 'led', 'none', 'robot', { mouthCurve: 0.2 }, {}, { accent: '#31e6ff', glow: 0.5, glowColor: '#31e6ff', bg: TECH_BG, ink: '#9fb4c8' }),
  P('robohappy', 'Robo Happy', 'Tech', 'led', 'none', 'pixel', { eyeOpen: 0.6, mouthCurve: 1, mouthOpen: 0.4, mouthWidth: 1.1 }, {}, { accent: '#7dff6a', glow: 0.5, glowColor: '#7dff6a', bg: TECH_BG, ink: '#7dff6a' }),
  P('pixel', '8-Bit', 'Tech', 'pixel', 'none', 'pixel', { mouthCurve: 0.8, mouthWidth: 1.1 }, {}, { ink: '#14141c' }),
  P('glitch', 'Glitch', 'Tech', 'glitch', 'thin', 'wavy', { mouthCurve: 0, browRaise: 0.1 }, {}, { accent: '#ff2bd6', bg: TECH_BG, ink: '#e8e8f4' }),
  P('neon', 'Neon', 'Tech', 'led', 'neon', 'line', { browTilt: -0.2, browRaise: 0.1, mouthCurve: 0.6, eyeOpen: 0.85 }, {}, { accent: '#3cf7ff', ink: '#ff3cf0', glow: 1, glowColor: '#ff3cf0', bg: '#17102b' }),
  P('hypno', 'Hypnotized', 'Tech', 'ring', 'none', 'tiny', { mouthCurve: 0.05 }, { sparkles: 0.0 }, { accent: '#ff3b6b' }),
];
export const PRESET_CATEGORIES = [...new Set(BUILTIN_PRESETS.map(p => p.cat))];

let userPresets = {}; // id -> preset (saved from the editor, stored in the project)
export const getUserPresets = () => userPresets;
export const setUserPresets = v => { userPresets = v || {}; };
export const allPresets = () => [...BUILTIN_PRESETS, ...Object.values(userPresets)];
export const getPreset = id => BUILTIN_PRESETS.find(p => p.id === id) || userPresets[id] || null;
export const presetSummary = p => ({ id: p.id, name: p.name, category: p.cat, eyes: p.eye, brows: p.brow, mouth: p.mouth, effects: Object.keys(p.fx || {}).filter(k => p.fx[k] > 0), custom: !!userPresets[p.id] });

export const STYLE_LISTS = () => ({
  eyes: Object.entries(EYES).map(([id, d]) => ({ id, label: d.label })),
  brows: Object.entries(BROWS).map(([id, d]) => ({ id, label: d.label })),
  mouths: Object.entries(MOUTHS).map(([id, d]) => ({ id, label: d.label })),
  effects: EFFECT_ORDER.map(id => ({ id, label: EFFECTS[id].label })),
});

/* ------------------------------------------------------------------ resolve */
/** Preset + strengths + adjustments -> everything the painter needs. */
export function resolveFace(state, presetOverride) {
  const pre = presetOverride || getPreset(state.style) || BUILTIN_PRESETS[0];
  const g = state.strength ?? 1;
  const part = { eye: g * (state.eyeStrength ?? 1), brow: g * (state.browStrength ?? 1), mouth: g * (state.mouthStrength ?? 1) };
  const p = {};
  for (const d of PARAMS) {
    const base = NEUTRAL[d.key], target = pre.pose?.[d.key] ?? base;
    p[d.key] = clamp(base + (target - base) * part[d.part] + (Number(state[d.key]) || 0), d.lo, d.hi);
  }
  const fxK = g * (state.fxStrength ?? 1), fx = {};
  for (const k of EFFECT_ORDER) fx[k] = clamp((pre.fx?.[k] || 0) * fxK + (state.fx?.[k] || 0), 0, 1.6);
  const ink = state.ink || pre.ink || DEFAULT_INK;
  const accent = state.accent || pre.accent || DEFAULT_ACCENT;
  return {
    eye: state.eyeStyle || pre.eye, brow: state.browStyle || pre.brow, mouth: state.mouthStyle || pre.mouth,
    p, fx, blink: clamp(state.blink || 0, 0, 1),
    ink, iris: state.iris || pre.iris || DEFAULT_IRIS, accent, sclera: pre.sclera || DEFAULT_SCLERA, blush: pre.blush || DEFAULT_BLUSH,
    glow: clamp((pre.glow || 0) + (state.glow || 0), 0, 2), glowColor: pre.glowColor || accent,
    lineWidth: clamp(state.lineWidth ?? 1, 0.3, 3), scale: clamp(state.scale ?? 1, 0.2, 3), x: state.x || 0, y: state.y || 0, rot: state.rot || 0, opacity: state.opacity ?? 1,
  };
}

/** The values a preset resolves to (absolute), useful for "save current as preset". */
export function bakePreset(state, id, name) {
  const r = resolveFace({ ...state, scale: 1, x: 0, y: 0, rot: 0, opacity: 1, blink: 0, glow: 0 });
  const pose = {}; for (const d of PARAMS) if (Math.abs(r.p[d.key] - NEUTRAL[d.key]) > 1e-3) pose[d.key] = +r.p[d.key].toFixed(3);
  const fx = {}; for (const k of EFFECT_ORDER) if (r.fx[k] > 0.01) fx[k] = +r.fx[k].toFixed(3);
  const base = getPreset(state.style);
  return { id, name, cat: 'Custom', eye: r.eye, brow: r.brow, mouth: r.mouth, pose, fx, ink: r.ink, iris: r.iris, accent: r.accent, glow: base?.glow || 0, glowColor: base?.glowColor, sclera: base?.sclera, blush: base?.blush, bg: base?.bg };
}

/** Which keyable numeric/string paths exist, grouped for the "key group" tools. */
export const KEY_GROUPS = {
  style: ['style', 'eyeStyle', 'browStyle', 'mouthStyle'],
  strength: STRENGTH_PARAMS.map(s => s.key),
  eyes: PARAMS.filter(p => p.group === 'Eyes').map(p => p.key).concat(['blink']),
  brows: PARAMS.filter(p => p.group === 'Brows').map(p => p.key),
  mouth: PARAMS.filter(p => p.group === 'Mouth').map(p => p.key),
  effects: EFFECT_ORDER.map(k => 'fx.' + k),
  transform: ['scale', 'x', 'y', 'rot', 'opacity'],
  colors: ['ink', 'iris', 'accent'],
};
export const STRING_KEYS = new Set(['style', 'eyeStyle', 'browStyle', 'mouthStyle', 'ink', 'iris', 'accent']);
export const isStringKey = path => STRING_KEYS.has(path);
export const isValidPath = path => path.startsWith('fx.') ? EFFECT_ORDER.includes(path.slice(3)) : (path in defaultState());
export const defaultValueOf = path => { const d = defaultState(); return path.startsWith('fx.') ? d.fx[path.slice(3)] : d[path]; };
