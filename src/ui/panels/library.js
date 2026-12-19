// Library tab: Sketchfab (paste API token → Connect → search) and Poly Haven (models + HDRIs). Click "Add" or drag a card into the viewport.
import { app, bus, status } from '../../core/app.js';
import { $, el, row, hint, button, select, checkbox, textInput } from '../../core/dom.js';
import { registerPanel } from '../shell.js';
import { sketchfab, savedToken, saveToken, sfConnect, sfSetDownloadToken, sfDisconnect, sfSearch, phList, phFilter, phTexture, addToScene, importLibraryUrl, initViewportDrop } from '../../library/online.js';

const S = { src: 'sketchfab', q: '', sort: '-relevance', items: [], next: null, all: [], shown: 0, res: '1k', loading: false, remember: !!savedToken() };
const PAGE = 24;

registerPanel({ id: 'library', title: 'Online library', tab: ['Library'],
  build(b, p) {
    initViewportDrop($('#vp'));
    p.conn = el('div'); p.bar = el('div'); p.grid = el('div', { class: 'libgrid' }); p.state = el('div', { class: 'libstate' }); p.more = el('div');
    b.append(row('Source', select([['sketchfab', 'Sketchfab models'], ['ph-models', 'Poly Haven models (CC0)'], ['ph-hdris', 'Poly Haven HDRIs (CC0)'], ['ph-textures', 'Poly Haven PBR textures (CC0)']], S.src, v => { S.src = v; S.q = ''; S.items = []; S.next = null; S.all = []; S.shown = 0; draw(p); if (v !== 'sketchfab') load(p, true); })),
      p.conn, p.bar, p.state, p.grid, p.more,       hint('Browse Poly Haven HDRIs, models and PBR texture sets, or search Sketchfab models. Connect the editor to its MCP companion server before using Poly Haven. Preview thumbnails before importing. Direct GLB/GLTF/OBJ/STL/ZIP URLs are supported. Sketchfab page downloads require creator-enabled downloads and your own OAuth2 download authorization. Powered by Poly Haven and Sketchfab.'));
    bus.on('library', () => draw(p)); draw(p);
  } });

function setBusy(p, on, msg) { S.loading = on; p.state.textContent = on ? (msg || 'Loading…') : p.state.textContent; }
const fail = (p, e) => { S.loading = false; p.state.textContent = ''; status(e.message, true); console.error(e); p.state.textContent = e.message; draw(p, true); };

async function load(p, reset) {
  if (S.loading) return; setBusy(p, true, 'Loading…');
  try {
    if (S.src === 'sketchfab') { const r = await sfSearch(S.q, reset ? null : S.next, S.sort); S.items = reset ? r.items : S.items.concat(r.items); S.next = r.next; }
    else { if (reset || !S.all.length) S.all = phFilter(await phList(S.src === 'ph-models' ? 'models' : S.src === 'ph-textures' ? 'textures' : 'hdris'), S.q); if (reset) S.shown = 0; S.shown = Math.min(S.all.length, S.shown + PAGE); S.items = S.all.slice(0, S.shown); S.next = S.shown < S.all.length; }
    S.loading = false; p.state.textContent = S.items.length ? '' : 'No results.'; draw(p, true);
  } catch (e) { fail(p, e); }
}

function draw(p, keepState) {
  p.conn.textContent = ''; p.bar.textContent = ''; p.grid.textContent = ''; p.more.textContent = '';
  if (S.src === 'sketchfab' && !sketchfab.user) {
    const t = el('input', { type: 'password', placeholder: 'Paste Sketchfab API token', value: savedToken(), style: { width: '100%' }, autocomplete: 'off', spellcheck: false });
    const go = async () => { try { setBusy(p, true, 'Connecting…'); await sfConnect(t.value); saveToken(S.remember ? t.value.trim() : ''); S.loading = false; await load(p, true); } catch (e) { fail(p, e); } };
    t.onkeydown = e => e.key === 'Enter' && go();
    p.conn.append(el('div', { class: 'f' }, t), row('', checkbox(S.remember, v => (S.remember = v)), el('span', { text: 'Remember on this device' }), button('Connect', go)),
      hint('Sketchfab ▸ Settings ▸ Password & API ▸ API token (not OAuth). All downloadable, non-paid models are shown (no license filtering); downloads arrive as glTF archives or GLB files. Check each model’s usage terms and keep attribution where required.'));
  } else if (S.src === 'sketchfab') {
    const oauth = el('input', { type: 'password', placeholder: 'Optional Sketchfab OAuth2 access token for model downloads', value: '', style: { width: '100%' }, autocomplete: 'off', spellcheck: false });
    const enableDownloads = async () => { try { setBusy(p, true, 'Verifying download access…'); await sfSetDownloadToken(oauth.value); oauth.value = ''; S.loading = false; p.state.textContent = 'Sketchfab downloads are authorized.'; draw(p, true); } catch (e) { fail(p, e); } };
    oauth.onkeydown = e => e.key === 'Enter' && enableDownloads();
    p.conn.append(row('Sketchfab', el('span', { class: 'chip', text: '● ' + (sketchfab.user.displayName || sketchfab.user.username) }), button('Disconnect', () => { sfDisconnect(); S.items = []; draw(p); })), el('div', { class: 'f' }, oauth), row('', button('Enable model downloads', enableDownloads), hint(sketchfab.downloadToken ? 'OAuth access is active for this editor session.' : 'Search uses your API token. Downloads use a separate OAuth2 access token issued by Sketchfab. This token is kept in memory for this session only.')));
  }
  const ready = S.src !== 'sketchfab' || sketchfab.user;
  if (ready) {
    const q = textInput(S.q, () => 0, { placeholder: S.src === 'sketchfab' ? 'Search models…' : 'Filter…' }); q.onkeydown = e => { if (e.key === 'Enter') { S.q = q.value; load(p, true); } };
    const items = [button('Search', () => { S.q = q.value; load(p, true); })];
    if (S.src === 'sketchfab') items.unshift(select([['-relevance', 'Relevance'], ['-likeCount', 'Most liked'], ['-viewCount', 'Most viewed'], ['-publishedAt', 'Newest']], S.sort, v => { S.sort = v; S.next = null; }));
    if (S.src !== 'sketchfab') items.unshift(select(['1k', '2k', '4k'], S.res, v => (S.res = v)));
    p.bar.append(row('', q, ...items));
  }
  const link = textInput('', () => 0, { placeholder: 'Paste a GLB, GLTF, OBJ, STL, ZIP or Sketchfab link…' });
  link.onkeydown = e => { if (e.key === 'Enter') importLink(link.value); };
  const importLink = async value => { if (!value.trim()) return; try { setBusy(p, true, 'Downloading model…'); await importLibraryUrl(value); S.loading = false; p.state.textContent = ''; } catch (e) { fail(p, e); } };
  p.bar.append(row('Import link', link, button('Import', () => importLink(link.value))));
  if (!keepState) p.state.textContent = '';
  S.items.forEach(it => {
    const img = el('img', { src: it.thumb || '', alt: it.name, loading: 'lazy', draggable: false });
    const card = el('div', { class: 'libcard', draggable: true, title: `${it.name}\n${it.author || ''} · ${it.license || ''}` }, img,
      el('div', { class: 'lt' }, el('b', { text: it.name }), el('span', { text: [it.author, it.license, it.format || (it.kind === 'hdris' ? 'HDR' : 'glTF'), it.downloadable ? 'Free download' : ''].filter(Boolean).join(' · ') })),
      button(it.kind === 'hdris' ? 'Use as sky' : it.kind === 'textures' ? 'Import PBR maps' : 'Add to scene', async () => { card.classList.add('busy'); try { if (it.kind === 'textures') await phTexture(it, S.res, app.selected?.getTotalVertices ? app.selected : null); else await addToScene(it, { res: S.res }); } catch (e) { status(e.message, true); } card.classList.remove('busy'); }));
    card.addEventListener('dragstart', e => { e.dataTransfer.setData('application/x-blendr-lib', JSON.stringify(it)); e.dataTransfer.effectAllowed = 'copy'; });
    p.grid.append(card);
  });
  if (S.next && S.items.length) p.more.append(button(S.loading ? 'Loading…' : 'Show more', () => load(p, false)));
}
