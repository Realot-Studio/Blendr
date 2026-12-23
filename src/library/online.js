import { world } from '../engine/environment.js';
// Online libraries: Sketchfab (API token) and Poly Haven (no key). Models are fetched in the browser and imported straight into the scene;
// HDRIs replace the world environment. Nothing here runs unless the user opens the Library tab and asks for it.
import JSZip from 'jszip';
import { Vector3 } from 'babylon';
import { app, bus, status, fail } from '../core/app.js';
import { importZip, importModelFile, importModelUrl, normalizeImportedRootScale } from '../scene/importers.js';
import { loadHDR } from '../engine/environment.js';
import { meshesOf } from '../scene/registry.js';
import { select } from '../scene/selection.js';
import { assignImage } from '../scene/materials.js';
import { addAsset } from '../scene/assets.js';
import { getSetting, putSetting, deleteSetting } from '../project/storage.js';

const SF = 'https://api.sketchfab.com/v3', PH = 'https://api.polyhaven.com', PH_THUMB = id => `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=256&height=256`;
const SKETCHFAB_CONFIG_KEY = 'sketchfabConfig';
let sketchfabRestoreTimer = null;
let apiProxyBase = '', apiProxyToken = '';
export function setAssetApiProxy(base = '', token = '') { apiProxyBase = String(base || '').replace(/\/$/, ''); apiProxyToken = String(token || ''); }
function phUrl(path) { if (!apiProxyBase) fail('Connect the editor to the Blendr Studio MCP server first. The server provides the Poly Haven API proxy and required application User-Agent.'); return `${apiProxyBase}/proxy/polyhaven${path}`; }
async function phJson(path) { const r = await fetch(phUrl(path), { headers: apiProxyToken ? { Authorization: `Bearer ${apiProxyToken}` } : {} }); if (!r.ok) fail(`Poly Haven API error ${r.status}`); return r.json(); }
// No license check: show every model that is downloadable and not paid. (The search request also sends downloadable=true.)
function isFreeSketchfabModel(m) {
  if (m.isDownloadable === false) return false;
  const price = Number(m.price?.price ?? m.price);
  return !(Number.isFinite(price) && price > 0);
}

/* ---------------- Sketchfab ---------------- */
export const sketchfab = { token: '', downloadToken: '', user: null };
export function sketchfabStatus() { return { connected: !!sketchfab.user, user: sketchfab.user?.displayName || sketchfab.user?.username || null, hasApiToken: !!sketchfab.token, hasDownloadToken: !!sketchfab.downloadToken }; }
const tokenKey = 'blendr.sketchfab.token';
export const savedToken = () => { try { return localStorage.getItem(tokenKey) || ''; } catch { return ''; } };
export const saveToken = t => { try { t ? localStorage.setItem(tokenKey, t) : localStorage.removeItem(tokenKey); } catch { /* storage blocked */ } };
const sfHeaders = () => ({ Authorization: 'Token ' + sketchfab.token });
async function sfJson(url) {
  let r; try { r = await fetch(url, { headers: sfHeaders() }); } catch { fail('Could not reach Sketchfab (offline, or blocked by the network)'); }
  if (r.status === 401 || r.status === 403) fail('Sketchfab rejected the token. Paste the API token from Settings ▸ Password & API (not an OAuth token).');
  if (!r.ok) fail(`Sketchfab error ${r.status}`); return r.json();
}
export async function sfConnect(token, { remember = true, silent = false } = {}) {
  if (sketchfabRestoreTimer) { clearTimeout(sketchfabRestoreTimer); sketchfabRestoreTimer = null; }
  token = token.trim(); if (!token) fail('Paste your Sketchfab API token first');
  sketchfab.token = token; try { sketchfab.user = await sfJson(`${SF}/me`); } catch (e) { sketchfab.token = ''; sketchfab.user = null; throw e; }
  if (remember) {
    try { await putSetting(SKETCHFAB_CONFIG_KEY, { apiToken: token, downloadToken: sketchfab.downloadToken || '', savedAt: Date.now() }); }
    catch (error) { console.warn('Sketchfab config save', error); }
  } else {
    try { await deleteSetting(SKETCHFAB_CONFIG_KEY); }
    catch (error) { console.warn('Sketchfab config clear', error); }
  }
  if (!silent) status(`Connected to Sketchfab as ${sketchfab.user.displayName || sketchfab.user.username}`);
  bus.emit('library'); return sketchfab.user;
}
export async function sfSetDownloadToken(token, { silent = false } = {}) {
  token = String(token || '').trim(); if (!token) fail('Paste a Sketchfab OAuth 2 access token first');
  let r; try { r = await fetch(`${SF}/me`, { headers: { Authorization: `Bearer ${token}` } }); } catch { fail('Could not reach Sketchfab to verify the OAuth token'); }
  if (!r.ok) fail(`Sketchfab OAuth token was rejected (${r.status}). Use a user OAuth2 access token, not the API token.`);
  const user = await r.json(); sketchfab.downloadToken = token;
  try { await putSetting(SKETCHFAB_CONFIG_KEY, { apiToken: sketchfab.token, downloadToken: token, savedAt: Date.now() }); }
  catch (error) { console.warn('Sketchfab download config save', error); }
  if (!silent) status(`Sketchfab downloads authorized as ${user.displayName || user.username}`);
  bus.emit('library');
  return { user: user.displayName || user.username || 'Sketchfab user', downloadAuthorized: true };
}
export function sfDisconnect() { if (sketchfabRestoreTimer) { clearTimeout(sketchfabRestoreTimer); sketchfabRestoreTimer = null; } sketchfab.token = ''; sketchfab.downloadToken = ''; sketchfab.user = null; saveToken(''); void deleteSetting(SKETCHFAB_CONFIG_KEY).catch(error => console.warn('Sketchfab config clear', error)); bus.emit('library'); }

export async function restoreSketchfabConnection() {
  let config;
  try { config = await getSetting(SKETCHFAB_CONFIG_KEY); } catch (error) { console.warn('Sketchfab config restore', error); return false; }
  if (!config?.apiToken) return false;
  const attempt = async () => {
    try {
      await sfConnect(config.apiToken, { remember: true, silent: true });
      if (config.downloadToken) await sfSetDownloadToken(config.downloadToken, { silent: true });
      return true;
    } catch (error) {
      console.warn('Sketchfab auto-connect', error);
      sketchfabRestoreTimer = setTimeout(attempt, 10000);
      return false;
    }
  };
  return attempt();
}
/** Returns only free-to-download Sketchfab results. The download API supplies glTF archives. */
export async function sfSearch(query, cursorUrl, sortBy = '-relevance') {
  if (!sketchfab.token) fail('Connect to Sketchfab first');
  const sort = query ? sortBy : '-likeCount';
  let url = cursorUrl || `${SF}/search?type=models&downloadable=true&count=24&sort_by=${encodeURIComponent(sort)}${query ? '&q=' + encodeURIComponent(query) : ''}`;
  const toItem = m => ({ src: 'sketchfab', id: m.uid, name: m.name, description: m.description || '', author: m.user?.displayName || m.user?.username, license: m.license?.label || 'Check model license', faces: m.faceCount,
    format: 'glTF archive / GLB (Babylon-supported)', downloadable: m.isDownloadable !== false, thumb: (m.thumbnails?.images || []).slice().sort((a, b) => Math.abs(a.width - 512) - Math.abs(b.width - 512))[0]?.url || (m.thumbnails?.images || [])[0]?.url, page: m.viewerUrl, views: m.viewCount || 0, likes: m.likeCount || 0 });
  // Filtering can leave a page short, so keep pulling pages until a full page of results (or a few pages) is collected.
  const items = [], seen = new Set(); let next = null;
  for (let page = 0; page < 100 && url; page++) {
    const d = await sfJson(url);
    (d.results || []).filter(isFreeSketchfabModel).forEach(m => { if (!seen.has(m.uid)) { seen.add(m.uid); items.push(toItem(m)); } });
    next = d.next || null; url = next;
    if (items.length >= 24) break;
  }
  return { items, next };
}
export async function sfGetModel(id) {
  if (!/^[a-f0-9]{32}$/i.test(String(id))) fail('Sketchfab model ID must be a 32-character model UID');
  const d = await sfJson(`${SF}/models/${id}`);
  const thumb = (d.thumbnails?.images || []).slice().sort((a, b) => Math.abs(a.width - 512) - Math.abs(b.width - 512))[0]?.url || (d.thumbnails?.images || [])[0]?.url;
  return { src: 'sketchfab', id: d.uid, name: d.name, description: d.description || '', author: d.user?.displayName || d.user?.username, license: d.license?.label || 'Check model license', faces: d.faceCount, vertices: d.vertexCount, downloadable: d.isDownloadable !== false, thumb, thumbnailUrl: thumb, page: d.viewerUrl, price: d.price || 0, animationCount: d.animationCount || 0, materialCount: d.materialCount || 0, textureCount: d.textureCount || 0, publishedAt: d.publishedAt || null };
}
async function sfDownload(m) {
  if (!sketchfab.token) fail('Connect Sketchfab with your API token before importing a model.');

  // Try the API token the user already entered first. Sketchfab's general Data API
  // documents API-token auth as `Authorization: Token ...`. Some accounts may
  // also have an OAuth token saved from an older editor version; use that only as
  // a fallback, never as a prerequisite for clicking Add / Import.
  const auth = [{ label: 'API token', value: `Token ${sketchfab.token}` }];
  if (sketchfab.downloadToken && sketchfab.downloadToken !== sketchfab.token) {
    auth.push({ label: 'saved OAuth access token', value: `Bearer ${sketchfab.downloadToken}` });
  }

  let response = null, lastAuthError = null;
  for (const candidate of auth) {
    try {
      response = await fetch(`${SF}/models/${m.id}/download`, {
        headers: { Authorization: candidate.value }
      });
    } catch {
      fail('Could not contact the Sketchfab Download API. Check your internet connection and try again.');
    }
    if (response.ok) break;
    if (response.status === 401 || response.status === 403) {
      lastAuthError = `${candidate.label} was rejected (HTTP ${response.status}).`;
      response = null;
      continue;
    }
    if (response.status === 404) fail('Sketchfab could not provide this model download. The creator may have disabled downloads, or the model may no longer be available.');
    if (response.status === 429) fail('Sketchfab rate-limited the download request. Wait a little and try again.');
    let detail = '';
    try { const errorBody = await response.clone().json(); detail = errorBody.detail || errorBody.error || ''; } catch { /* response may not contain JSON */ }
    fail(`Sketchfab download request failed (${response.status})${detail ? `: ${detail}` : ''}`);
  }
  if (!response) {
    fail(`Sketchfab refused the download request. ${lastAuthError || 'The token was not accepted.'} Your API token was tried directly. Sketchfab's published Download API examples currently show a user OAuth2 Bearer token for this endpoint, even though API tokens work for other authenticated Data API calls. The model must also have downloads enabled by its creator.`);
  }

  const d = await response.json();
  const archive = d.gltf?.url ? { url: d.gltf.url, ext: '.zip' } : d.glb?.url ? { url: d.glb.url, ext: '.glb' } : null;
  if (!archive) fail('Sketchfab did not provide a downloadable glTF archive or GLB for this model.');
  let r; try { r = await fetch(archive.url); } catch { fail('Model archive download was blocked by the network.'); }
  if (!r.ok) fail('Model archive download failed (' + r.status + '). Request a fresh download link and try again.');
  const file = new File([await r.blob()], (m.name || m.id) + archive.ext);
  return archive.ext === '.zip' ? importZip(file) : importModelFile(file);
}

/** Accept a direct model URL or a Sketchfab model-page URL. */
export async function importLibraryUrl(url) {
  const raw = url.trim();
  if (!raw) fail('Paste a model link first');
  let parsed;
  try { parsed = new URL(raw); } catch { fail('Enter a valid model URL'); }

  const sketchfabMatch = parsed.hostname.toLowerCase().replace(/^www\./, '') === 'sketchfab.com'
    ? parsed.pathname.match(/\/3d-models\/[^/]*-([a-f0-9]{32})(?:\/|$)/i)
    : null;
  if (sketchfabMatch) {
    if (!sketchfab.token) fail('Connect Sketchfab before importing a Sketchfab model page');
    const item = await sfGetModel(sketchfabMatch[1]);
    if (!item.downloadable) fail('This Sketchfab model is not downloadable. Its page URL cannot bypass the creator’s download permission.');
    const price = Number(item.price?.price ?? item.price);
    if (Number.isFinite(price) && price > 0) fail('This Sketchfab model is paid.');
    await addToScene(item);
    return;
  }
  return importModelUrl(parsed.href);
}

/* ---------------- Poly Haven ---------------- */
const phCache = {};
export async function phList(type) { // 'models' | 'hdris' | 'textures'
  if (!['models', 'hdris', 'textures'].includes(type)) fail('Poly Haven type must be models, hdris or textures');
  if (phCache[type]) return phCache[type];
  let d; try { d = await phJson(`/assets?t=${encodeURIComponent(type)}`); } catch (e) { if (e.message?.includes('Failed to fetch')) fail('Could not reach Poly Haven. Connect the editor to its MCP server to use the authenticated Poly Haven API proxy.'); throw e; }
  return (phCache[type] = Object.entries(d).map(([id, a]) => ({ src: 'polyhaven', kind: type, id, name: a.name, description: a.description || '', thumb: a.thumbnail_url || PH_THUMB(id), thumbnailUrl: a.thumbnail_url || PH_THUMB(id), author: Object.keys(a.authors || {})[0] || 'Poly Haven', license: 'CC0', format: type === 'models' ? 'glTF' : type === 'textures' ? 'PBR texture set' : 'HDR', downloadable: true, cats: a.categories || (a.category ? [a.category] : []), tags: a.tags || [], dl: a.download_count || 0, maxResolution: a.max_resolution || null, dimensions: a.dimensions || null, polycount: a.polycount || null })).sort((a, b) => b.dl - a.dl));
}
export function phClearCache(type) { if (type && ['models','hdris','textures'].includes(type)) delete phCache[type]; else Object.keys(phCache).forEach(k => delete phCache[k]); return { refreshed: type || 'all' }; }
export const phFilter = (list, q) => { q = q.trim().toLowerCase(); return q ? list.filter(i => (i.name + ' ' + i.id + ' ' + i.cats.join(' ') + ' ' + i.tags.join(' ')).toLowerCase().includes(q)) : list; };
async function phFiles(id) { if (!/^[a-z0-9_-]{1,100}$/i.test(String(id))) fail('Invalid Poly Haven asset ID'); return phJson(`/files/${encodeURIComponent(id)}`); }
function summarizeFileTree(node, prefix = [], out = []) {
  if (!node || typeof node !== 'object') return out;
  if (typeof node.url === 'string') { out.push({ path: prefix.join('/'), format: prefix.at(-1) || null, sizeBytes: Number(node.size) || null, url: node.url, md5: node.md5 || null }); return out; }
  for (const [key, value] of Object.entries(node)) summarizeFileTree(value, [...prefix, key], out);
  return out;
}
export async function phGetFiles(id) { const raw = await phFiles(id), files = summarizeFileTree(raw); return { id, fileGroups: Object.keys(raw), resolutions: [...new Set(files.flatMap(f => f.path.split('/')).filter(part => /^\d+k$/i.test(part)))].sort((a,b) => parseInt(a)-parseInt(b)), files }; }
export async function phGetAssetInfo(id, type = 'models') { const list = await phList(type); const item = list.find(x => x.id === id); if (!item) fail(`Poly Haven ${type} asset not found: ${id}`); return { ...item, fileOptions: await phGetFiles(id) }; }
async function phModel(m, res = '1k') {
  const f = await phFiles(m.id), g = f.gltf?.[res] || f.gltf?.[Object.keys(f.gltf || {})[0]]; if (!g?.gltf) fail('No glTF available for this model');
  const zip = new JSZip(), main = g.gltf, name = m.id + '.gltf'; const get = async u => { const r = await fetch(u); if (!r.ok) fail('Download failed: ' + u); return r.arrayBuffer(); };
  zip.file(name, await get(main.url));
  const inc = Object.entries(main.include || {}); let n = 0;
  await Promise.all(inc.map(async ([path, v]) => { zip.file(path, await get(v.url)); status(`Poly Haven ${m.name}: ${++n}/${inc.length} files`); }));
  return importZip(new File([await zip.generateAsync({ type: 'blob' })], m.id + '.zip'));
}
export async function phHDRI(m, res = '1k') {
  const f = await phFiles(m.id), h = f.hdri?.[res] || f.hdri?.[Object.keys(f.hdri || {})[0]]; const u = h?.hdr?.url; if (!u) fail('No .hdr file available for this HDRI');
  status(`Downloading ${m.name} (${res})…`); const r = await fetch(u); if (!r.ok) fail('HDRI download failed'); const loaded = await loadHDR(new File([await r.blob()], m.id + '_' + res + '.hdr'));
  if (!loaded || !world.hdr) fail(`HDRI ${m.name} downloaded but failed to activate as the environment.`);
  world.hdrSource = { id: m.id, name: m.name, key: world.hdrKey };
}

function findFileEntry(node) {
  if (!node || typeof node !== 'object') return null;
  if (typeof node.url === 'string') return node;
  for (const v of Object.values(node)) { const hit = findFileEntry(v); if (hit) return hit; }
  return null;
}
function findTextureMap(root, aliases) {
  const wanted = new Set(aliases.map(x => x.toLowerCase().replace(/[^a-z0-9]/g, '')));
  const visit = node => {
    if (!node || typeof node !== 'object') return null;
    for (const [k, v] of Object.entries(node)) if (wanted.has(k.toLowerCase().replace(/[^a-z0-9]/g, ''))) { const f = findFileEntry(v); if (f) return f; }
    for (const v of Object.values(node)) { const hit = visit(v); if (hit) return hit; }
    return null;
  };
  return visit(root);
}
async function downloadMap(entry, name) { if (!entry?.url) return null; const r = await fetch(entry.url); if (!r.ok) throw new Error(`${name} map download failed (${r.status})`); return await r.blob(); }
async function packMetalRough(roughBlob, metalBlob) {
  if (!roughBlob && !metalBlob) return null;
  const bitmaps = await Promise.all([roughBlob, metalBlob].map(b => b ? createImageBitmap(b) : Promise.resolve(null)));
  const width = Math.max(1, ...bitmaps.filter(Boolean).map(b => b.width)), height = Math.max(1, ...bitmaps.filter(Boolean).map(b => b.height));
  const read = bmp => { if (!bmp) return null; const c = document.createElement('canvas'); c.width = width; c.height = height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, width, height); return x.getImageData(0, 0, width, height).data; };
  const rough = read(bitmaps[0]), metal = read(bitmaps[1]), c = document.createElement('canvas'); c.width = width; c.height = height;
  const ctx = c.getContext('2d'), out = ctx.createImageData(width, height);
  for (let i = 0; i < out.data.length; i += 4) { out.data[i] = 255; out.data[i + 1] = rough ? rough[i] : 255; out.data[i + 2] = metal ? metal[i] : 0; out.data[i + 3] = 255; }
  ctx.putImageData(out, 0, 0);
  const blob = await new Promise(resolve => c.toBlob(resolve, 'image/png'));
  bitmaps.filter(Boolean).forEach(b => b.close?.()); return blob;
}
/** Import a Poly Haven PBR texture set, optionally assigning it to a mesh. */
export async function phTexture(m, res = '2k', mesh = null) {
  if (!m || m.kind !== 'textures') m = { ...m, kind: 'textures' };
  const files = await phFiles(m.id), r = files[res] || files[Object.keys(files).find(k => /^\d+k$/i.test(k))];
  if (!r) fail(`Poly Haven has no texture files at ${res} (or another available resolution).`);
  const maps = {
    albedo: findTextureMap(r, ['Diffuse', 'diff', 'Albedo', 'Color', 'BaseColor']),
    normal: findTextureMap(r, ['nor_gl', 'Normal', 'normalGL', 'nor_dx']),
    rough: findTextureMap(r, ['Rough', 'roughness']),
    metal: findTextureMap(r, ['Metal', 'Metallic']),
    ao: findTextureMap(r, ['AO', 'AmbientOcclusion', 'ambient_occlusion']),
    packed: findTextureMap(r, ['arm', 'MetalRough', 'ORM']),
    displacement: findTextureMap(r, ['Displacement', 'disp', 'Height']),
  };
  const downloaded = {};
  for (const [key, entry] of Object.entries(maps)) if (entry?.url) downloaded[key] = await downloadMap(entry, key);
  if (!Object.keys(downloaded).length) fail('Poly Haven did not return recognizable PBR maps for this texture.');
  let packed = downloaded.packed || await packMetalRough(downloaded.rough, downloaded.metal);
  const slots = {};
  const add = (slot, key, suffix) => { if (!downloaded[key]) return; const asset = addAsset({ name: `${m.id}_${suffix}.png`, type: 'image', blob: downloaded[key] }); slots[slot] = asset.id; if (mesh) assignImage(mesh, slot, asset.id); };
  add('albedo', 'albedo', 'diff'); add('normal', 'normal', 'nor_gl'); add('ao', 'ao', 'ao');
  if (packed) { const asset = addAsset({ name: `${m.id}_metalrough.png`, type: 'image', blob: packed }); slots.metalRough = asset.id; if (mesh) assignImage(mesh, 'metalRough', asset.id); }
  if (downloaded.displacement) { const asset = addAsset({ name: `${m.id}_displacement.png`, type: 'image', blob: downloaded.displacement }); slots.displacementAsset = asset.id; }
  return { id: m.id, name: m.name, resolution: res, downloadedMaps: Object.keys(downloaded), assetIds: slots, assignedTo: mesh?.name || null, displacementStoredAsAsset: !!downloaded.displacement, license: 'CC0', source: 'Poly Haven', note: downloaded.displacement ? 'Displacement is preserved in the project asset library. The current material system does not apply true tessellated displacement automatically.' : undefined };
}

/* ---------------- placing in the scene ---------------- */
function fitAndPlace(root, at) {
  root.computeWorldMatrix(true);
  const meshes = meshesOf(root).filter(m => m.getTotalVertices());
  if (!meshes.length) { normalizeImportedRootScale(root); return; }
  let lo = new Vector3(1e9, 1e9, 1e9), hi = new Vector3(-1e9, -1e9, -1e9);
  meshes.forEach(m => { m.computeWorldMatrix(true); const b = m.getBoundingInfo().boundingBox; lo = Vector3.Minimize(lo, b.minimumWorld); hi = Vector3.Maximize(hi, b.maximumWorld); });
  if (![lo.x, lo.y, lo.z, hi.x, hi.y, hi.z].every(Number.isFinite)) { normalizeImportedRootScale(root); return; }
  // glTF uses metres. Preserve the asset's physical dimensions instead of
  // forcing every tiny prop or large building to an arbitrary two-metre size.
  const p = Array.isArray(at) ? new Vector3(...at) : (at || new Vector3(0, 0, 0));
  root.position.addInPlace(new Vector3(p.x - (lo.x + hi.x) / 2, p.y - lo.y, p.z - (lo.z + hi.z) / 2));
  // Fold an unusual synthetic-root unit factor into its first child level.
  normalizeImportedRootScale(root);
}
export async function addToScene(item, { at, res } = {}) {
  if (item.kind !== 'hdris' && item.downloadable === false) fail('This item is not marked as downloadable.');
  status(`Adding ${item.name}…`); let root;
  if (item.src === 'sketchfab') root = await sfDownload(item);
  else if (item.kind === 'hdris') { await phHDRI(item, res || '2k'); return null; }
  else root = await phModel(item, res || '1k');
  root.metadata.credit = { name: item.name, author: item.author, license: item.license, url: item.page || `https://polyhaven.com/a/${item.id}`, source: item.src };
  fitAndPlace(root, at); select(root); status(`Added ${item.name} · ${item.license || ''} · ${item.author || ''}`); return root;
}

/** Dragging a library card onto the viewport drops the model where the cursor hits the ground. */
export function initViewportDrop(host) {
  host.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('application/x-blendr-lib')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  host.addEventListener('drop', async e => {
    const raw = e.dataTransfer?.getData('application/x-blendr-lib'); if (!raw) return; e.preventDefault();
    try {
      const item = JSON.parse(raw), r = app.canvas.getBoundingClientRect();
      const pick = app.scene.pick(e.clientX - r.left, e.clientY - r.top, m => m.metadata?.id === app.groundId || m.isPickable);
      await addToScene(item, { at: pick?.hit ? pick.pickedPoint : null });
    } catch (err) { status(err.message, true); console.error(err); }
  });
}

/** Export only: swap a Poly Haven sky to a higher resolution. Returns an undo function. */
export async function exportHDR(res) {
  const src = world.hdrSource;
  if (!world.hdr || !src || src.key !== world.hdrKey) return async () => {};
  const key = world.hdrKey, original = await getSetting(key);
  if (!original) throw new Error('The original HDRI is missing from local storage; export cannot safely swap resolutions.');
  const url = (await phFiles(src.id)).hdri?.[res]?.hdr?.url;
  const r = url && await fetch(url);
  if (!r?.ok) throw new Error(`Could not download the ${res} HDRI for export`);
  const loaded = await loadHDR(new File([await r.blob()], src.id + '_' + res + '.hdr'), { persist: false });
  if (!loaded || !world.hdr) { await loadHDR(original, { persist: false }); world.hdrKey = key; throw new Error(`Could not activate the ${res} HDRI for export`); }
  return async () => { const restored = await loadHDR(original, { persist: false }); if (!restored) throw new Error('The original HDRI could not be restored after export.'); world.hdrKey = key; world.hdr = true; };
}
