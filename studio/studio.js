// Blendr Studio: one editor, one MCP surface, one set of visible workspaces.
// The world renderer is hosted in the editor viewport; its complete episode source remains editable here.
(function () {
  'use strict';
  const W = window, B = W.BlendrMCP, TS = W.TownStudio;
  if (!B || !Array.isArray(B.tools) || !TS) { console.warn('Blendr Studio unified layer: base editor or world engine missing'); return; }

  const INTERNAL_TOOLS = B.tools; // Keep the full registry private but callable after public MCP tools are collapsed.
  const BRIEF_DEFAULT = /*__BRIEF_DEFAULT__*/{};
  const BK = 'studio-brief/', SK = 'studio/scripts.json';
  const txt = value => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });
  const fail = message => { throw new Error(message); };
  const tl = name => INTERNAL_TOOLS.find(t => t.name === name);
  const add = (name, description, properties, required, fn, ro) => {
    const tool = { name, description, inputSchema: { type: 'object', properties: properties || {}, required: required || [] }, fn, ro: !!ro };
    const i = INTERNAL_TOOLS.findIndex(t => t.name === name); if (i >= 0) INTERNAL_TOOLS[i] = tool; else INTERNAL_TOOLS.push(tool); return tool;
  };
  const Sx = description => ({ type: 'string', description });
  const Nx = description => ({ type: 'number', description });
  const Bx = description => ({ type: 'boolean', description });
  const slugOf = value => String(value || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

  // ---------------------------------------------------------------------------
  // Named AI skill and video rule files. These are read from disk on every MCP
  // connection and can be edited from the AI Rules workspace inside the app.
  // ---------------------------------------------------------------------------
  async function briefNames() {
    let server = [];
    try { const listing = await TS.api.list(); server = (listing.briefs || []).map(f => f.name); } catch (_) {}
    return [...new Set([...Object.keys(BRIEF_DEFAULT), ...server])].filter(n => /^(?!\.)(?!.*\.\.)[\w.-]+\.(md|txt)$/i.test(n)).sort();
  }
  async function briefRead(name) {
    if (!/^(?!\.)(?!.*\.\.)(?!\/)[\w.-]+\.(md|txt)$/i.test(name || '')) fail('Invalid Studio Rules filename.');
    try { return await TS.api.text(BK + name); } catch (e) { return BRIEF_DEFAULT[name] != null ? BRIEF_DEFAULT[name] : ''; }
  }
  async function briefSave(name, value) {
    if (!/^(?!\.)(?!.*\.\.)(?!\/)[\w.-]+\.(md|txt)$/i.test(name || '')) fail('Use a simple .md or .txt filename.');
    await TS.api.put(BK + name, String(value));
  }
  async function briefText() {
    const names = await briefNames();
    let out = 'BLENDR STUDIO AI RULES — freshly loaded for this connection at ' + new Date().toLocaleString() + '.\n';
    out += 'These are the owner-editable skill and video requirements. Read every file below before building anything. They are reread at every new MCP connection.\n';
    for (const name of names) out += '\n===== ' + name + ' =====\n' + (await briefRead(name)).trim() + '\n';
    out += '\n===== AVAILABLE STUDIO ACTIONS =====\n';
    out += actionTools().map(t => '- ' + t.name + '\n  Purpose: ' + t.description + '\n  Inputs: ' + JSON.stringify(t.inputSchema || { type: 'object', properties: {} })).join('\n');
    out += '\n\nThere is one MCP connection and one editor. Call studio_action with an action name and params; do not ask the user to connect to a second engine. The editor routes actions to the active scene automatically.\n';
    return out;
  }
  W.StudioBrief = { text: briefText, names: briefNames, read: briefRead, save: briefSave, defaults: BRIEF_DEFAULT };
  add('studio_brief', 'MANDATORY FIRST CALL on every new connection. Reads every named owner-editable AI skill and video requirement file from studio-brief/. The editor rereads these files fresh on every connection. Do this before any other studio action.', {}, [], async () => {
    const value = await briefText(); B.markBriefed && B.markBriefed(); return txt(value);
  }, true);

  const Studio = { active: null, time: 0, scripts: [], actionNames: [] };
  W.Studio = Studio;
  const townWin = () => TS.state.runtime || null;
  function showEditorViewport() { TS.showViewport(false); }
  function showWorldViewport() { TS.showViewport(true); }
  W.Town = {
    get engine() { return TS; }, get episode() { return TS.state.ep; }, get active() { return Studio.active; },
    async eval(code) {
      const w = townWin(); if (!w || !w.__scope) fail('Load a World scene first from the World workspace.');
      return w.__scope('(async(editor)=>{' + String(code || '') + '\n})(window.__studioApi)');
    },
    async load(slug, width, height) {
      const episode = await TS.readEpisode(slug), result = await TS.loadEpisode(episode, [width || 540, height || 960]);
      Studio.activateTown(slug); return result;
    },
    seek(seconds) {
      const w = townWin(); if (!w || !w.renderAt) return false;
      const t = Math.max(0, Math.min(Number(seconds) || 0, w.DURATION || Number(seconds) || 0));
      Studio.time = t; w.renderAt(t); TS.mirror();
      const range = document.getElementById('worldTime'), readout = document.getElementById('worldTimeLabel');
      if (range) range.value = String(t); if (readout) readout.textContent = t.toFixed(2) + 's';
      return t;
    },
    refreshScripts() { attachTownScripts(); if (townWin() && townWin().renderAt) this.seek(Studio.time); }
  };
  Studio.activateTown = slug => {
    Studio.active = slug || (TS.state.ep && TS.state.ep.slug) || null; showWorldViewport();
    if (Studio.active) attachTownScripts();
    refreshWorldStatus();
  };
  W.addEventListener('blendr-world-loaded', event => {
    Studio.activateTown(event.detail && event.detail.slug);
    refreshWorldUI().catch(e => showWorldMessage(e.message, true));
  });

  const wrap = (name, make) => { const tool = tl(name); if (tool) tool.fn = make(tool.fn, tool); };
  const patch = (name, description, properties) => { const tool = tl(name); if (!tool) return; if (description) tool.description = description; if (properties) Object.assign(tool.inputSchema.properties, properties); };
  const fps = () => +(document.querySelector('#fps') || {}).value || 24;

  // Unified scene flow: all of these verbs address one active editor scene.
  wrap('list_scenes', original => async args => {
    const result = await original(args); let extra = '';
    try { const listing = await TS.api.list(); extra = '\n\nWORLD SCENES: ' + (listing.episodes.map(e => 'world:' + e.slug).join(', ') || 'none'); } catch (_) {}
    if (result.content && result.content[0]) result.content[0].text += extra + '\nActive workspace: ' + (Studio.active ? 'World (' + Studio.active + ')' : '3D Editor');
    return result;
  });
  wrap('switch_scene', original => async args => {
    const name = String(args.scene == null ? '' : args.scene);
    if (name.startsWith('town:') || name.startsWith('world:')) {
      const slug = name.slice(name.indexOf(':') + 1), result = await W.Town.load(slug);
      return txt('World scene "' + slug + '" is now open in the editor viewport (' + result.duration.toFixed(2) + 's). Use the same editor connection for source, JS, screenshots and rendering.');
    }
    const result = await original(args); Studio.active = null; showEditorViewport(); refreshWorldStatus(); return result;
  });
  wrap('new_scene', original => async args => {
    if (args.kind !== 'town' && args.kind !== 'world') { const result = await original(args); Studio.active = null; showEditorViewport(); return result; }
    const slug = slugOf(args.name) || fail('Give this World scene a name (letters, numbers, hyphens or underscores).');
    const listing = await TS.api.list();
    if (!listing.episodes.some(e => e.slug === slug)) {
      const starter = args.from || 'library_test', source = await TS.readEpisode(starter).catch(() => fail('Starter scene "' + starter + '" was not found.'));
      for (const [filename, code] of Object.entries(source.files)) await TS.api.put('town/episodes/' + slug + '/src/' + filename, code);
      await TS.api.put('town/episodes/' + slug + '/voice/words.json', JSON.stringify(source.words || []));
      await TS.api.put('town/episodes/' + slug + '/config.json', JSON.stringify(source.config || {}, null, 2));
    }
    const result = await W.Town.load(slug);
    return txt('Created/opened World scene "' + slug + '" (' + result.duration.toFixed(2) + 's). Its preview is in the editor viewport and its source is editable in the World workspace.');
  });
  wrap('screenshot', original => async args => {
    if (!Studio.active) return original(args);
    const rate = fps(), times = args.times || (args.frames ? args.frames.map(frame => +(frame / rate).toFixed(3)) : args.frame != null ? [+(args.frame / rate).toFixed(3)] : [0]);
    return times.length > 1 ? tl('town_contact_sheet').fn({ times, columns: args.columns }) : tl('town_screenshot').fn({ times });
  });
  wrap('render_start', original => async args => {
    if (!Studio.active) return original(args);
    const size = String(args.resolution || '').match(/^(\d+)x(\d+)$/);
    return tl('town_render_video').fn({ name: args.name || Studio.active, width: args.width || (size && +size[1]) || 1080, height: args.height || (size && +size[2]) || 1920, fps: args.fps || 30, start: args.start, end: args.end, audio: args.audio });
  });
  wrap('render_status', original => async args => Studio.active ? tl('town_render_status').fn(args) : original(args));
  wrap('run_js', original => async args => {
    if (!Studio.active) return original(args);
    const result = await W.Town.eval(args.code || '');
    let printable; try { printable = JSON.parse(JSON.stringify(result, (key, value) => typeof value === 'function' ? undefined : value)); } catch (_) { printable = String(result); }
    W.Town.refreshScripts(); return txt({ scene: 'world:' + Studio.active, result: printable });
  });
  wrap('editor_status', original => async args => {
    const result = await original(args);
    if (result.content && result.content[0]) result.content[0].text = 'BLENDR STUDIO — single MCP, unified workspaces. Active scene: ' + (Studio.active ? 'world:' + Studio.active : '3D editor') + '. Saved JS animation scripts: ' + Studio.scripts.length + '.\n' + result.content[0].text;
    return result;
  });
  patch('new_scene', 'Create a scene in the one editor. kind="editor" creates a general 3D scene; kind="world" creates a Roblox-style World scene inside the same editor and viewport.', { kind: Sx('editor (default) or world'), from: Sx('Optional World starter episode, default library_test') });
  patch('switch_scene', 'Switch the one editor to a scene by name/index, or to a World scene with "world:<slug>". This never changes MCP connections.');
  patch('screenshot', 'Capture a still or contact sheet from the active scene. In a World scene, pass times (seconds) or frames and the editor routes capture to the World renderer.', { times: { type: 'array', items: { type: 'number' }, description: 'World scene times in seconds' } });
  patch('render_start', 'Start rendering in the active scene. The same action routes to the standard editor renderer or the World MP4 renderer depending on the active scene.', { name: Sx('Optional output name for World render'), width: Nx('World output width, default 1080'), height: Nx('World output height, default 1920'), audio: Bx('Include World voice and music'), bitrate_mbps: Nx('World output bitrate') });
  patch('render_status', 'Read the render state for the active scene. In World scenes, wait_s can wait briefly for progress.', { wait_s: Nx('Optional seconds to wait for World render status') });
  patch('run_js', 'Run async JavaScript in the active editor scene. In either workspace, scene and THREE address the shared live renderer/scene. In World scenes, scene.add() adds to the World episode group; editor.scene is the full editor THREE.Scene. The editor object exposes add(type), addKey/addKeyframe, actorKey, go, select, find, mesh, Kit, Scenes, renderer, camera, orbit, transformControls and composer. World scope also exposes ACTORS, TOWN, SHOTS, TIME, setTime, makeR6, castR6, camera helpers, props, materials, captions and episode functions. The script can animate, build, inspect or modify the shared scene.');

  // ---------------------------------------------------------------------------
  // Per-frame JavaScript animation runs against one shared Three.js scene and renderer.
  // World scripts are evaluated in the same scene graph as editor objects.
  // ---------------------------------------------------------------------------
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = k => { k = clamp(k); return k * k * (3 - 2 * k); };
  const hash = n => { const value = Math.sin(n * 127.1 + 311.7) * 43758.5453; return value - Math.floor(value); };
  const noise = x => { const i = Math.floor(x), f = x - i; return lerp(hash(i), hash(i + 1), smooth(f)) * 2 - 1; };
  const EASE = {
    in: k => k * k,
    out: k => 1 - (1 - k) * (1 - k),
    inOut: smooth,
    bounce: k => { const n = 7.5625, d = 2.75; return k < 1 / d ? n * k * k : k < 2 / d ? n * (k -= 1.5 / d) * k + 0.75 : k < 2.5 / d ? n * (k -= 2.25 / d) * k + 0.9375 : n * (k -= 2.625 / d) * k + 0.984375; }
  };
  const sceneName = () => { try { return W.Scenes.list[W.Scenes.active].name; } catch (_) { return ''; } };
  function compile(code) { return new Function('f', 't', 'dt', 'api', 'S', code); }
  function mkApi(f, rate) { return { f, fps: rate, t: f / rate, THREE: W.THREE, scene: W.__studioApi.scene, obj: name => W.__studioApi.find(name), clamp, lerp, smooth, noise, hash, ease: EASE, rand: hash, range: (a, b, value) => clamp((value - a) / (b - a)) }; }
  let lastF = -1;
  W.__studioFrame = frame => {
    const rate = fps(), activeName = sceneName(), dt = lastF >= 0 && frame >= lastF ? (frame - lastF) / rate : 0;
    if (frame < lastF) Studio.scripts.forEach(script => { script.S = {}; }); lastF = frame;
    for (const script of Studio.scripts) {
      if (!script.on || (script.scene && script.scene !== '*' && script.scene !== activeName) || (script.scene || '').startsWith('world:')) continue;
      try { if (!script.fn) script.fn = compile(script.code); script.fn(frame, frame / rate, dt, mkApi(frame, rate), script.S || (script.S = {})); }
      catch (error) { script.errs = (script.errs || 0) + 1; script.last = String(error.message || error); if (script.errs >= 3) { script.on = false; script.last += ' (disabled after 3 errors)'; } }
    }
  };

  function attachTownScripts() {
    const w = townWin(); if (!w || !w.renderAt || !w.__scope) return;
    if (w.__blendrWrappedRenderAt) return;
    const original = w.renderAt.bind(w); let lastTime = -1;
    w.renderAt = function (seconds) {
      original(seconds);
      const rate = 30, frame = Math.round(seconds * rate), dt = lastTime >= 0 && seconds >= lastTime ? seconds - lastTime : 0;
      if (seconds < lastTime) Studio.scripts.forEach(script => { script.townState = {}; }); lastTime = seconds;
      let changed = false;
      const api = w.__scope('({THREE, scene, editor:window.__studioApi, worldRoot, ACTORS, TOWN, SHOTS, TIME, GRADE, makeR6, castR6, key, setTime, enrichMaterials, richMat, obj:(name)=>{let found=null;scene.traverse(o=>{if(o.name===name)found=o});return found}, clamp, lerp, smooth, hash})');
      for (const script of Studio.scripts) {
        if (!script.on) continue;
        const matchAny = !script.scene || script.scene === '*';
        const matchCurrent = script.scene === 'world:' + Studio.active || script.scene === Studio.active || script.scene === 'town:' + Studio.active;
        if (!matchAny && !matchCurrent) continue;
        try {
          if (!script.townFn || script.townWindow !== w) {
            script.townFn = w.__scope('(function(f,t,dt,api,S,editor){\n' + script.code + '\n})');
            script.townWindow = w;
          }
          script.townFn(frame, seconds, dt, api, script.townState || (script.townState = {}), W.__studioApi); changed = true;
          script.errs = 0; script.last = null;
        } catch (error) {
          script.errs = (script.errs || 0) + 1; script.last = String(error.message || error);
          if (script.errs >= 3) { script.on = false; script.last += ' (disabled after 3 errors)'; }
        }
      }
      if (changed) { try { w.__scope('renderPost(null)'); } catch (_) {} }
      Studio.time = seconds;
      return seconds;
    };
    w.__blendrWrappedRenderAt = true;
  }
  async function saveScripts() {
    try { await TS.api.put(SK, JSON.stringify(Studio.scripts.map(({ name, code, scene, on }) => ({ name, code, scene, on })), null, 2)); }
    catch (error) { say('Could not save animation scripts: ' + error.message); }
  }
  async function loadScripts() {
    try { const list = JSON.parse(await TS.api.text(SK)); Studio.scripts.length = 0; list.forEach(script => Studio.scripts.push({ ...script, S: {}, townState: {}, errs: 0 })); }
    catch (_) {}
  }
  const goNow = () => { try { if (typeof go === 'function' && typeof frame !== 'undefined' && !Studio.active) go(frame); else if (Studio.active) W.Town.refreshScripts(); } catch (_) {} };
  add('script_add', 'Add or replace a named JavaScript animation script. It runs on every frame in preview, screenshots and renders in the unified editor scene graph. Signature: function(f,t,dt,api,S). `f` is frame, `t` seconds, `dt` delta seconds, `api` contains scene/THREE/obj and math helpers; World scripts additionally have direct lexical access to the full World engine API. Use pure frame/time-based animation so scrubbing and rendering match. Example: `const actor=api.ACTORS[0]; actor.root.position.y=0.2+Math.sin(t*3)*0.2;`. Saved in studio/scripts.json.',
    { name: Sx('Script name'), code: Sx('JavaScript function body'), scene: Sx('Scene name, world:<slug>, <slug>, or * for all scenes'), enabled: Bx('Default true') }, ['name', 'code'],
    async args => {
      try { compile(args.code); } catch (error) { fail('Syntax error: ' + error.message); }
      const i = Studio.scripts.findIndex(script => script.name === args.name);
      const script = { name: args.name, code: args.code, scene: args.scene || '*', on: args.enabled !== false, S: {}, townState: {}, errs: 0, townFn: null, townWindow: null };
      if (i >= 0) Studio.scripts[i] = script; else Studio.scripts.push(script);
      await saveScripts(); goNow(); return txt('Animation script "' + args.name + '" ' + (i >= 0 ? 'replaced' : 'added') + '. It now runs against the unified editor scene graph.');
    });
  add('script_list', 'List saved JavaScript animation scripts, target scenes, enabled state and errors.', {}, [], async () => txt(Studio.scripts.map(script => ({ name: script.name, scene: script.scene, enabled: script.on, errors: script.errs || 0, last_error: script.last || null, chars: script.code.length }))), true);
  add('script_remove', 'Remove a JavaScript animation script by name, or all scripts with name="*".', { name: Sx('Script name or *') }, ['name'], async args => {
    const before = Studio.scripts.length;
    for (let i = Studio.scripts.length - 1; i >= 0; i--) if (args.name === '*' || Studio.scripts[i].name === args.name) Studio.scripts.splice(i, 1);
    await saveScripts(); goNow(); return txt('Removed ' + (before - Studio.scripts.length) + ' animation script(s).');
  });
  add('script_toggle', 'Enable or disable a JavaScript animation script by name.', { name: Sx('Script name'), enabled: Bx('Whether it should run') }, ['name', 'enabled'], async args => {
    const script = Studio.scripts.find(s => s.name === args.name) || fail('No script named ' + args.name);
    script.on = !!args.enabled; script.errs = 0; script.last = null; await saveScripts(); goNow(); return txt(args.name + ' ' + (script.on ? 'enabled' : 'disabled'));
  });
  wrap('script_add', original => async args => { const result = await original(args); if (Studio.active) W.Town.refreshScripts(); return result; });
  wrap('script_remove', original => async args => { const result = await original(args); if (Studio.active) W.Town.refreshScripts(); return result; });
  wrap('script_toggle', original => async args => { const result = await original(args); if (Studio.active) W.Town.refreshScripts(); return result; });

  // ---------------------------------------------------------------------------
  // Visible World workspace. It edits the same episode files the AI edits and
  // calls the same registered editor actions; it is not a second app/popover.
  // ---------------------------------------------------------------------------
  let worldPanel, worldMessage, worldSourceCache = null, worldPlayFrame = 0, worldPlayLast = 0, worldPlayOn = false;
  function showWorldMessage(message, isError) {
    if (!worldMessage) return; worldMessage.textContent = message || '';
    worldMessage.style.color = isError ? '#ff9b9b' : '#9fb0c8';
  }
  function refreshWorldStatus() {
    const label = document.getElementById('worldActive'); if (label) label.textContent = Studio.active ? 'Active World scene: ' + Studio.active : 'No World scene active — the standard 3D editor remains available.';
    const renderLabel = document.getElementById('worldRenderStatus');
    if (renderLabel && TS.state.job) {
      const job = TS.state.job;
      renderLabel.textContent = job.state === 'running' ? 'Rendering: ' + job.phase + ' · ' + job.frame + '/' + job.total + ' frames' : job.state === 'done' ? 'Finished: ' + job.file + ' · ' + job.mb + ' MB' : job.state === 'error' ? 'Render error: ' + job.error : 'Render: ' + job.state;
    }
  }
  async function refreshWorldUI() {
    if (!worldPanel) return;
    const listing = await TS.api.list(), sceneSelect = worldPanel.querySelector('#worldSceneSelect');
    if (sceneSelect) {
      const current = Studio.active || sceneSelect.value;
      sceneSelect.innerHTML = '';
      listing.episodes.forEach(ep => { const option = document.createElement('option'); option.value = ep.slug; option.textContent = ep.slug; sceneSelect.append(option); });
      if (current && listing.episodes.some(ep => ep.slug === current)) sceneSelect.value = current;
    }
    const musicSelect = worldPanel.querySelector('#worldMusic');
    if (musicSelect) {
      const current = musicSelect.value; musicSelect.innerHTML = '<option value="">Use default music bed</option><option value="none">No music</option>';
      listing.music.forEach(file => { const option = document.createElement('option'); option.value = 'town/music/' + file.name; option.textContent = file.name; musicSelect.append(option); });
      if ([...musicSelect.options].some(option => option.value === current)) musicSelect.value = current;
    }
    const exports = worldPanel.querySelector('#worldExports');
    if (exports) exports.textContent = listing.exports.length ? listing.exports.map(file => file.name + ' · ' + (file.size / 1048576).toFixed(1) + ' MB').join('\n') : 'No exported videos yet.';
    const exportSelect = worldPanel.querySelector('#worldExportSelect');
    if (exportSelect) { const previous = exportSelect.value; exportSelect.innerHTML = ''; listing.exports.forEach(file => { const option = document.createElement('option'); option.value = file.name; option.textContent = file.name; exportSelect.append(option); }); if ([...exportSelect.options].some(option => option.value === previous)) exportSelect.value = previous; }
    const loaded = Studio.active && listing.episodes.find(ep => ep.slug === Studio.active);
    const duration = (townWin() && townWin().DURATION) || 0;
    const timeRange = worldPanel.querySelector('#worldTime'); if (timeRange) { timeRange.max = String(duration || 1); timeRange.value = String(Math.min(Studio.time, duration || 0)); }
    const timeLabel = worldPanel.querySelector('#worldTimeLabel'); if (timeLabel) timeLabel.textContent = Studio.time.toFixed(2) + 's';
    const renderStatus = worldPanel.querySelector('#worldRenderStatus'); if (renderStatus) renderStatus.textContent = TS.state.job ? (TS.state.job.state === 'running' ? 'Rendering: ' + TS.state.job.phase + ' · ' + TS.state.job.frame + '/' + TS.state.job.total + ' frames' : TS.state.job.state === 'done' ? 'Finished: ' + TS.state.job.file + ' · ' + TS.state.job.mb + ' MB' : TS.state.job.state === 'error' ? 'Render error: ' + TS.state.job.error : TS.state.job.state) : 'No render started.';
    if (loaded) await loadWorldSourceFiles();
    await refreshWorldScripts();
    const outfitSelect = worldPanel.querySelector('#worldOutfit');
    if (outfitSelect && Studio.active) {
      try {
        const outfits = await W.Town.eval('return Object.keys(R6.outfits).sort()');
        const previous = outfitSelect.value; outfitSelect.innerHTML = '<option value="">Default clothes</option>';
        (Array.isArray(outfits) ? outfits : []).forEach(name => { const option = document.createElement('option'); option.value = name; option.textContent = name; outfitSelect.append(option); });
        if ([...outfitSelect.options].some(option => option.value === previous)) outfitSelect.value = previous;
      } catch (_) {}
    }
    refreshWorldStatus();
  }
  async function loadWorldSourceFiles() {
    if (!Studio.active || !worldPanel) return;
    const episode = TS.state.ep && TS.state.ep.slug === Studio.active ? TS.state.ep : await TS.readEpisode(Studio.active);
    worldSourceCache = episode;
    const select = worldPanel.querySelector('#worldSourceFile'), textarea = worldPanel.querySelector('#worldSourceCode');
    if (!select || !textarea) return;
    const previous = select.value, names = Object.keys(episode.files).sort();
    select.innerHTML = '';
    names.forEach(name => { const option = document.createElement('option'); option.value = name; option.textContent = name; select.append(option); });
    if (!names.length) return;
    select.value = names.includes(previous) ? previous : (names.includes('70_shots.js') ? '70_shots.js' : names[0]);
    textarea.value = episode.files[select.value] || '';
    const info = worldPanel.querySelector('#worldSourceInfo'); if (info) info.textContent = 'Editing town/episodes/' + Studio.active + '/src/' + select.value;
  }
  async function saveWorldSource() {
    if (!Studio.active) fail('Load a World scene first.');
    const select = worldPanel.querySelector('#worldSourceFile'), textarea = worldPanel.querySelector('#worldSourceCode'), filename = select.value;
    if (!/^[A-Za-z0-9_.-]+\.js$/.test(filename)) fail('Source file names must end in .js and contain only letters, numbers, dots, underscores or hyphens.');
    const code = textarea.value, path = 'town/episodes/' + Studio.active + '/src/' + filename;
    await TS.api.put(path, code);
    if (!worldSourceCache) worldSourceCache = await TS.readEpisode(Studio.active);
    worldSourceCache.files[filename] = code;
    const result = await TS.loadEpisode(worldSourceCache, TS.state.size || [540, 960]);
    Studio.activateTown(Studio.active); showWorldMessage('Saved and rebuilt ' + filename + ' · ' + result.duration.toFixed(2) + 's.');
    await refreshWorldUI();
  }
  async function createWorldAvatar() {
    if (!Studio.active) fail('Load a World scene first.');
    const get = id => worldPanel.querySelector('#' + id), gender = get('worldGender').value;
    const outfit = get('worldOutfit').value, hair = get('worldHair').value.trim() || (gender === 'female' ? 'long' : 'messy');
    const face = get('worldFace').value.trim() || 'smile', name = get('worldAvatarName').value.trim() || (gender === 'female' ? 'Character' : 'Character');
    const x = Number(get('worldAvatarX').value) || 0, z = Number(get('worldAvatarZ').value) || 0;
    const spec = { gender, hair, face }; if (outfit) spec.outfit = outfit;
    const varName = 'blendr_ui_actor_' + slugOf(name + '_' + Date.now().toString(36)).replace(/-/g, '_');
    const snippet = '\n// Added in the Blendr World workspace.\nconst ' + varName + ' = makeR6(' + JSON.stringify(spec) + ');\n' + varName + '.root.name = ' + JSON.stringify(name) + ';\n' + varName + '.root.position.set(' + x.toFixed(3) + ', 0, ' + z.toFixed(3) + ');\n';
    const filename = '75_ui_cast.js', existing = worldSourceCache && worldSourceCache.files[filename] || '';
    await TS.api.put('town/episodes/' + Studio.active + '/src/' + filename, existing + snippet);
    worldSourceCache = await TS.readEpisode(Studio.active);
    const result = await TS.loadEpisode(worldSourceCache, TS.state.size || [540, 960]);
    Studio.activateTown(Studio.active); showWorldMessage('Added ' + name + ' (' + gender + ') to the scene and saved it in ' + filename + '.');
    await refreshWorldUI();
  }
  async function saveWorldNarration() {
    if (!Studio.active) fail('Load a World scene first.');
    const script = worldPanel.querySelector('#worldNarration').value.trim(); if (!script) fail('Enter the narration first.');
    const result = await B.call('town_episode_set', { slug: Studio.active, script });
    const message = result.content && result.content[0] ? result.content[0].text : 'Narration saved.';
    showWorldMessage(message); await refreshWorldUI();
  }
  async function saveWorldMusic() {
    if (!Studio.active) fail('Load a World scene first.');
    const choice = worldPanel.querySelector('#worldMusic').value;
    const current = TS.state.ep && TS.state.ep.slug === Studio.active ? TS.state.ep : await TS.readEpisode(Studio.active);
    current.config = { ...(current.config || {}), music: choice === 'none' ? false : choice || undefined };
    if (!choice) delete current.config.music;
    await TS.api.put('town/episodes/' + Studio.active + '/config.json', JSON.stringify(current.config, null, 2));
    TS.state.ep = current; showWorldMessage(choice === 'none' ? 'Music disabled for this scene.' : 'Music setting saved.');
  }
  async function uploadWorldVoice(file) {
    if (!Studio.active) fail('Load a World scene first.'); if (!file) return;
    const ext = (file.name.split('.').pop() || 'mp3').toLowerCase();
    if (!['mp3', 'wav', 'm4a', 'ogg'].includes(ext)) fail('Use MP3, WAV, M4A or OGG audio.');
    await TS.api.put('town/episodes/' + Studio.active + '/voice/voice.' + ext, file);
    showWorldMessage('Voice file uploaded: ' + file.name + '. Use Align voice to match the narration words.');
  }
  async function alignWorldVoice() {
    if (!Studio.active) fail('Load a World scene first.');
    const script = worldPanel.querySelector('#worldNarration').value.trim(); if (!script) fail('Enter the exact narration text first.');
    const result = await B.call('town_align_words', { slug: Studio.active, script });
    showWorldMessage(result.content && result.content[0] ? result.content[0].text : 'Voice alignment complete.'); await refreshWorldUI();
  }
  async function previewWorldMood() {
    if (!Studio.active) fail('Load a World scene first.');
    const mood = worldPanel.querySelector('#worldMood').value;
    await W.Town.eval('setTime(' + JSON.stringify(mood) + '); renderPost(null);');
    showWorldMessage('Previewed mood: ' + mood + '. To make this permanent for a shot, edit its time field in 70_shots.js.');
  }
  async function inspectWorldCatalog() {
    const result = await B.call('town_catalog', {});
    const content = result.content && result.content[0] ? result.content[0].text : JSON.stringify(result);
    const display = worldPanel.querySelector('#worldCatalogText'); if (display) display.textContent = content;
    showWorldMessage('Loaded the available World engine catalog.');
  }
  async function inspectWorldAudio() {
    const result = await B.call('town_audio_info', { slug: Studio.active || undefined });
    const display = worldPanel.querySelector('#worldAudioOutput');
    if (display) display.textContent = result.content && result.content[0] ? result.content[0].text : JSON.stringify(result, null, 2);
    showWorldMessage('Loaded audio settings and available files.');
  }
  async function runWorldConsole() {
    if (!Studio.active) fail('Load a World scene first.');
    const code = worldPanel.querySelector('#worldConsoleCode').value;
    const result = await W.Town.eval(code);
    let value; try { value = JSON.stringify(result, (key, item) => typeof item === 'function' ? undefined : item, 2); } catch (_) { value = String(result); }
    worldPanel.querySelector('#worldConsoleOutput').textContent = value === undefined ? String(result) : value;
    showWorldMessage('Executed JavaScript inside World scene ' + Studio.active + '.');
    TS.mirror();
  }
  async function saveWorldScript() {
    if (!Studio.active) fail('Load a World scene first.');
    const name = worldPanel.querySelector('#worldScriptName').value.trim();
    const code = worldPanel.querySelector('#worldScriptCode').value;
    if (!name) fail('Give the animation script a name.');
    if (!code.trim()) fail('Enter JavaScript for the animation script.');
    const result = await B.call('script_add', { name, code, scene: 'world:' + Studio.active, enabled: true });
    showWorldMessage(result.content && result.content[0] ? result.content[0].text : 'Animation script saved.');
    await refreshWorldScripts();
  }
  async function refreshWorldScripts() {
    if (!worldPanel) return;
    const display = worldPanel.querySelector('#worldScriptList'); if (!display) return;
    const result = await B.call('script_list', {});
    let scripts = [];
    try { scripts = JSON.parse(result.content[0].text); } catch (_) {}
    display.replaceChildren();
    if (!scripts.length) { display.textContent = 'No saved scripts yet.'; return; }
    scripts.forEach(script => {
      const row = document.createElement('div'); row.className = 'world-script-row';
      const info = document.createElement('span'); info.textContent = script.name + ' · ' + script.scene + ' · ' + (script.enabled ? 'enabled' : 'disabled') + (script.last_error ? ' · error: ' + script.last_error : '');
      const toggle = document.createElement('button'); toggle.textContent = script.enabled ? 'Disable' : 'Enable'; toggle.addEventListener('click', async () => { try { await B.call('script_toggle', { name: script.name, enabled: !script.enabled }); await refreshWorldScripts(); } catch (error) { showWorldMessage(error.message, true); } });
      const remove = document.createElement('button'); remove.textContent = 'Remove'; remove.addEventListener('click', async () => { try { await B.call('script_remove', { name: script.name }); await refreshWorldScripts(); } catch (error) { showWorldMessage(error.message, true); } });
      row.append(info, toggle, remove); display.append(row);
    });
  }
  function displayReviewResult(container, result) {
    container.replaceChildren();
    (result && result.content || []).forEach(item => {
      if (item.type === 'image' && item.data) {
        const image = document.createElement('img'); image.alt = 'Rendered review frame sheet'; image.src = 'data:' + (item.mimeType || 'image/jpeg') + ';base64,' + item.data; image.style.cssText = 'display:block;width:100%;height:auto;margin:8px 0;border-radius:6px'; container.append(image);
      } else if (item.type === 'text') {
        const pre = document.createElement('pre'); pre.textContent = item.text || ''; pre.style.cssText = 'white-space:pre-wrap;margin:6px 0'; container.append(pre);
        const url = String(item.text || '').match(/https?:\/\/[^\s)]+/);
        if (url) { const link = document.createElement('a'); link.href = url[0]; link.target = '_blank'; link.rel = 'noopener'; link.textContent = 'Open / download this MP4'; container.append(link); }
      } else if (item.type === 'resource' && item.resource && item.resource.uri) {
        const link = document.createElement('a'); link.href = item.resource.uri; link.target = '_blank'; link.rel = 'noopener'; link.textContent = 'Open returned video resource'; container.append(link);
      }
    });
    if (!container.childNodes.length) container.textContent = 'No review output returned.';
  }
  async function reviewWorldScene() {
    if (!Studio.active) fail('Load a World scene first.');
    const rate = Math.max(1, Math.min(30, Number(worldPanel.querySelector('#worldReviewFps').value) || 2));
    const result = await B.call('town_contact_sheet', { fps: rate });
    const output = worldPanel.querySelector('#worldReviewOutput'); if (output) displayReviewResult(output, result);
    showWorldMessage('Generated a review contact sheet at ' + rate + ' fps.');
  }
  async function reviewWorldVideo() {
    const name = worldPanel.querySelector('#worldExportSelect').value; if (!name) fail('There is no rendered video to review yet.');
    const rate = Math.max(1, Math.min(30, Number(worldPanel.querySelector('#worldReviewFps').value) || 2));
    const result = await B.call('town_watch_video', { name, fps: rate });
    const output = worldPanel.querySelector('#worldReviewOutput'); if (output) displayReviewResult(output, result);
    showWorldMessage('Reviewed the actual rendered MP4: ' + name);
  }
  async function presentWorldVideo() {
    const name = worldPanel.querySelector('#worldExportSelect').value; if (!name) fail('There is no rendered video to present yet.');
    const result = await B.call('town_return_video', { name });
    const output = worldPanel.querySelector('#worldReviewOutput'); if (output) displayReviewResult(output, result);
    showWorldMessage('Prepared the video poster and local playback link for ' + name + '.');
  }
  async function cancelWorldRender() {
    const result = await B.call('town_render_cancel', {});
    showWorldMessage(result.content && result.content[0] ? result.content[0].text : 'Render cancellation requested.');
  }
  async function deleteWorldExport() {
    const name = worldPanel.querySelector('#worldExportSelect').value; if (!name) fail('Choose a rendered video first.');
    if (!confirm('Delete the rendered video "' + name + '"?')) return;
    await B.call('town_delete_export', { name }); showWorldMessage('Deleted ' + name + '.'); await refreshWorldUI();
  }
  async function startWorldRender() {
    if (!Studio.active) fail('Load a World scene first.');
    const resolution = worldPanel.querySelector('#worldResolution').value.split('x').map(Number);
    const name = worldPanel.querySelector('#worldRenderName').value.trim() || Studio.active;
    const rate = Math.max(1, Number(worldPanel.querySelector('#worldRenderFps').value) || 30);
    const bitrate = Math.max(1, Number(worldPanel.querySelector('#worldBitrate').value) || 14);
    const result = await B.call('town_render_video', { name, width: resolution[0], height: resolution[1], fps: rate, bitrate_mbps: bitrate });
    showWorldMessage(result.content && result.content[0] ? result.content[0].text : 'Render started.'); refreshWorldStatus();
  }
  async function pollWorldRender() {
    const result = await B.call('town_render_status', { wait_s: 1 });
    const message = result.content && result.content[0] ? result.content[0].text : JSON.stringify(result);
    const status = worldPanel.querySelector('#worldRenderStatus'); if (status) status.textContent = message;
    await refreshWorldUI();
  }
  function worldButtonAction(action) {
    return async event => {
      const button = event.currentTarget; if (button) button.disabled = true;
      try { await action(); } catch (error) { showWorldMessage(error.message || String(error), true); }
      finally { if (button) button.disabled = false; refreshWorldStatus(); }
    };
  }
  function buildWorldUI() {
    worldPanel = document.getElementById('worldPanel'); if (!worldPanel || worldPanel.dataset.built) return;
    worldPanel.dataset.built = '1';
    worldPanel.innerHTML = `
      <h4>Unified World Engine</h4>
      <div class="hint">The full World engine now lives inside this editor. Its preview uses the main viewport, its source files are editable below, and the AI uses this same editor connection. No second engine app or MCP connection.</div>
      <div class="world-card"><b>Scene</b><div id="worldActive" class="world-status">No World scene active.</div>
        <label>Saved World scenes</label><select id="worldSceneSelect"></select>
        <div class="world-actions"><button id="worldLoad">Open scene</button><button id="worldRefresh">Refresh list</button></div>
        <label>New scene name</label><input id="worldNewSlug" placeholder="my_story_scene" maxlength="40">
        <div class="world-actions"><button id="worldCreate" class="on">＋ Create World scene</button></div>
      </div>
      <div class="world-card"><b>Viewport &amp; time</b>
        <div class="world-range"><input id="worldTime" type="range" min="0" max="1" step="0.01" value="0"><output id="worldTimeLabel">0.00s</output></div>
        <div class="world-actions"><button id="worldPlay">▶ Play preview</button><button id="worldStop">Stop</button></div>
        <label>Atmosphere / lighting mood</label><div class="world-grid"><select id="worldMood"><option>day</option><option>golden</option><option>cozy</option><option>overcast</option><option>sad</option><option>tense</option><option>dramatic</option><option>dawn</option><option>dusk</option><option>night</option><option>grey</option></select><button id="worldMoodApply">Preview mood</button></div>
        <div class="hint">Mood preview is temporary. Save the mood on a camera take in the editable shot source (usually 70_shots.js).</div>
      </div>
      <div class="world-card"><b>Character builder</b><div class="world-grid">
        <div><label>Name</label><input id="worldAvatarName" placeholder="Character"></div>
        <div><label>Body</label><select id="worldGender"><option value="female">Female</option><option value="male">Male</option></select></div>
        <div><label>Wardrobe preset</label><select id="worldOutfit"><option value="">Default clothes</option></select></div>
        <div><label>Hair style</label><input id="worldHair" value="messy" placeholder="messy"></div>
        <div><label>Face expression</label><input id="worldFace" value="smile" placeholder="smile"></div>
        <div><label>Position X / Z</label><div class="world-grid"><input id="worldAvatarX" type="number" value="0" step="0.5"><input id="worldAvatarZ" type="number" value="0" step="0.5"></div></div>
      </div><button id="worldAddAvatar" class="wide">Add character to this scene</button>
      <div class="hint">This saves the avatar recipe into 75_ui_cast.js so it remains in the episode after rebuilding.</div></div>
      <div class="world-card"><b>Story, voice &amp; music</b>
        <label>Narration script</label><textarea id="worldNarration" placeholder="Paste the exact narration words here…"></textarea>
        <div class="world-actions"><button id="worldSaveNarration">Save narration</button><button id="worldAlignVoice">Align to voice</button></div>
        <label>Upload voice recording</label><input id="worldVoiceFile" type="file" accept="audio/mpeg,audio/wav,audio/mp4,audio/ogg,.mp3,.wav,.m4a,.ogg">
        <label>Music bed</label><select id="worldMusic"><option value="">Use default music bed</option><option value="none">No music</option></select>
        <div class="world-actions"><button id="worldSaveMusic">Save music setting</button><button id="worldAudioInfo">Inspect audio files &amp; settings</button></div>
        <pre id="worldAudioOutput" class="world-status" style="max-height:180px;overflow:auto">Audio details appear here.</pre>
      </div>
      <div class="world-card"><b>Episode JavaScript source</b>
        <div class="hint">Edit the same JavaScript episode files the AI writes. This gives direct access to every engine system: sets, town anchors, cast, R6 anatomy, hair, clothes, props, lighting, weather, camera paths, acting, captions, overlays, voice timing and render composition.</div>
        <label>Source file</label><select id="worldSourceFile"></select><div id="worldSourceInfo" class="rules-file"></div>
        <textarea id="worldSourceCode" spellcheck="false" placeholder="Open a World scene to load its editable JavaScript source files."></textarea>
        <div class="world-actions"><button id="worldNewSource">＋ New JS file</button><button id="worldSaveSource" class="on">Save &amp; rebuild</button></div>
      </div>
      <div class="world-card"><b>JavaScript console — full engine access</b>
        <div class="hint">Run JavaScript directly inside the active World engine. The console can inspect or change the live scene and call its engine functions.</div>
        <textarea id="worldConsoleCode" spellcheck="false">return {actors:ACTORS.length, shots:SHOTS.length, duration:DURATION, townKeys:Object.keys(TOWN)};</textarea>
        <button id="worldRunConsole" class="wide">▶ Run JavaScript</button><pre id="worldConsoleOutput" class="world-status" style="max-height:220px;overflow:auto">Console output appears here.</pre>
      </div>
      <div class="world-card"><b>Saved JavaScript animation scripts</b>
        <div class="hint">These scripts run on every preview/render frame. Use time-based animation so the same frame looks the same when scrubbing or rendering.</div>
        <label>Script name</label><input id="worldScriptName" placeholder="float_character">
        <label>JavaScript function body (f, t, dt, api, S)</label>
        <textarea id="worldScriptCode" spellcheck="false" placeholder="const actor = api.ACTORS[0]; if (actor) actor.root.position.y = 0.2 + Math.sin(t * 3) * 0.2;"></textarea>
        <div class="world-actions"><button id="worldSaveScript" class="on">Save animation script</button><button id="worldRefreshScripts">Refresh scripts</button></div>
        <div id="worldScriptList" class="world-status">No saved scripts listed.</div>
      </div>
      <div class="world-card"><b>Render video on this device</b>
        <label>Output name</label><input id="worldRenderName" placeholder="my_story">
        <div class="world-grid"><div><label>Resolution</label><select id="worldResolution"><option>720x1280</option><option>1080x1920</option><option>1920x1080</option><option>2160x3840</option></select></div><div><label>FPS</label><input id="worldRenderFps" type="number" value="30" min="1" max="60"></div><div><label>Bitrate (Mbps)</label><input id="worldBitrate" type="number" value="14" min="1" max="80"></div></div>
        <div class="world-actions"><button id="worldRender" class="on">🎬 Render MP4</button><button id="worldRenderPoll">Check progress</button><button id="worldRenderCancel">Cancel render</button></div>
        <div id="worldRenderStatus" class="world-status">No render started.</div>
        <label>Review the actual output</label><div class="world-grid"><label>Review sampling FPS<input id="worldReviewFps" type="number" min="1" max="30" value="2"></label><label>Export file<select id="worldExportSelect"></select></label></div>
        <div class="world-actions"><button id="worldReviewScene">Contact sheet</button><button id="worldReviewVideo">Watch rendered MP4</button><button id="worldPresentVideo">Present video link</button><button id="worldDeleteExport">Delete export</button></div>
        <pre id="worldReviewOutput" class="world-status" style="max-height:260px;overflow:auto">Review sheets and export links appear here.</pre>
        <label>Exports</label><pre id="worldExports" class="world-status">No exported videos yet.</pre>
      </div>
      <div class="world-card"><b>Engine capabilities</b>
        <div class="world-feature-list"><span>R6 body generation</span><span>Male / female rigs</span><span>Hair &amp; accessories</span><span>Outfit presets</span><span>47+ face expressions</span><span>Pose &amp; acting keys</span><span>Town environments</span><span>Weather systems</span><span>Day/night moods</span><span>Camera paths &amp; sway</span><span>Captions &amp; overlays</span><span>Voice word alignment</span><span>Music mixing</span><span>Rich materials</span><span>Post-processing</span><span>GPU MP4 rendering</span><span>Arbitrary JavaScript</span><span>Per-frame script hooks</span></div>
        <button id="worldCatalogLoad" class="wide">Read complete engine catalog</button><pre id="worldCatalogText" class="world-status" style="max-height:260px;overflow:auto"></pre>
      </div>
      <div id="worldMessage" class="world-status" role="status"></div>`;
    worldMessage = worldPanel.querySelector('#worldMessage');
    const on = (selector, action) => worldPanel.querySelector(selector).addEventListener('click', worldButtonAction(action));
    on('#worldRefresh', refreshWorldUI);
    on('#worldLoad', async () => { const slug = worldPanel.querySelector('#worldSceneSelect').value; if (!slug) fail('Create a World scene first.'); const result = await W.Town.load(slug); showWorldMessage('Opened ' + slug + ' · ' + result.duration.toFixed(2) + 's.'); await refreshWorldUI(); });
    on('#worldCreate', async () => { const slug = slugOf(worldPanel.querySelector('#worldNewSlug').value); if (!slug) fail('Enter a scene name first.'); const result = await B.call('new_scene', { kind: 'town', name: slug }); showWorldMessage(result.content && result.content[0] ? result.content[0].text : 'Created ' + slug); await refreshWorldUI(); });
    on('#worldMoodApply', previewWorldMood);
    on('#worldAddAvatar', createWorldAvatar);
    on('#worldSaveNarration', saveWorldNarration);
    on('#worldAlignVoice', alignWorldVoice);
    on('#worldSaveMusic', saveWorldMusic);
    on('#worldAudioInfo', inspectWorldAudio);
    on('#worldSaveSource', saveWorldSource);
    on('#worldRunConsole', runWorldConsole);
    on('#worldSaveScript', saveWorldScript);
    on('#worldRefreshScripts', refreshWorldScripts);
    on('#worldRender', startWorldRender);
    on('#worldRenderPoll', pollWorldRender);
    on('#worldRenderCancel', cancelWorldRender);
    on('#worldReviewScene', reviewWorldScene);
    on('#worldReviewVideo', reviewWorldVideo);
    on('#worldPresentVideo', presentWorldVideo);
    on('#worldDeleteExport', deleteWorldExport);
    on('#worldCatalogLoad', inspectWorldCatalog);
    worldPanel.querySelector('#worldTime').addEventListener('input', event => W.Town.seek(Number(event.target.value)));
    worldPanel.querySelector('#worldSourceFile').addEventListener('change', event => {
      if (!worldSourceCache) return; const name = event.target.value;
      worldPanel.querySelector('#worldSourceCode').value = worldSourceCache.files[name] || '';
      worldPanel.querySelector('#worldSourceInfo').textContent = 'Editing town/episodes/' + Studio.active + '/src/' + name;
    });
    worldPanel.querySelector('#worldNewSource').addEventListener('click', () => {
      if (!Studio.active) return showWorldMessage('Load a World scene first.', true);
      const filename = prompt('New JavaScript filename:', '80_custom.js'); if (!filename) return;
      if (!/^[A-Za-z0-9_.-]+\.js$/.test(filename)) return showWorldMessage('Use a simple .js filename.', true);
      if (!worldSourceCache) return;
      worldSourceCache.files[filename] = '// Custom scene code\n';
      const select = worldPanel.querySelector('#worldSourceFile'), option = document.createElement('option'); option.value = filename; option.textContent = filename; select.append(option); select.value = filename;
      worldPanel.querySelector('#worldSourceCode').value = worldSourceCache.files[filename];
      worldPanel.querySelector('#worldSourceInfo').textContent = 'New file: town/episodes/' + Studio.active + '/src/' + filename + ' (save to create it)';
    });
    worldPanel.querySelector('#worldVoiceFile').addEventListener('change', async event => {
      try { await uploadWorldVoice(event.target.files && event.target.files[0]); } catch (error) { showWorldMessage(error.message || String(error), true); }
    });
    worldPanel.querySelector('#worldPlay').addEventListener('click', () => startWorldPreview());
    worldPanel.querySelector('#worldStop').addEventListener('click', () => stopWorldPreview());
    refreshWorldUI().catch(error => showWorldMessage(error.message, true));
  }
  function startWorldPreview() {
    const w = townWin(); if (!w || !w.renderAt) return showWorldMessage('Load a World scene first.', true);
    stopWorldPreview(); worldPlayOn = true; worldPlayLast = 0;
    const duration = w.DURATION || 0;
    const tick = now => {
      if (!worldPlayOn) return;
      if (!worldPlayLast) worldPlayLast = now;
      const delta = (now - worldPlayLast) / 1000; worldPlayLast = now;
      let next = Studio.time + delta;
      if (next >= duration) { next = duration; W.Town.seek(next); stopWorldPreview(); return; }
      W.Town.seek(next); worldPlayFrame = requestAnimationFrame(tick);
    };
    worldPlayFrame = requestAnimationFrame(tick); worldPanel.querySelector('#worldPlay').textContent = 'Playing…';
  }
  function stopWorldPreview() {
    worldPlayOn = false; if (worldPlayFrame) cancelAnimationFrame(worldPlayFrame); worldPlayFrame = 0;
    const button = worldPanel && worldPanel.querySelector('#worldPlay'); if (button) button.textContent = '▶ Play preview';
  }

  // ---------------------------------------------------------------------------
  // Named rules file editor. No floating dialog: the owner edits the exact files
  // that studio_brief returns to the AI after it connects.
  // ---------------------------------------------------------------------------
  let rulesPanel, rulesStatus, rulesCurrent = '';
  function rulesSay(message, isError) { if (!rulesStatus) return; rulesStatus.textContent = message; rulesStatus.style.color = isError ? '#ff9b9b' : '#9fb0c8'; }
  async function fillRulesFiles(keep) {
    const files = await briefNames(), select = rulesPanel.querySelector('#rulesFile'); select.innerHTML = '';
    files.forEach(name => { const option = document.createElement('option'); option.value = name; option.textContent = name; select.append(option); });
    const selected = keep && files.includes(keep) ? keep : files[0]; if (selected) { select.value = selected; await loadRuleFile(selected); }
  }
  async function loadRuleFile(name) {
    rulesCurrent = name;
    const text = await briefRead(name); rulesPanel.querySelector('#rulesText').value = text;
    rulesPanel.querySelector('#rulesPath').textContent = 'AI reads this file as: ' + BK + name;
    const modified = BRIEF_DEFAULT[name] != null && text !== BRIEF_DEFAULT[name];
    rulesSay(modified ? 'Custom version saved on disk.' : BRIEF_DEFAULT[name] != null ? 'Using the shipped default version.' : 'Custom file. This text is included in the next connection brief.');
  }
  async function buildRulesUI() {
    rulesPanel = document.getElementById('aiRulesPanel'); if (!rulesPanel || rulesPanel.dataset.built) return;
    rulesPanel.dataset.built = '1';
    rulesPanel.innerHTML = `<h4>Named AI Skill &amp; Video Requirements</h4>
      <div class="hint">These are the exact Markdown files returned by the mandatory <b>studio_brief</b> call every time the AI connects. Edit, rename, add or export them here; the AI will read the saved version on its next connection.</div>
      <div class="rules-card"><label>Named skill / requirement file</label><select id="rulesFile"></select><div id="rulesPath" class="rules-file"></div>
        <textarea id="rulesText" spellcheck="false" placeholder="# Write the AI instructions here"></textarea>
        <div class="rules-actions"><button id="rulesSave" class="on">Save file</button><button id="rulesReset">Reset default</button><button id="rulesNew">＋ New file</button></div>
        <div class="rules-actions"><button id="rulesExport">Export all files</button><button id="rulesImport">Import .md/.txt</button></div>
        <div id="rulesStatus" class="rules-status"></div>
      </div>
      <div class="rules-card"><b>Files the AI reads</b><div class="hint"><b>01_VIDEO_REQUIREMENTS.md</b> — your visual and storytelling rules.</div><div class="hint"><b>02_STUDIO_SKILL.md</b> — how the AI uses the unified editor and its JavaScript animation system.</div><div class="hint">Any new .md or .txt file saved in this workspace is also included in the brief on the next connection.</div></div>`;
    rulesStatus = rulesPanel.querySelector('#rulesStatus');
    rulesPanel.querySelector('#rulesFile').addEventListener('change', event => loadRuleFile(event.target.value).catch(error => rulesSay(error.message, true)));
    rulesPanel.querySelector('#rulesSave').addEventListener('click', async () => {
      try { await briefSave(rulesCurrent, rulesPanel.querySelector('#rulesText').value); rulesSay('Saved ' + BK + rulesCurrent + '. The next AI connection will read this exact file.'); }
      catch (error) { rulesSay(error.message || String(error), true); }
    });
    rulesPanel.querySelector('#rulesReset').addEventListener('click', async () => {
      if (BRIEF_DEFAULT[rulesCurrent] == null) { rulesSay('This is a custom file. Delete it from the file system to remove it from future briefs.'); return; }
      try { await briefSave(rulesCurrent, BRIEF_DEFAULT[rulesCurrent]); await loadRuleFile(rulesCurrent); rulesSay('Restored the shipped default for ' + rulesCurrent + '.'); }
      catch (error) { rulesSay(error.message || String(error), true); }
    });
    rulesPanel.querySelector('#rulesNew').addEventListener('click', async () => {
      let name = prompt('New instruction filename (example: 03_MY_RULES.md):', '03_MY_RULES.md'); if (!name) return;
      name = name.replace(/[^\w.-]/g, '_'); if (!/\.(md|txt)$/i.test(name)) name += '.md';
      try { await briefSave(name, '# ' + name + '\n\n'); await fillRulesFiles(name); rulesSay('Created ' + BK + name + '.'); }
      catch (error) { rulesSay(error.message || String(error), true); }
    });
    rulesPanel.querySelector('#rulesExport').addEventListener('click', async () => {
      try { const files = await briefNames(); for (const name of files) { const url = URL.createObjectURL(new Blob([await briefRead(name)], { type: 'text/markdown' })), link = document.createElement('a'); link.href = url; link.download = name; document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url); } rulesSay('Exported ' + files.length + ' AI rule files.'); }
      catch (error) { rulesSay(error.message || String(error), true); }
    });
    rulesPanel.querySelector('#rulesImport').addEventListener('click', () => {
      const input = document.createElement('input'); input.type = 'file'; input.accept = '.md,.txt,text/markdown,text/plain'; input.multiple = true;
      input.onchange = async () => { try { for (const file of input.files || []) await briefSave(file.name.replace(/[^\w.-]/g, '_'), await file.text()); await fillRulesFiles(rulesCurrent); rulesSay('Imported ' + input.files.length + ' file(s).'); } catch (error) { rulesSay(error.message || String(error), true); } };
      input.click();
    });
    await fillRulesFiles('02_STUDIO_SKILL.md');
  }

  // ---------------------------------------------------------------------------
  // One public MCP tool surface. All original editor and World operations remain
  // available internally, but the AI sees one action router, not two tool sets.
  // ---------------------------------------------------------------------------
  function actionTools() {
    return INTERNAL_TOOLS.filter(tool => !['studio_brief', 'studio_action'].includes(tool.name));
  }
  const actionSchema = {
    type: 'object',
    properties: {
      action: { type: 'string', description: 'The operation to perform in the unified Blendr Studio.', enum: [] },
      params: { type: 'object', description: 'Arguments for that operation. Use the field names in the action description.', additionalProperties: true }
    },
    required: ['action']
  };
  const actionTool = add('studio_action', 'The ONLY action tool for the unified Blendr editor. Use action to select an operation and params for its inputs. The same editor supports all 3D editor and World engine capabilities; the active scene decides where shared operations run. Examples: {action:"new_scene",params:{kind:"world",name:"story"}}, {action:"spawn_avatar",params:{gender:"female"}}, {action:"run_js",params:{code:"return Object.keys(TOWN)"}}, {action:"script_add",params:{name:"float",scene:"world:story",code:"const a=api.ACTORS[0]; a.root.position.y=Math.sin(t*3)*0.2;"}}. Always call studio_brief first after connecting. Available actions are enumerated in the schema.', actionSchema.properties, actionSchema.required, async args => {
      const name = String(args.action || '').trim();
      if (!name || name === 'studio_action' || name === 'studio_brief') fail('Choose an available editor action. Call studio_brief first.');
      const tool = actionTools().find(candidate => candidate.name === name) || fail('Unknown studio action "' + name + '". Call studio_brief to see the full action list.');
      return await B.call(name, args.params || {});
    });
  const publicTools = [tl('studio_brief'), actionTool].filter(Boolean);
  actionSchema.properties.action.enum = actionTools().map(tool => tool.name);
  Studio.actionNames = actionTools().map(tool => tool.name);
  W.__MCP_PUBLIC_TOOLS = publicTools;
  B.tools = publicTools;
  W.dispatchEvent(new CustomEvent('blendr-studio-ready'));

  // Initialize the in-editor workspaces after the base editor DOM exists.
  async function init() {
    try { buildWorldUI(); await buildRulesUI(); await loadScripts(); await refreshWorldScripts(); if (TS.state.ep && TS.state.ep.slug) Studio.activateTown(TS.state.ep.slug); else showEditorViewport(); }
    catch (error) { console.warn('Blendr unified UI:', error); }
  }
  if (document.readyState === 'loading') W.addEventListener('DOMContentLoaded', init, { once: true }); else init();
  console.log('Blendr Studio unified layer ready: one MCP action, one Three.js scene, one renderer, World workspace, AI Rules and shared JS scripts');
})();
