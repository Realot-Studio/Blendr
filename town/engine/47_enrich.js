// ---------- 47_enrich.js: richer surfaces (call enrichMaterials() once, at the end of the episode page, before the first render) ----------
// 1) enrichMaterials(): every plain MeshStandardMaterial (white walls, pastel facades, roofs, props) gets, in WORLD space (so it works on merged
//    and instanced geometry with any UVs): plaster / grain noise on the colour, slightly varied roughness, soft dirt gathering near the ground,
//    and a very large-scale tint drift. Skin / hair / sky materials (own onBeforeCompile) and strong emissives are skipped.
// 2) TEXLIB: procedural canvas textures for sets you build (wood, plaster, brick, tile, fabric, carpet, stone) + richMat(kind, colour, repeat).
const ENRICH = { amount: 1, on: { value: 1 } };
function enrichMaterials(o = {}) {
  const amt = { value: o.amount ?? 1 }, seen = new Set(); ENRICH.amount = amt.value;
  const patch = m => {
    m.onBeforeCompile = sh => {
      sh.uniforms.uAmt = amt;
      sh.vertexShader = 'varying vec3 vRtvW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 rw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          rw = instanceMatrix * rw;
        #endif
          vRtvW = (modelMatrix * rw).xyz; }`);
      sh.fragmentShader = `varying vec3 vRtvW; uniform float uAmt;
        float rh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float rn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(mix(rh(i), rh(i + vec3(1,0,0)), f.x), mix(rh(i + vec3(0,1,0)), rh(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(rh(i + vec3(0,0,1)), rh(i + vec3(1,0,1)), f.x), mix(rh(i + vec3(0,1,1)), rh(i + vec3(1,1,1)), f.x), f.y), f.z); }
        ` + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          float rtn = rn(vRtvW * 0.8) * 0.5 + rn(vRtvW * 3.3) * 0.3 + rn(vRtvW * 12.0) * 0.2;
          diffuseColor.rgb *= 1.0 + (rtn - 0.5) * 0.30 * uAmt;
          float gr = smoothstep(3.0, 0.0, vRtvW.y - 0.3) * (0.55 + 0.45 * rn(vRtvW * 2.1));
          diffuseColor.rgb *= 1.0 - gr * 0.20 * uAmt;
          diffuseColor.rgb *= vec3(1.0) + (vec3(rn(vRtvW * 0.04 + 3.1), rn(vRtvW * 0.04 + 9.7), rn(vRtvW * 0.04 + 5.3)) - 0.5) * 0.12 * uAmt;`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor + (rn(vRtvW * 5.0) - 0.5) * 0.28 * uAmt, 0.18, 1.0);`);
    };
    m.customProgramCacheKey = () => 'enrich'; m.needsUpdate = true;
  };
  scene.traverse(ob => {
    if (!(ob.isMesh || ob.isInstancedMesh)) return;
    for (const m of Array.isArray(ob.material) ? ob.material : [ob.material]) {
      if (!m || seen.has(m)) continue; seen.add(m);
      if (!m.isMeshStandardMaterial || m.userData.noEnrich || Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile') || (m.emissiveIntensity > 0.3 && m.emissive?.getHex() > 0) || m.transparent) continue;
      patch(m);
    }
  });
  return seen.size;
}
// ---- procedural texture library: each returns a repeating CanvasTexture; richMat() wraps it with a matching bump ----
const TEXLIB = (() => {
  const H = (i, s = 1) => hash(i * 12.9 + s * 78.2);
  const rep = (t, rx, ry) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t; };
  const mix = (c1, c2, k) => '#' + col(c1).lerp(col(c2), k).getHexString();
  const make = (w, h, draw) => canTex(w, h, draw);
  return {
    wood: (c1 = '#c88a58', c2 = '#8a5230', planks = 6) => make(512, 512, (g, w, h) => {      // planks with grain, knots, gaps
      for (let i = 0; i < planks; i++) {
        const y0 = i * h / planks, ph = h / planks; g.fillStyle = mix(c1, c2, 0.1 + 0.5 * H(i)); g.fillRect(0, y0, w, ph);
        for (let k = 0; k < 26; k++) { const y = y0 + H(i * 31 + k, 2) * ph; g.strokeStyle = `rgba(${H(k, i) > 0.5 ? '60,30,10' : '255,230,190'},${0.06 + 0.1 * H(k, 5)})`; g.lineWidth = 1 + H(k, 3) * 2; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + (H(k, 4) - 0.5) * 8, w * 0.6, y + (H(k, 6) - 0.5) * 8, w, y + (H(k, 7) - 0.5) * 4); g.stroke(); }
        const kx = H(i, 9) * w; g.fillStyle = 'rgba(60,30,10,0.25)'; g.beginPath(); g.ellipse(kx, y0 + ph * 0.5, 10, 5, 0, 0, 7); g.fill();
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y0, w, 3); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, y0 + 3, w, 2);
        const jx = H(i, 11) * w; g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(jx, y0, 3, ph);
      }
    }),
    plaster: (c = '#f3e6cf') => make(256, 256, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { g.fillStyle = H(i) > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(80,50,20,0.07)'; const r = 1 + H(i, 2) * 5; g.beginPath(); g.arc(H(i, 3) * w, H(i, 4) * h, r, 0, 7); g.fill(); } }),
    brick: (c = '#c0583c', mortar = '#e6d9c3') => make(512, 512, (g, w, h) => { g.fillStyle = mortar; g.fillRect(0, 0, w, h); const rows = 12, bw = 64; for (let r = 0; r < rows; r++) for (let x = -1; x < w / bw + 1; x++) { const bx = x * bw + (r % 2) * bw / 2, by = r * h / rows; g.fillStyle = mix(c, '#7a2e20', H(r * 17 + x, 1) * 0.5); g.fillRect(bx + 3, by + 3, bw - 6, h / rows - 6); g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(bx + 3, by + 3, bw - 6, 3); } }),
    tile: (c1 = '#f2efe6', c2 = '#2f5f7a', n = 8) => make(512, 512, (g, w, h) => { const s = w / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = (x + y) % 2 ? c1 : c2; g.fillRect(x * s, y * s, s, s); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x * s, y * s, s, 2); g.fillRect(x * s, y * s, 2, s); } }),
    fabric: (c = '#3d5fa8') => make(128, 128, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); for (let i = 0; i < w; i += 3) { g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(i, 0, 1, h); g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(0, i, w, 1); } }),
    carpet: (c = '#a8323a', c2 = '#f4d58a') => make(256, 256, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); g.strokeStyle = c2; g.lineWidth = 4; for (let i = 0; i < 5; i++) { g.strokeRect(14 + i * 6, 14 + i * 6, w - 28 - i * 12, h - 28 - i * 12); if (i === 1) { g.lineWidth = 2; } } for (let i = 0; i < 1500; i++) { g.fillStyle = H(i) > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)'; g.fillRect(H(i, 2) * w, H(i, 3) * h, 2, 2); } }),
    stone: (c = '#b9b4aa') => make(256, 256, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); const n = 4, s = w / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = mix(c, '#7a766e', H(x * 7 + y, 3) * 0.35); g.fillRect(x * s + 2, y * s + 2, s - 4, s - 4); for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(0,0,0,0.05)'; g.fillRect(x * s + H(i, x + y) * s, y * s + H(i, 9 + x) * s, 3, 3); } } }),
    wallpaper: (c = '#e9d3a8', c2 = '#d6b97c') => make(256, 256, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); g.fillStyle = c2; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const cx = x * 64 + 32 + (y % 2) * 0, cy = y * 64 + 32; g.beginPath(); g.moveTo(cx, cy - 14); g.lineTo(cx + 9, cy); g.lineTo(cx, cy + 14); g.lineTo(cx - 9, cy); g.fill(); } g.fillStyle = 'rgba(255,255,255,0.12)'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 2, h); }),
  };
})();
function richMat(kind, color = null, rx = 1, ry = rx, o = {}) {   // e.g. richMat('wood', ['#c88a58', '#8a5230', 8], 4, 3)
  const tex = TEXLIB[kind](...(Array.isArray(color) ? color : color ? [color] : []));
  const t = tex; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  const m = new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: o.bump ?? 0.6, roughness: o.roughness ?? 0.78, envMapIntensity: 0.4, ...o.mat });
  m.userData.noEnrich = o.noEnrich ?? false; return m;
}
