// Unified world renderer bridge: the world engine is rendered inside the editor viewport and controlled by the same editor + MCP session.
// Needs the local server (START.bat / start.sh) for saving episodes and exports. Renders on YOUR GPU, faster than real time, via WebCodecs.
(function () {
  'use strict';
  const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const say = m => { try { window.st && window.st(m); } catch (e) {} };
  const fail = m => { throw new Error(m); };
  const ENGINE = ['10_core.js', '20_r6.js', '30_post.js', '40_cam.js', '46_town2.js', '47_enrich.js', '48_polyhaven.js'];
  const S = { runtime: null, ep: null, size: [540, 960], cache: {}, out: null, job: null, loadId: 0, audio: {}, lastSheetT: 0, worldActive: false, cameraState: null, sceneState: null, hiddenEditor: [] };

  // ---------------- files / server ----------------
  const cleanPath = path => String(path || '').replace(/^\/+/, '');
  const api = {
    async list() { let r; try { r = await fetch('/api/list', { cache: 'no-store' }); } catch (e) { fail('Town server not reachable. Start the editor with START.bat (Windows) or start.sh (Mac/Linux) instead of opening index.html directly.'); } if (!r.ok) fail('Town server error ' + r.status); return r.json(); },
    async blob(path) { const p = cleanPath(path), r = await fetch('/' + p, { cache: 'no-store' }); if (!r.ok) throw new Error(p + ': ' + r.status); return r.blob(); },
    async text(path) { return (await api.blob(path)).text(); },
    async put(path, body) { const p = cleanPath(path), r = await fetch('/api/file/' + p, { method: 'PUT', body }); if (!r.ok) fail('save failed ' + p + ': ' + (await r.text())); return r.json(); },
    async del(path) { const p = cleanPath(path), r = await fetch('/api/file/' + p, { method: 'DELETE' }); if (!r.ok) fail('delete failed ' + p + ': ' + (await r.text())); return r.json(); },
  };
  const b64 = async blob => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const slugOk = s => /^[a-z0-9][a-z0-9_-]{0,40}$/i.test(s || '') || fail('slug must be letters, digits, - or _ (got "' + s + '")');
  const fileOk = n => /^[A-Za-z0-9_.-]+\.js$/.test(n || '') || fail('episode file names look like 60_library.js (got "' + n + '")');

  // ---------------- episode model ----------------
  async function readEpisode(slug) {
    slugOk(slug); const L = await api.list(), e = L.episodes.find(x => x.slug === slug); if (!e) fail('No episode "' + slug + '". Existing: ' + L.episodes.map(x => x.slug).join(', '));
    const files = {}; for (const f of e.src) files[f.name] = await api.text(`town/episodes/${slug}/src/${f.name}`);
    let words = []; try { words = JSON.parse(await api.text(`town/episodes/${slug}/voice/words.json`)); } catch (er) {}
    let config = {}; try { config = JSON.parse(await api.text(`town/episodes/${slug}/config.json`)); } catch (er) {}
    return { slug, files, words, config, voice: e.voice };
  }
  const saveSrc = (slug, name, code) => api.put(`town/episodes/${slug}/src/${name}`, code);
  const saveWords = (slug, words) => api.put(`town/episodes/${slug}/voice/words.json`, JSON.stringify(words));
  const saveConfig = (slug, cfg) => api.put(`town/episodes/${slug}/config.json`, JSON.stringify(cfg, null, 1));
  function estimateWords(text, wpm = 160, lead = 0.25) {   // placeholder timings until the real voice exists
    const toks = text.trim().split(/\s+/).filter(Boolean), spw = 60 / wpm; let t = lead; const out = [];
    for (const w of toks) { const d = spw * (0.55 + 0.09 * w.replace(/[^\w']/g, '').length); out.push({ w, t0: +t.toFixed(3), t1: +(t + d).toFixed(3) }); t += d + (/[.?!]$/.test(w) ? 0.42 : /[,;:]$/.test(w) ? 0.2 : 0.02); }
    return out;
  }

  // ---------------- one shared Three.js runtime / scene ----------------
  // World scenes are groups in the editor's actual THREE.Scene. They use the exact
  // same THREE namespace, WebGLRenderer, WebGL context, camera and composer.
  const sharedScene = scene, sharedRenderer = R, sharedCamera = ed;
  const worldRoot = new THREE.Group(); worldRoot.name = 'World Scene Objects'; worldRoot.userData.ui = true; worldRoot.userData.worldRuntime = true;
  sharedScene.add(worldRoot); worldRoot.visible = false;
  let worldOverlay = document.getElementById('ov');
  if (!worldOverlay) { worldOverlay = document.createElement('canvas'); worldOverlay.id = 'ov'; worldOverlay.setAttribute('aria-label', 'World captions overlay'); document.getElementById('vp').appendChild(worldOverlay); }
  worldOverlay.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:none;pointer-events:none;z-index:4;margin:0;';
  const worldScene = new Proxy(sharedScene, {
    get(target, key) {
      if (key === 'add') return (...objects) => { for (const object of objects) if (object && object.userData) object.userData.sel = 1; worldRoot.add(...objects); return worldScene; };
      if (key === 'remove') return (...objects) => { worldRoot.remove(...objects); return worldScene; };
      if (key === 'clear') return () => { worldRoot.clear(); return worldScene; };
      if (key === 'traverse') return fn => worldRoot.traverse(fn);
      if (key === 'traverseVisible') return fn => worldRoot.traverseVisible(fn);
      if (key === 'getObjectByName' || key === 'getObjectById' || key === 'getObjectByProperty') return (...args) => worldRoot[key](...args);
      if (key === 'attach') return object => { if (object && object.userData) object.userData.sel = 1; worldRoot.attach(object); return worldScene; };
      if (key === 'children') return worldRoot.children;
      if (key === 'isScene') return true;
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
    set(target, key, value) { Reflect.set(target, key, value, target); return true; }
  });
  const editorCanvas = sharedRenderer.domElement;
  const viewport = document.getElementById('vp');
  function setCanvasDimensions(w, h) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    sharedRenderer.setPixelRatio(1); sharedRenderer.setSize(w, h, false);
    if (typeof composer !== 'undefined') { composer.setPixelRatio(1); composer.setSize(w, h); }
    worldOverlay.width = w; worldOverlay.height = h;
    S.size = [w, h]; resizeViewport();
    if (sharedCamera) { sharedCamera.aspect = w / h; sharedCamera.updateProjectionMatrix(); }
  }
  function resizeViewport() {
    if (!S.worldActive) return;
    const r = viewport.getBoundingClientRect(), w = S.size[0] || 540, h = S.size[1] || 960;
    const scale = Math.max(0.05, Math.min((r.width - 24) / w, (r.height - 24) / h));
    const cssW = Math.round(w * scale), cssH = Math.round(h * scale);
    [editorCanvas, worldOverlay].forEach(c => {
      c.style.position = 'absolute'; c.style.left = '50%'; c.style.top = '50%';
      c.style.inset = 'auto'; c.style.width = cssW + 'px'; c.style.height = cssH + 'px';
      c.style.transform = 'translate(-50%,-50%)'; c.style.margin = '0';
    });
    editorCanvas.style.display = 'block'; worldOverlay.style.display = 'block';
  }
  function activateWorld(show = true) {
    if (show && !S.worldActive) {
      S.cameraState = { position: sharedCamera.position.clone(), quaternion: sharedCamera.quaternion.clone(), up: sharedCamera.up.clone(), fov: sharedCamera.fov, aspect: sharedCamera.aspect, near: sharedCamera.near, far: sharedCamera.far, zoom: sharedCamera.zoom, orbitTarget: orbit.target.clone() };
      S.sceneState = { background: sharedScene.background, fog: sharedScene.fog, environment: sharedScene.environment };
      S.hiddenEditor = sharedScene.children.filter(o => o !== worldRoot && o !== tc && o.userData && o.userData.worldHidden).map(o => [o, o.visible]);
    }
    S.worldActive = !!show; window.__blendrWorldMode = !!show;
    worldRoot.visible = !!show;
    if (show) {
      for (const [o] of S.hiddenEditor) o.visible = false;
      sharedCamera.aspect = S.size[0] / S.size[1]; sharedCamera.updateProjectionMatrix();
      orbit.enabled = false; tc.enabled = true; tc.visible = true; worldOverlay.style.display = 'block'; resizeViewport();
    } else {
      for (const [o, visible] of S.hiddenEditor) o.visible = visible;
      S.hiddenEditor = [];
      if (S.sceneState) { sharedScene.background = S.sceneState.background; sharedScene.fog = S.sceneState.fog; sharedScene.environment = S.sceneState.environment; }
      if (S.cameraState) {
        sharedCamera.position.copy(S.cameraState.position); sharedCamera.quaternion.copy(S.cameraState.quaternion); sharedCamera.up.copy(S.cameraState.up);
        Object.assign(sharedCamera, { fov: S.cameraState.fov, aspect: S.cameraState.aspect, near: S.cameraState.near, far: S.cameraState.far, zoom: S.cameraState.zoom });
        sharedCamera.updateProjectionMatrix(); orbit.target.copy(S.cameraState.orbitTarget); orbit.update();
      }
      orbit.enabled = true; tc.enabled = true; tc.visible = true; worldOverlay.style.display = 'none';
      editorCanvas.style.position = ''; editorCanvas.style.left = ''; editorCanvas.style.top = ''; editorCanvas.style.inset = ''; editorCanvas.style.width = ''; editorCanvas.style.height = ''; editorCanvas.style.transform = ''; editorCanvas.style.margin = '';
      worldOverlay.style.width = ''; worldOverlay.style.height = '';
      try { if (typeof layout === 'function') layout(); else { sharedRenderer.setSize(viewport.clientWidth, viewport.clientHeight); composer.setSize(viewport.clientWidth, viewport.clientHeight); } } catch (_) {}
      try { if (typeof applyFx === 'function') applyFx(); } catch (_) {}
    }
  }
  function drawSharedWorld(grade = {}, post = {}) {
    if (!S.worldActive) activateWorld(true);
    if (typeof applyFx === 'function') applyFx();
    rp.camera = sharedCamera; dofPass.camera = sharedCamera;
    const u = fin.uniforms;
    u.ex.value = grade.expo == null ? 1 : grade.expo;
    u.con.value = grade.contrast == null ? 1 : grade.contrast;
    u.sat.value = (grade.sat == null ? 1 : grade.sat) * (post.sat == null ? 1 : post.sat);
    u.vig.value = Math.max(grade.vig || 0, post.vig || 0);
    u.grain.value = grade.grain || 0;
    const gain = grade.gain || [1, 1, 1];
    u.warm.value = Math.max(-1, Math.min(1, ((gain[0] || 1) - (gain[2] || 1)) * 2));
    composer.render();
    // The editor and World views are now rendered by this one canvas and one WebGL context.
    return editorCanvas;
  }
  function clearWorldRoot() {
    const dispose = obj => { obj.traverse?.(node => { if (node.geometry) node.geometry.dispose(); const mats = Array.isArray(node.material) ? node.material : [node.material]; mats.forEach(m => { if (m) { for (const k of ['map','normalMap','roughnessMap','metalnessMap','emissiveMap','aoMap','alphaMap','bumpMap','displacementMap']) if (m[k] && m[k].dispose) m[k].dispose(); m.dispose?.(); } }); }); };
    for (const child of [...worldRoot.children]) { dispose(child); worldRoot.remove(child); }
    sharedScene.fog = null; sharedScene.environment = null;
  }
  function getUv(faceDirVector, normal, uvAxis, projectionAxis, radius, sideLength) {
    const totArcLength = 2 * Math.PI * radius / 4, centerLength = Math.max(sideLength - 2 * radius, 0), halfArc = Math.PI / 4;
    const n = normal.clone(); n[projectionAxis] = 0; n.normalize();
    const arcUvRatio = 0.5 * totArcLength / (totArcLength + centerLength), arcAngleRatio = 1 - n.angleTo(faceDirVector) / halfArc;
    return Math.sign(n[uvAxis]) === 1 ? arcAngleRatio * arcUvRatio : centerLength / (totArcLength + centerLength) + arcUvRatio + arcUvRatio * (1 - arcAngleRatio);
  }
  class RoundedBoxGeometry extends THREE.BoxGeometry {
    constructor(width=1,height=1,depth=1,segments=2,radius=0.1) {
      const totalSegments = segments * 2 + 1; radius = Math.min(width/2,height/2,depth/2,radius);
      super(1,1,1,totalSegments,totalSegments,totalSegments); this.type='RoundedBoxGeometry';
      this.parameters={width,height,depth,segments,radius};
      const g=this.toNonIndexed(); this.index=null; this.attributes.position=g.attributes.position; this.attributes.normal=g.attributes.normal; this.attributes.uv=g.attributes.uv;
      const pos=this.attributes.position.array, nor=this.attributes.normal.array, uv=this.attributes.uv.array;
      const box=new THREE.Vector3(width,height,depth).divideScalar(2).subScalar(radius), point=new THREE.Vector3(), normal=new THREE.Vector3(), dir=new THREE.Vector3();
      const faceTris=pos.length/6, halfSegmentSize=0.5/totalSegments;
      for(let i=0,j=0;i<pos.length;i+=3,j+=2){
        point.fromArray(pos,i); normal.copy(point); normal.x-=Math.sign(normal.x)*halfSegmentSize; normal.y-=Math.sign(normal.y)*halfSegmentSize; normal.z-=Math.sign(normal.z)*halfSegmentSize; normal.normalize();
        pos[i]=box.x*Math.sign(point.x)+normal.x*radius; pos[i+1]=box.y*Math.sign(point.y)+normal.y*radius; pos[i+2]=box.z*Math.sign(point.z)+normal.z*radius;
        nor[i]=normal.x; nor[i+1]=normal.y; nor[i+2]=normal.z;
        switch(Math.floor(i/faceTris)){
          case 0: dir.set(1,0,0); uv[j]=getUv(dir,normal,'z','y',radius,depth); uv[j+1]=1-getUv(dir,normal,'y','z',radius,height); break;
          case 1: dir.set(-1,0,0); uv[j]=1-getUv(dir,normal,'z','y',radius,depth); uv[j+1]=1-getUv(dir,normal,'y','z',radius,height); break;
          case 2: dir.set(0,1,0); uv[j]=1-getUv(dir,normal,'x','z',radius,width); uv[j+1]=getUv(dir,normal,'z','x',radius,depth); break;
          case 3: dir.set(0,-1,0); uv[j]=1-getUv(dir,normal,'x','z',radius,width); uv[j+1]=1-getUv(dir,normal,'z','x',radius,depth); break;
          case 4: dir.set(0,0,1); uv[j]=1-getUv(dir,normal,'x','y',radius,width); uv[j+1]=1-getUv(dir,normal,'y','x',radius,height); break;
          case 5: dir.set(0,0,-1); uv[j]=getUv(dir,normal,'x','y',radius,width); uv[j+1]=1-getUv(dir,normal,'y','x',radius,height); break;
        }
      }
    }
  }
  function mergeGeometries(geometries) {
    const list = (geometries || []).filter(Boolean).map(g => g.index ? g.toNonIndexed() : g);
    if (!list.length) return new THREE.BufferGeometry();
    const names = Object.keys(list[0].attributes), out = new THREE.BufferGeometry();
    for (const name of names) {
      const attrs = list.map(g => g.attributes[name]); if (attrs.some(a => !a)) continue;
      const itemSize = attrs[0].itemSize, Type = attrs[0].array.constructor;
      const total = attrs.reduce((n,a)=>n+a.array.length,0), array = new Type(total); let offset=0;
      for (const a of attrs) { array.set(a.array,offset); offset += a.array.length; }
      out.setAttribute(name,new THREE.BufferAttribute(array,itemSize,attrs[0].normalized));
    }
    out.computeBoundingBox(); out.computeBoundingSphere(); return out;
  }
  async function part(name) { return S.cache[name] || (S.cache[name] = await api.text('town/engine/' + name)); }
  async function assemble(ep) {
    const eng = []; for (const n of ENGINE) eng.push([n, await part(n)]);
    const src = Object.keys(ep.files).sort().map(n => [n, ep.files[n]]);
    const pieces = [['(words)', 'const WORDS_JSON = ' + JSON.stringify(ep.words) + ';'], ...eng, ...src];
    const code = pieces.map(p => p[1]).join('\n');
    try { new AsyncFn('THREE','renderer','scene','cam','worldRoot','renderShared','RoundedBoxGeometry','mergeGeometries','GLTFLoader','__VW','__VH','SOURCE_MAP', code + '\nreturn true;'); }
    catch (e) { fail('Engine/episode syntax error: ' + e.message); }
    let line=0; const map=[]; for (const [name, text] of pieces) { const len=text.split('\n').length; map.push({file:name,from:line+1,to:line+len}); line+=len; }
    return { code, map };
  }
  function setViewportSize(w,h) { setCanvasDimensions(w,h); }
  function showViewport(show = true) { activateWorld(show); }
  async function loadEpisode(ep, size) {
    const id=++S.loadId, [w,h]=size||S.size, A=await assemble(ep); if(id!==S.loadId) fail('superseded by a newer load');
    S.ep=ep; S.A=A; S.out=null; S.size=[w,h]; window.ready=false; delete window.renderAt; delete window.DURATION;
    // Snapshot and hide the editor scene BEFORE World code changes its fog, environment or camera.
    if (!S.worldActive) activateWorld(true);
    setViewportSize(w,h); clearWorldRoot();
    const sourceMap=A.map;
    const makeRuntime = new AsyncFn('THREE','renderer','scene','cam','worldRoot','renderShared','RoundedBoxGeometry','mergeGeometries','GLTFLoader','__VW','__VH','SOURCE_MAP', A.code + `\nreturn { renderAt: window.renderAt, DURATION: window.DURATION, CUTS: window.CUTS || [], EVENTS: window.EVENTS || {}, PREVIEW_TIMES: window.PREVIEW_TIMES || [], __scope: code => eval(code), size: [__VW,__VH], scene: worldRoot };`);
    try {
      S.runtime = await makeRuntime(THREE, sharedRenderer, worldScene, sharedCamera, worldRoot, drawSharedWorld, RoundedBoxGeometry, mergeGeometries, THREE.GLTFLoader, w, h, sourceMap);
      if (!S.runtime || typeof S.runtime.renderAt !== 'function') fail('The episode did not define renderAt(). Check 90_render.js.');
      worldRoot.visible=true; S.runtime.renderAt(0); mirror();
    } catch (error) { clearWorldRoot(); S.runtime=null; activateWorld(false); throw new Error(error.message || String(error)); }
    if (window.Studio && typeof window.Studio.activateTown === 'function') window.Studio.activateTown(ep.slug);
    window.dispatchEvent(new CustomEvent('blendr-world-loaded', { detail: { slug: ep.slug, duration: S.runtime.DURATION, size: [w,h], sharedScene: true, sharedRenderer: true } }));
    return { duration:S.runtime.DURATION, words:ep.words.length, size:[w,h], files:Object.keys(ep.files), renderer:'shared', threeRevision:THREE.REVISION };
  }
  const win = () => (S.runtime && S.runtime.renderAt ? S.runtime : fail('No World scene loaded. Call town_episode_set or town_episode_load first.'));
  function grab() {
    const W=editorCanvas.width,H=editorCanvas.height;
    if(!S.out||S.out.width!==W||S.out.height!==H){S.out=document.createElement('canvas');S.out.width=W;S.out.height=H;S.octx=S.out.getContext('2d',{alpha:false});}
    S.octx.drawImage(editorCanvas,0,0,W,H); if(worldOverlay.width===W&&worldOverlay.height===H) S.octx.drawImage(worldOverlay,0,0,W,H); return S.out;
  }
  const frameAt = t => { win().renderAt(t); return grab(); };
  // ---------------- contact sheets ----------------
  async function makeSheet(times, srcFn, { columns, cellW = 270, fmt = 'jpeg', quality = 0.86, labels = true, aspect }) {
    const n = times.length; columns = Math.max(1, Math.min(columns || Math.min(n, 6), n)); cellW = Math.min(cellW, Math.floor(1560 / columns));
    const cellH = Math.round(cellW * aspect), rows = Math.ceil(n / columns), gap = 4, W = columns * cellW + (columns + 1) * gap, H = rows * cellH + (rows + 1) * gap;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < n; i++) {
      const src = await srcFn(times[i]), x = gap + (i % columns) * (cellW + gap), y = gap + Math.floor(i / columns) * (cellH + gap);
      g.imageSmoothingQuality = 'high'; g.drawImage(src, x, y, cellW, cellH);
      if (labels) { const tx = times[i].toFixed(2) + 's'; g.font = `700 ${Math.max(11, cellW / 14 | 0)}px system-ui,sans-serif`; g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText(tx, x + 6, y + cellH - 8); g.fillStyle = '#fff'; g.fillText(tx, x + 6, y + cellH - 8); }
      if (i % 6 === 5) await sleep(0);
    }
    const mime = fmt === 'png' ? 'image/png' : 'image/jpeg', blob = await new Promise(r => cv.toBlob(r, mime, quality));
    return { type: 'image', data: await b64(blob), mimeType: mime, w: W, h: H };
  }
  const times = (a, dur, def) => {
    if (Array.isArray(a.times) && a.times.length) return a.times.map(Number).filter(x => isFinite(x));
    const s = Math.max(0, a.start ?? 0), e = Math.min(a.end ?? dur, dur), fps = a.fps ?? def, out = []; for (let t = s; t < e - 1e-6; t += 1 / fps) out.push(+t.toFixed(4)); if (!out.length) out.push(s); return out;
  };
  const cap = (arr, n = 80) => arr.length > n ? fail(`${arr.length} frames requested; max ${n} per sheet. Lower fps or narrow start/end.`) : arr;
  const ok = (text, ...extra) => ({ content: [{ type: 'text', text }, ...extra] });
  const img = i => ({ type: 'image', data: i.data, mimeType: i.mimeType });

  // ---------------- audio (decode, align words, mix) ----------------
  async function decode(url) {
    const buf = await (await fetch(url, { cache: 'no-store' })).arrayBuffer(); const ctx = new OfflineAudioContext(2, 48000, 48000);
    return ctx.decodeAudioData(buf);
  }
  const mono = ab => { const a = ab.getChannelData(0); if (ab.numberOfChannels < 2) return a; const b = ab.getChannelData(1), o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = (a[i] + b[i]) / 2; return o; };
  function alignWords(text, ab) {
    const x = mono(ab), sr = ab.sampleRate, hop = Math.round(sr * 0.01), env = [];
    for (let i = 0; i + hop <= x.length; i += hop) { let s = 0; for (let j = 0; j < hop; j++) s += x[i + j] * x[i + j]; env.push(Math.sqrt(s / hop)); }
    const peak = Math.max(...env, 1e-6), thr = peak * 0.06, voiced = env.map(v => v > thr);
    for (let i = 0; i < voiced.length; i++) if (!voiced[i]) { let j = i; while (j < voiced.length && !voiced[j]) j++; if (j - i < 12 && i > 0 && j < voiced.length) for (let k = i; k < j; k++) voiced[k] = true; i = j; }   // bridge gaps < 120 ms
    const segs = []; for (let i = 0; i < voiced.length; i++) if (voiced[i]) { let j = i; while (j < voiced.length && voiced[j]) j++; segs.push([i * 0.01, j * 0.01]); i = j; }
    if (!segs.length) fail('No speech found in the audio');
    const toks = text.trim().split(/\s+/).filter(Boolean), wt = toks.map(w => 1 + w.replace(/[^\w']/g, '').length * 0.7), total = wt.reduce((a, b) => a + b, 0), vdur = segs.reduce((s, g) => s + g[1] - g[0], 0);
    const at = v => { let rem = v; for (const [a, b] of segs) { if (rem <= b - a + 1e-9) return a + rem; rem -= b - a; } return segs[segs.length - 1][1]; };
    let acc = 0; const out = toks.map((w, i) => { const a = acc / total * vdur; acc += wt[i]; const b = acc / total * vdur; return { w, t0: +at(a + 1e-4).toFixed(3), t1: +at(b).toFixed(3) }; });
    return { words: out, speech: [segs[0][0], segs[segs.length - 1][1]], segments: segs.length };
  }
  const rmsV = (x, thr = 0.01) => { let s = 0, n = 0; for (let i = 0; i < x.length; i += 3) if (Math.abs(x[i]) > thr) { s += x[i] * x[i]; n++; } return Math.sqrt(s / Math.max(1, n)); };
  async function mixAudio(ep, dur, offset = 0) {
    const cfg = ep.config || {}, voiceName = (ep.voice || []).map(f => f.name).find(n => /^voice\.(mp3|wav|m4a|ogg)$/i.test(n)), sr = 48000, N = Math.round(dur * sr);
    const L = new Float32Array(N), R = new Float32Array(N); let any = false;
    let vgain = 1, voice = null;
    if (voiceName) { voice = await decode(`/town/episodes/${ep.slug}/voice/${voiceName}`); any = true; const l = voice.getChannelData(0), r = voice.numberOfChannels > 1 ? voice.getChannelData(1) : l, o = Math.round(offset * sr);
      for (let i = 0; i < N; i++) { const k = i + o; if (k < l.length) { L[i] += l[k]; R[i] += r[k]; } } }
    if (cfg.music !== null && cfg.music !== false) {
      const mp = cfg.music || 'town/music/bed_eleven.mp3'; let bed = null; try { bed = await decode('/' + mp); } catch (e) { if (cfg.music) fail('Cannot load music ' + mp); }
      if (bed) { any = true; const bl = bed.getChannelData(0), br = bed.numberOfChannels > 1 ? bed.getChannelData(1) : bl, xf = Math.round(0.5 * sr), len = bl.length;
        let g = 0.12; if (voice) { const rv = rmsV(mono(voice)), rb = rmsV(mono(bed), 0.005); g = rv / Math.max(1e-6, rb) / Math.pow(10, (cfg.music_db ?? 10.8) / 20); }
        const o = Math.round(offset * sr);
        for (let i = 0; i < N; i++) { let k = (i + o) % (len - xf), a = bl[k], b = br[k]; if (k < xf && i + o >= len - xf) { const m = k / xf, wa = Math.sin(m * Math.PI / 2), wb = Math.cos(m * Math.PI / 2), k2 = len - xf + k; a = a * wa + bl[k2] * wb; b = b * wa + br[k2] * wb; } L[i] += a * g; R[i] += b * g; } }
    }
    if (!any) return null;
    let pk = 0; for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); const m = pk > 0 ? 0.89 / pk : 1; const fade = Math.round(0.35 * sr);
    for (let i = 0; i < N; i++) { const f = i > N - fade ? (N - i) / fade : 1; L[i] *= m * f; R[i] *= m * f; }
    return { L, R, sr };
  }

  // ---------------- video render job ----------------
  async function pickVideoCodec(W, H, fps, bitrate) {
    const px = W * H, lv = px <= 921600 ? '1f' : px <= 2097152 ? '28' : '33';
    for (const c of ['avc1.6400' + lv, 'avc1.4D00' + lv, 'avc1.4200' + lv]) { try { const r = await VideoEncoder.isConfigSupported({ codec: c, width: W, height: H, bitrate, framerate: fps, avc: { format: 'avc' } }); if (r.supported) return c; } catch (e) {} }
    fail('This browser cannot encode H.264 video (WebCodecs). Use current Chrome or Edge.');
  }
  async function runRender(job, o) {
    const ep = S.ep, W = o.width, H = o.height, fps = o.fps;
    if (S.size[0] !== W || S.size[1] !== H) { job.phase = 'rebuilding shared scene at ' + W + 'x' + H; await loadEpisode(ep, [W, H]); }
    const w = win(), dur = w.DURATION, start = o.start || 0, end = Math.min(o.end ?? dur, dur), n = Math.max(1, Math.round((end - start) * fps));
    job.total = n; job.phase = 'encoding';
    const bitrate = Math.round((o.bitrate_mbps ?? (W * H > 1e6 ? 14 : 8)) * 1e6), codec = await pickVideoCodec(W, H, fps, bitrate);
    const mux = new Mp4Mux({ width: W, height: H }); let enc, err = null;
    enc = new VideoEncoder({ output: (c, meta) => { if (meta && meta.decoderConfig && meta.decoderConfig.description) mux.setVideoConfig(new Uint8Array(meta.decoderConfig.description)); const d = new Uint8Array(c.byteLength); c.copyTo(d); mux.addVideo(d, c.timestamp, c.duration || Math.round(1e6 / fps), c.type === 'key'); }, error: e => { err = e; } });
    enc.configure({ codec, width: W, height: H, bitrate, framerate: fps, avc: { format: 'avc' }, latencyMode: 'quality' });
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      if (job.cancel) { enc.close(); fail('cancelled'); } if (err) fail('encoder: ' + err.message);
      const cv = frameAt(start + i / fps), vf = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(vf, { keyFrame: i % (fps * 2) === 0 }); vf.close();
      while (enc.encodeQueueSize > 8) await sleep(1);
      job.frame = i + 1; job.fps_actual = +((i + 1) / ((performance.now() - t0) / 1000)).toFixed(1);
      if (i % 4 === 3) { mirror(); await sleep(0); }
    }
    await enc.flush(); enc.close(); if (err) fail('encoder: ' + err.message);
    let audioNote = 'no audio (none provided)';
    if (o.audio !== false) {
      job.phase = 'mixing audio'; const mix = await mixAudio(ep, end - start, start);
      if (mix) {
        job.phase = 'encoding audio'; let acodec = null;
        for (const c of ['mp4a.40.2', 'opus']) { try { const r = await AudioEncoder.isConfigSupported({ codec: c, sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 }); if (r.supported) { acodec = c; break; } } catch (e) {} }
        if (!acodec) audioNote = 'audio skipped: this browser has no AAC/Opus encoder';
        else {
          let aerr = null, got = false; const ae = new AudioEncoder({ output: (c, meta) => { if (!got) { got = true; mux.setAudioConfig({ codec: acodec === 'opus' ? 'opus' : 'aac', sampleRate: 48000, channels: 2, description: meta && meta.decoderConfig && meta.decoderConfig.description }); } const d = new Uint8Array(c.byteLength); c.copyTo(d); mux.addAudio(d, c.timestamp, c.duration || 20000); }, error: e => { aerr = e; } });
          ae.configure({ codec: acodec, sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 });
          const blk = 48000; for (let p = 0; p < mix.L.length; p += blk) { const len = Math.min(blk, mix.L.length - p), buf = new Float32Array(len * 2); buf.set(mix.L.subarray(p, p + len), 0); buf.set(mix.R.subarray(p, p + len), len);
            const ad = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: len, numberOfChannels: 2, timestamp: Math.round(p / 48000 * 1e6), data: buf }); ae.encode(ad); ad.close(); await sleep(0); }
          await ae.flush(); ae.close(); if (aerr) fail('audio encoder: ' + aerr.message); audioNote = 'audio: ' + (acodec === 'opus' ? 'Opus (this browser has no AAC encoder; plays in browsers/VLC, convert for some phone apps)' : 'AAC');
        }
      }
    }
    job.phase = 'writing file'; const bytes = mux.finish(), name = o.name.replace(/[^\w.-]+/g, '_').replace(/\.mp4$/i, '') + '.mp4';
    await api.put('town/exports/' + name, new Blob([bytes], { type: 'video/mp4' }));
    Object.assign(job, { state: 'done', phase: 'done', file: name, url: '/town/exports/' + name, mb: +(bytes.length / 1048576).toFixed(2), seconds: +((performance.now() - t0) / 1000).toFixed(1), duration: end - start, size: [W, H], fps, audio: audioNote, codec });
    if (S.size[0] !== job.previewSize[0] || S.size[1] !== job.previewSize[1]) { await loadEpisode(ep, job.previewSize); frameAt(Math.min(end, dur)); }
    say('🎬 Town render finished: ' + name); drawPanel();
  }
  function startRender(o) {
    if (S.job && S.job.state === 'running') fail('A town render is already running (' + S.job.name + ', ' + S.job.frame + '/' + S.job.total + ').');
    const job = S.job = { id: Date.now().toString(36), name: o.name, state: 'running', phase: 'starting', frame: 0, total: 0, started: Date.now(), previewSize: [...S.size] };
    runRender(job, o).catch(async e => { try { if (S.ep && (S.size[0] !== job.previewSize[0] || S.size[1] !== job.previewSize[1])) await loadEpisode(S.ep,job.previewSize); } catch (_) {} job.state = 'error'; job.error = String(e.message || e); drawPanel(); }); return job;
  }
  const jobInfo = j => !j ? 'No town render has been started yet.' : j.state === 'running' ? `running: ${j.phase} ${j.frame}/${j.total} frames (${j.fps_actual || 0} fps render speed)` : j.state === 'error' ? 'ERROR: ' + j.error : `done: ${j.file} · ${j.duration.toFixed(1)}s ${j.size.join('x')} @${j.fps}fps · ${j.mb} MB · rendered in ${j.seconds}s · ${j.audio} · play/download: ${location.origin}${j.url}`;

  // ---------------- watch an exported video as a frame sheet ----------------
  async function loadVideo(name) {
    const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.playsInline = true; v.src = '/town/exports/' + encodeURIComponent(name) + '?' + Date.now();
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('Cannot play ' + name + ' in this browser')); setTimeout(() => rej(new Error('video load timeout')), 30000); }); return v;
  }
  const seek = (v, t) => new Promise(res => { const d = () => { v.removeEventListener('seeked', d); res(); }; v.addEventListener('seeked', d); v.currentTime = Math.min(t, Math.max(0, v.duration - 0.01)); });

  // ---------------- panel ----------------
  function mirror() { try { if (S.worldActive) resizeViewport(); } catch (e) {} }
  function drawPanel() { /* status is shown in the integrated World workspace */ }
  function buildPanel() { /* The old floating Town popover is replaced by the editor's World workspace. */ }
  addEventListener('resize', resizeViewport);

  // ---------------- MCP tools ----------------
  const T = [];
  const tool = (name, description, properties, required, fn) => T.push({ name, description, inputSchema: { type: 'object', properties: properties || {}, required: required || [] }, fn, ro: true });
  const Sx = d => ({ type: 'string', description: d }), Nx = d => ({ type: 'number', description: d }), Bx = d => ({ type: 'boolean', description: d });

  tool('town_help', 'READ FIRST for Roblox-style town videos. No args: workflow, engine API, cinematic rules + episodes on disk. topic=story|directing|camera|fixes returns that craft reference: read story before writing, directing+camera when planning each place, fixes when something looks wrong.', { topic: Sx('story | directing | camera | fixes (optional)') }, [], async (a) => {
    const TOP = { story: 'STORY', directing: 'DIRECTING', camera: 'CAMERA', fixes: 'FIXES' }; if (a && a.topic) { const f = TOP[String(a.topic).toLowerCase()]; if (!f) return ok('topic must be one of: story, directing, camera, fixes'); try { return ok(await api.text('town/docs/' + f + '.md')); } catch (e) { return ok('(missing ' + f + '.md)'); } }
    let g = ''; try { g = await api.text('town/docs/GUIDE.md'); } catch (e) { g = '(guide missing)'; } let l = ''; try { const L = await api.list(); l = '\n\nEPISODES ON DISK: ' + (L.episodes.map(e => e.slug).join(', ') || 'none') + '\nMUSIC: ' + L.music.map(m => 'town/music/' + m.name).join(', ') + '\nEXPORTS: ' + (L.exports.map(m => m.name).join(', ') || 'none'); } catch (e) { l = '\n\n(!) ' + e.message; } return ok(g + l);
  });
  tool('town_list', 'List episodes, music beds, audio files and rendered videos on disk.', {}, [], async () => ok(JSON.stringify(await api.list(), null, 1)));
  tool('town_catalog', 'What can be built: avatar faces/expressions, poses, overlays, accessories, moods, camera moves, TOWN anchors/shots (needs an episode loaded), plus the editor\'s own props / lighting / grade presets.', {}, [], async () => {
    let out = {}; try { const w = win(); out = JSON.parse(w.__scope('JSON.stringify({faces:Object.keys(FACES),face_aliases:Object.keys(FACE_ALIAS),poses:Object.keys(POSES),overlays:OVERLAYS,moods:Object.keys(TIME),town_shots:Object.keys(TOWN.shots),town_keys:Object.keys(TOWN)})')); } catch (e) { out.note = 'Load any episode first to list the town engine tables (' + e.message + ')'; }
    out.editor = { props: (window.Kit && window.Kit.propTypes) || [], lighting: (window.Kit && window.Kit.lightingPresets) || [], grades: (window.Kit && window.Kit.gradePresets) || [], note: 'The editor character (create_character: skeleton + blendshapes), props, lighting_preset, color_grade and camera tools keep working in the editor scene; the town engine (R6 avatars + faces) renders in the Town view.' };
    out.camera_moves = ['push', 'pushDrift', 'punch', 'craneUp', 'craneDown', 'truck', 'orbit', 'pull', 'reveal', 'opener', 'static', 'arc', 'arcPush', 'sweep', 'rise', 'dive', 'spiral', 'through', 'drift', 'path: [{u,at,dist,yaw,pitch,fov}]']; return ok(JSON.stringify(out, null, 1));
  });
  tool('town_episode_set', 'Create/update an episode and (re)build it. files = {"60_set.js": code, "70_shots.js": code, "90_render.js": code} (merged into the episode; send only changed files). words = [{w,t0,t1}] OR script = plain narration text (placeholder timings; use town_align_words later with the real voice). Saves to disk, loads at preview size and reports errors with file:line.',
    { slug: Sx('episode id, e.g. library_test'), files: { type: 'object', description: 'file name -> JavaScript source' }, words: { type: 'array', description: '[{w,t0,t1}]' }, script: Sx('narration text for placeholder timings'), wpm: Nx('placeholder pace, default 160'), music: { description: 'town/music/<file>, or false for no music' }, music_db: Nx('voice minus music dB, default 10.8'), width: Nx('preview width, default 540'), height: Nx('preview height, default 960') }, ['slug'],
    async a => {
      slugOk(a.slug); let ep; try { ep = await readEpisode(a.slug); } catch (e) { ep = { slug: a.slug, files: {}, words: [], config: {}, voice: [] }; }
      if (!Object.keys(ep.files).length && !a.files) fail('New episode needs files. Start from town_episode_load("library_test") as a model.');
      for (const [n, c] of Object.entries(a.files || {})) { fileOk(n); if (typeof c !== 'string') fail(n + ' must be a string'); ep.files[n] = c; await saveSrc(a.slug, n, c); }
      if (a.words) ep.words = a.words; else if (a.script) ep.words = estimateWords(a.script, a.wpm); if (!ep.words.length) fail('Episode has no words yet: pass words or script.');
      if (a.music !== undefined || a.music_db !== undefined) { ep.config = { ...ep.config, ...(a.music !== undefined ? { music: a.music } : {}), ...(a.music_db !== undefined ? { music_db: a.music_db } : {}) }; await saveConfig(a.slug, ep.config); }
      const r = await loadEpisode(ep, [a.width || 540, a.height || 960]); if (a.words || a.script) await saveWords(a.slug, ep.words); return ok(`Built "${a.slug}": ${r.duration.toFixed(2)}s, ${r.words} words, ${r.size.join('x')}. Files: ${r.files.join(', ')}. Next: town_contact_sheet to look at it.`);
    });
  tool('town_episode_load', 'Load an episode from disk (e.g. "library_test", a working model with a built library set, cast and flying camera takes).', { slug: Sx(''), width: Nx('default 540'), height: Nx('default 960') }, ['slug'], async a => { const ep = await readEpisode(a.slug), r = await loadEpisode(ep, [a.width || 540, a.height || 960]); return ok(`Loaded "${a.slug}": ${r.duration.toFixed(2)}s, ${r.words} words, ${r.size.join('x')}. Files: ${r.files.join(', ')}`); });
  tool('town_episode_read', 'Read one episode source file (or list file names when file is omitted).', { slug: Sx(''), file: Sx('file name') }, ['slug'], async a => { const ep = await readEpisode(a.slug); if (!a.file) return ok(Object.entries(ep.files).map(([n, c]) => n + ' (' + c.length + ' chars)').join('\n') + '\nwords: ' + ep.words.length + (ep.words.length ? ` (${ep.words[0].w}@${ep.words[0].t0} … ${ep.words[ep.words.length - 1].w}@${ep.words[ep.words.length - 1].t1})` : '') + '\nconfig: ' + JSON.stringify(ep.config)); if (!(a.file in ep.files)) fail('No file ' + a.file); return ok(ep.files[a.file]); });
  tool('town_episode_edit', 'Replace text in an episode file (old must occur exactly once) and rebuild. Cheaper than resending a whole file.', { slug: Sx(''), file: Sx(''), old: Sx('exact text'), new: Sx('replacement') }, ['slug', 'file', 'old', 'new'], async a => {
    const ep = (S.ep && S.ep.slug === a.slug) ? S.ep : await readEpisode(a.slug); const c = ep.files[a.file]; if (c == null) fail('No file ' + a.file); const n = c.split(a.old).length - 1; if (n !== 1) fail(`old text occurs ${n} times (needs exactly 1)`);
    ep.files[a.file] = c.replace(a.old, () => a.new); await saveSrc(a.slug, a.file, ep.files[a.file]); const r = await loadEpisode(ep, S.size); return ok(`Edited ${a.file} and rebuilt (${r.duration.toFixed(2)}s).`);
  });
  tool('town_screenshot', 'Render single frame(s) of the loaded episode at the preview size and return them as images. times = [seconds...].', { times: { type: 'array', items: { type: 'number' }, description: 'seconds' }, t: Nx('one time'), format: Sx('jpeg (default) or png') }, [], async a => {
    const ts = a.times || [a.t ?? 0]; if (ts.length > 4) fail('max 4 single frames; use town_contact_sheet for more'); const out = [];
    for (const t of ts) { const c = frameAt(t), blob = await new Promise(r => c.toBlob(r, a.format === 'png' ? 'image/png' : 'image/jpeg', 0.9)); out.push({ type: 'image', data: await b64(blob), mimeType: blob.type }); } mirror(); return ok('frames at ' + ts.join(', ') + 's', ...out);
  });
  tool('town_contact_sheet', 'WATCH the loaded episode: renders frames at the fps YOU choose (e.g. 2 = a frame every 0.5 s; 8 for fast motion) into one labelled sheet image. Optionally narrow start/end or give explicit times. Use after every change.', { fps: Nx('frames per second to sample, default 2'), start: Nx('seconds'), end: Nx('seconds'), times: { type: 'array', items: { type: 'number' } }, columns: Nx('default 6'), cell_width: Nx('px per frame, default 270'), format: Sx('jpeg (default) or png'), labels: Bx('timestamp labels, default true') }, [], async a => {
    const w = win(), ts = cap(times(a, w.DURATION, 2)), sh = await makeSheet(ts, async t => frameAt(t), { columns: a.columns, cellW: a.cell_width || 270, fmt: a.format, labels: a.labels !== false, aspect: S.size[1] / S.size[0] }); mirror();
    return ok(`Contact sheet: ${ts.length} frames (${ts[0]}s → ${ts[ts.length - 1]}s), episode duration ${w.DURATION.toFixed(2)}s.`, img(sh));
  });
  tool('town_eval', 'Escape hatch: run JavaScript INSIDE the town engine scope (sees scene, TOWN, ACTORS, SHOTS, WORDS, GRADE, TIME, setTime, key, makeR6, …). Wrap with return. Example: return Object.keys(TOWN.shots)', { code: Sx('function body; may use await') }, ['code'], async a => {
    const w = win(); const r = await w.__scope('(async()=>{' + a.code + '\n})()'); return ok(typeof r === 'string' ? r : JSON.stringify(r, (k, v) => typeof v === 'function' ? undefined : v, 1));
  });
  tool('town_audio_info', 'Which voice / music the episode will use, and the audio files on disk. Voice goes in town/episodes/<slug>/voice/voice.mp3 (or .wav); the user can drop the ElevenLabs file there, or you can save it with town_audio_save.', { slug: Sx('episode (default loaded one)') }, [], async a => { const L = await api.list(), slug = a.slug || (S.ep && S.ep.slug), e = L.episodes.find(x => x.slug === slug); return ok(JSON.stringify({ episode: slug, voice_files: e ? e.voice : [], config: S.ep && S.ep.slug === slug ? S.ep.config : null, music: L.music, loose_audio: L.audio }, null, 1)); });
  tool('town_audio_save', 'Save an audio file (base64 or a CORS-enabled https URL) as the episode voice: town/episodes/<slug>/voice/voice.<ext>. Use only if the user cannot copy the file in themselves.', { slug: Sx(''), url: Sx('https or data: URL'), ext: Sx('mp3 or wav, default mp3') }, ['slug', 'url'], async a => {
    const r = await fetch(a.url); if (!r.ok) fail('download failed ' + r.status); const ext = (a.ext || 'mp3').replace(/\W/g, ''); await api.put(`town/episodes/${a.slug}/voice/voice.${ext}`, await r.blob()); if (S.ep && S.ep.slug === a.slug) S.ep = await readEpisode(a.slug).then(e => ({ ...e, files: S.ep.files, words: S.ep.words })); return ok('Saved voice.' + ext);
  });
  tool('town_align_words', 'Time the narration words to the REAL voice file (speech-energy alignment, no ElevenLabs timestamps needed). Pass the exact script text. Saves words.json and rebuilds, so every cut follows the voice. Check the result with town_contact_sheet.', { slug: Sx('episode (default loaded)'), script: Sx('exact narration text'), }, ['script'], async a => {
    const slug = a.slug || (S.ep && S.ep.slug) || fail('Load an episode first'), ep = (S.ep && S.ep.slug === slug) ? S.ep : await readEpisode(slug);
    const L = await api.list(), e = L.episodes.find(x => x.slug === slug), vf = e && e.voice.map(f => f.name).find(n => /^voice\.(mp3|wav|m4a|ogg)$/i.test(n)); if (!vf) fail(`No voice file. Put the ElevenLabs audio at town/episodes/${slug}/voice/voice.mp3 (or voice.wav).`);
    const ab = await decode(`/town/episodes/${slug}/voice/${vf}`), r = alignWords(a.script.replace(/\[[^\]]*\]/g, ''), ab); const prev = ep.words; ep.words = r.words; let lr; try { lr = await loadEpisode({ ...ep, voice: e.voice }, S.size); } catch (er) { ep.words = prev; throw er; } await saveWords(slug, r.words);
    return ok(`Aligned ${r.words.length} words to ${vf} (${ab.duration.toFixed(2)}s audio, speech ${r.speech[0].toFixed(2)}–${r.speech[1].toFixed(2)}s, ${r.segments} phrases). Episode now ${lr.duration.toFixed(2)}s. First/last: ${r.words[0].w}@${r.words[0].t0}, ${r.words[r.words.length - 1].w}@${r.words[r.words.length - 1].t1}`);
  });
  tool('town_render_video', 'FAST FINAL RENDER on the user\'s GPU (frame-accurate, faster than real time, H.264 MP4 with voice+music if present). Returns immediately; poll town_render_status. 1080x1920@30 is the default final. The tab must stay open (can be in the background).', { name: Sx('file name without .mp4'), width: Nx('default 1080'), height: Nx('default 1920'), fps: Nx('default 30'), start: Nx('seconds'), end: Nx('seconds'), bitrate_mbps: Nx('default 14 (8 below 1 MP)'), audio: Bx('default true') }, [], async a => {
    win(); const W = Math.round((a.width || 1080) / 2) * 2, H = Math.round((a.height || 1920) / 2) * 2; if (!window.VideoEncoder) fail('WebCodecs is not available. Use Chrome or Edge and open the editor via START.bat (http://localhost).');
    const job = startRender({ name: a.name || (S.ep.slug + '_' + new Date().toISOString().slice(11, 16).replace(':', '')), width: W, height: H, fps: a.fps || 30, start: a.start, end: a.end, bitrate_mbps: a.bitrate_mbps, audio: a.audio });
    await sleep(1500); return ok(`Render started: ${job.name}.mp4 at ${W}x${H}. Poll town_render_status (wait_s up to 100).`);
  });
  tool('town_render_status', 'Progress of the town render. wait_s blocks up to that many seconds (max 100) until it finishes.', { wait_s: Nx('') }, [], async a => { const j = S.job, end = Date.now() + Math.min(100, a.wait_s || 0) * 1000; while (j && j.state === 'running' && Date.now() < end) await sleep(500); return ok(jobInfo(S.job)); });
  tool('town_render_cancel', 'Cancel the running town render.', {}, [], async () => { if (S.job) S.job.cancel = true; return ok('cancel requested'); });
  tool('town_watch_video', 'WATCH a rendered mp4 (decoded from the actual file, so it checks the real output incl. captions and grade): returns a labelled frame sheet sampled at the fps you choose. name = file in town/exports (default: latest render).', { name: Sx('file name'), fps: Nx('default 2'), start: Nx(''), end: Nx(''), columns: Nx(''), cell_width: Nx(''), format: Sx('jpeg|png') }, [], async a => {
    const name = a.name || (S.job && S.job.file) || fail('No rendered video yet'), v = await loadVideo(name), ts = cap(times(a, v.duration, 2)), sh = await makeSheet(ts, async t => { await seek(v, t); return v; }, { columns: a.columns, cellW: a.cell_width || 270, fmt: a.format, aspect: v.videoHeight / v.videoWidth });
    return ok(`${name}: ${v.videoWidth}x${v.videoHeight}, ${v.duration.toFixed(2)}s. Sheet of ${ts.length} frames.`, img(sh));
  });
  tool('town_return_video', 'PRESENT the finished video to the user: returns a poster frame + highlight sheet and the play/download link (the mp4 is on the user\'s disk in town/exports and opens at this link). embed:true also attaches the mp4 itself (only if small, <= 6 MB) so a chat that supports video can play it. Put the link in your reply.', { name: Sx('file name (default latest render)'), embed: Bx('attach the mp4 bytes if small'), highlights: Nx('frames in the sheet, default 8') }, [], async a => {
    const name = a.name || (S.job && S.job.file) || fail('No rendered video yet'), v = await loadVideo(name), n = Math.max(2, Math.min(12, a.highlights || 8)), ts = Array.from({ length: n }, (_, i) => +(i * (v.duration - 0.05) / (n - 1)).toFixed(2));
    const sh = await makeSheet(ts, async t => { await seek(v, t); return v; }, { columns: Math.min(4, n), cellW: 300, fmt: 'jpeg', aspect: v.videoHeight / v.videoWidth }), url = location.origin + '/town/exports/' + encodeURIComponent(name);
    const extra = [img(sh)]; let note = '';
    if (a.embed) { const r = await fetch(url), buf = await r.blob(); if (buf.size <= 6 * 1048576) { extra.push({ type: 'resource', resource: { uri: url, mimeType: 'video/mp4', blob: await b64(buf) } }); note = ' mp4 attached.'; } else note = ` (mp4 is ${(buf.size / 1048576).toFixed(1)} MB: too big to attach, use the link)`; }
    return ok(`READY: ${name} (${v.videoWidth}x${v.videoHeight}, ${v.duration.toFixed(1)}s). Play / download: ${url}  (opens on the user's computer; file is in town/exports/${name}).${note}`, ...extra);
  });
  tool('town_delete_export', 'Delete a rendered video from town/exports.', { name: Sx('') }, ['name'], async a => { await api.del('town/exports/' + a.name); return ok('deleted ' + a.name); });

  // ---------------- register ----------------
  function register() {
    const B = window.BlendrMCP; if (!B || !Array.isArray(B.tools)) return false;
    for (const t of T) { const i = B.tools.findIndex(x => x.name === t.name); if (i >= 0) B.tools[i] = t; else B.tools.push(t); } return true;
  }
  window.TownStudio = { tools: T, state: S, api, loadEpisode, readEpisode, frameAt, grab, mixAudio, alignWords, runRender, startRender, showViewport, resizeViewport, mirror, renderShared: drawSharedWorld, setViewportSize, worldRoot, sharedScene, sharedRenderer, sharedCamera, THREE };
  if (!register()) console.warn('Town Studio: BlendrMCP not found, tools not registered');
  const mk = () => { try { buildPanel(); } catch (e) { console.warn(e); } }; if (document.body) mk(); else addEventListener('DOMContentLoaded', mk);
  console.log('Town Studio: ' + T.length + ' tools registered');
})();
