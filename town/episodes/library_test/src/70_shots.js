// ---------- 70_shots.js: cast, staging, shot list (visual-only test, estimated word times) ----------
WORDS = WORDS_JSON;
const DURATION = Math.ceil((WORDS[WORDS.length - 1].t1 + 0.45) * 60) / 60;
const PI = Math.PI, SY = -PI / 2;
const tWhisper = W('Whisper'), tFive = W('Five'), tSneeze = W('Sneeze'), tTen = W('Ten'), tGrand = W('grandpa'), tLaugh = W('laughed'), tArrest = W('arrested');
const tBut = W('But'), tI = W('I'), tIm = W("I'm"), T_BUB = W('one');

// ---- cast ----
const mk = (spec, seed) => makeR6({ seed, face: 'neutre_ovales', ...spec });
const libn = mk({ h: 5.4, top: 'dress', topCol: '#7a4bd8', hair: 'bun', hairCol: '#BDBCC3', overlays: ['lunettes_rondes'], face: 'determine' }, 3);
key(libn, 0, { at: LA(0, -12.4, 0.25 + 0.0), ry: SY, pose: 'idle', face: 'determine' });
key(libn, tWhisper - 0.2, { pose: 'point', face: 'determine' }); key(libn, tWhisper + 0.7, { pose: 'idle' });
key(libn, tSneeze + 0.7, { pose: 'point', face: 'colere_dents' }); key(libn, tSneeze + 1.5, { pose: 'idle', face: 'determine' });
const kW = kid(5, { h: 4.6 });
key(kW, 0, { at: LA(-7.5, -5), ry: SY + 0.35, pose: 'idle', face: 'neutre_ovales' }); key(kW, tWhisper - 0.1, { pose: 'cover', face: 'worried' }); key(kW, tTen, { pose: 'idle' });
const kS = kid(8, { h: 4.6 });
key(kS, 0, { at: LA(7, -5), ry: SY - 0.35, pose: 'idle', face: 'neutre_ovales' }); key(kS, tSneeze - 0.25, { pose: 'sneezeIn', face: 'pain' }); key(kS, tSneeze + 0.3, { pose: 'sneezeOut', face: 'pain' }); key(kS, tSneeze + 1.0, { pose: 'cover', face: 'worried' });
const gp = mk({ h: 5.4, top: 'jacket', topCol: '#8a5a3c', top2: '#f1f3f5', pants: 'plain', pantsCol: '#3b4252', hair: 'bald', hairCol: '#BDBCC3', overlays: ['moustache_grise', 'lunettes_rondes'], face: 'neutre_ovales' }, 21);
key(gp, 0, { at: LA(-2.5, -4.5), ry: SY, pose: 'idle' }); key(gp, tLaugh, { pose: 'hands', face: 'rire_yeux_fermes' }); key(gp, tArrest - 0.1, { pose: 'fwd', face: 'choc' });
const cop = mk({ h: 5.4, top: 'uniform', topCol: '#2e3a6e', top2: '#f1f3f5', pants: 'plain', pantsCol: '#1f2740', shoes: 'black', hair: 'side', hairCol: '#2B2626', acc: ['police'], face: 'determine' }, 33);
key(cop, 0, { at: LA(-14, 4), ry: SY, pose: 'idle', visible: false });
key(cop, W('got') - 0.05, { visible: true, at: LA(-13, 2), pose: 'walk' });
key(cop, tArrest - 0.15, { at: LA(-5.2, -4.3), ry: SY + 0.5, ease: 'out' }); key(cop, tArrest + 0.05, { pose: 'point', face: 'determine' });
const hero = mk({ h: 4.6, top: 'hoodie', topCol: '#3d7be0', pants: 'jeans', hair: 'messy', hairCol: '#69423C', overlays: ['rousseur'], face: 'neutre_ovales' }, 1);
const HP = LA(10.5, -3.5); key(hero, 0, { at: HP, ry: SY, pose: 'idle', face: 'neutre_ovales' }); key(hero, tBut, { pose: 'shrug', face: 'triste_paupiere' }); key(hero, tI, { pose: 'idle', face: 'neutre_ovales' }); key(hero, tIm, { pose: 'holdUp', face: 'determine' });
const HERO_HEAD = [HP[0], HP[1] + 7.2, HP[2]];
[[-11, -14.4, 0.2, 40], [4.5, -14.8, -0.2, 41], [-13, -11.5, 0.9, 42]].forEach(([x, z, r, s]) => { const k = kid(s, { h: 4.8 }); key(k, 0, { at: LA(x, z), ry: SY + r, pose: 'idle', face: 'neutre_ovales' }); });
// money pills over the whisperer and the sneezer
const pillW = moneyPill('$5', { h: 1.5, t0: tFive }), pillS = moneyPill('$10', { h: 1.5, t0: tTen });
{ const a = LA(-7.5, -5, 6.6), b = LA(7, -5, 6.6); pillW.group.position.set(...a); pillS.group.position.set(...b); scene.add(pillW.group, pillS.group); PROPS.push(pillW, pillS); }

// ---- shots: 5 FLYING takes instead of 11 cuts (path = Catmull-Rom waypoints; mood per take via `time`) ----
const FY = -PI / 2;
const P_ = (u, at, dist, yaw, pitch, extra = {}) => ({ u, at, dist, yaw, pitch, ...extra });
const SHOTS = [
  // 1. crane down from the aerial over the street, glide onto the library and land on the price board
  { t0: 0, time: 'day', sway: 0.3, ease: 'inout', path: [
    P_(0, [-10, 12, 0], 190, -1.53, 0.30), P_(0.45, [96, 10, -2], 95, FY - 0.06, 0.2), P_(0.78, LA(0, -7, 7.5), 40, FY + 0.12, 0.12), P_(1, LA(0, -14, 8.2), 19, FY, 0.04)] },
  // 2. whisperer -> slide along the room -> sneezer, one move
  { t0: tWhisper, time: 'golden', sway: 0.6, path: [
    P_(0, LA(-7.5, -5, 4.2), 10, FY + 0.35, 0.06), P_(0.16, LA(-7.0, -5, 4.3), 8.6, FY + 0.28, 0.07), P_(0.34, LA(0, -5, 4.4), 21, FY, 0.1), P_(0.5, LA(6.6, -5, 4.2), 9.5, FY - 0.3, 0.06), P_(1, LA(7, -5, 4.2), 7.8, FY - 0.2, 0.05)] },
  // 3. grandpa laughs, the officer walks in: orbit round the pair while rising
  { t0: W('My'), time: 'golden', sway: 0.6, path: [
    P_(0, LA(-3, -4.5, 3.8), 17, FY + 0.25, 0.08), P_(0.25, LA(-2.5, -4.5, 4.4), 8, FY + 0.12, 0.04), P_(0.62, LA(-4, -4.4, 3.8), 13, FY + 0.5, 0.08), P_(1, LA(-4, -4.4, 3.6), 10, FY + 0.85, 0.14)] },
  // 4. the hero, silent: slow push-in with a gentle drift, cool flat light
  { t0: tBut, time: 'sad', sway: 0.5, path: [
    P_(0, LA(10.5, -3.5, 4.0), 10.5, FY - 0.28, 0.04), P_(0.5, LA(10.5, -3.5, 4.1), 8, FY - 0.15, 0.03), P_(1, LA(10.5, -3.5, 4.3), 5.6, FY - 0.04, 0.02)] },
  // 5. his one word: boom up and pull back over the whole library in warm light
  { t0: tIm, time: 'golden', sway: 0.35, ease: 'inout', path: [
    P_(0, LA(10.5, -3.5, 5.5), 7.5, FY - 0.1, 0.0), P_(0.5, LA(6, -5, 6), 20, FY - 0.3, 0.1), P_(1, LA(2, -6, 7), 44, FY - 0.15, 0.2)] },
];
for (let i = 0; i < SHOTS.length; i++) SHOTS[i].t1 = i + 1 < SHOTS.length ? SHOTS[i + 1].t0 : DURATION;
