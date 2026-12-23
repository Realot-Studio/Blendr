// Browser half of the Cloudflare relay link (see the relay's worker.js for the other end).
//   Claude --HTTPS--> https://<relay>/s/<secret>/mcp --Worker--> wss://<relay>/s/<secret>/ws --> this tab
// This file has no Babylon/editor imports on purpose, so it can be unit-tested in plain Node.
//
// Frames (JSON text):
//   we send    {t:'hello', name, tools, instructions}         on every (re)connect
//   we get     {t:'call', id, method:'tools/call', params:{name, arguments}}
//   we send    {t:'res', id, result}   or   {t:'err', id, error}
//   we send    'ping' every 25 s (Worker answers 'pong' without waking up)

export const SECRET_RE = /^[A-Za-z0-9_-]{16,64}$/;

/** 24 random bytes -> exactly 32 URL-safe characters (the Worker accepts 16-64 of [A-Za-z0-9_-]). */
export function newSecret() {
  const b = new Uint8Array(24); globalThis.crypto.getRandomValues(b);
  let s = ''; b.forEach(x => { s += String.fromCharCode(x); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const relayEndpoint = (baseURL, secret) => `${baseURL}/s/${secret}/mcp`;
export function relaySocketURL(baseURL, secret) {
  const u = new URL(baseURL);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.pathname = `${u.pathname.replace(/\/$/, '')}/s/${secret}/ws`; u.search = ''; u.hash = '';
  return u.href;
}

const text = t => ({ type: 'text', text: String(t) });
const mb = n => (n / 1048576).toFixed(2);

/** Turns what dispatchMcpTool returns into a real MCP tools/call result. */
export function toMcpResult(value, { download } = {}) {
  if (value && value.__error) return { isError: true, content: [text(value.__error)] };
  if (value && value.__imageDataUrl) {
    const m = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(value.__imageDataUrl);
    if (!m) return { isError: true, content: [text('Editor returned an invalid image data URL.')] };
    return { content: [{ type: 'image', data: m[2], mimeType: m[1] }, ...(value.name ? [text(value.name)] : [])], structuredContent: { mimeType: m[1], name: value.name || null } };
  }
  if (value && typeof Blob !== 'undefined' && value.__blob instanceof Blob) {
    const name = value.name || 'blendr-export.bin', size = value.__blob.size;
    // The relay is a pass-through and cannot host big files, so the file goes to the Downloads folder of the machine running the editor.
    try { if (!download) throw new Error('This editor cannot save files.'); download(value.__blob, name); }
    catch (e) { return { isError: true, content: [text(`${name} was rendered but could not be saved: ${e && e.message || e}`)] }; }
    return {
      content: [text(`${name} (${mb(size)} MB) was saved to the Downloads folder of the computer running Blendr Studio. The relay cannot send large files to the AI, so ask the user to open or share that file.`)],
      structuredContent: { savedToBrowserDownloads: true, name, mimeType: value.mime || value.__blob.type || null, size },
    };
  }
  const body = typeof value === 'string' ? value : JSON.stringify(value === undefined ? { ok: true } : value, null, 2);
  return { content: [text(body)], ...(value && typeof value === 'object' && !Array.isArray(value) ? { structuredContent: value } : {}) }; // spec: structuredContent must be an object
}

/**
 * Opens (and keeps open) the WebSocket to the relay.
 * onState gets: 'connecting' | 'connected' | 'reconnecting' | 'replaced' | 'closed'
 * `ready` resolves on the first successful open and rejects if the first attempt fails.
 */
export function connectRelay({ baseURL, secret, dispatch, tools = [], instructions = '', name = 'blendr-studio', onState = () => {}, download, WebSocketImpl = globalThis.WebSocket, pingMs = 25000 }) {
  if (!SECRET_RE.test(secret)) throw new Error('Relay secret must be 16-64 characters of A-Z a-z 0-9 _ -');
  let ws = null, stopped = false, attempt = 0, everOpened = false, hb = null, retry = null, chain = Promise.resolve();
  let resolveReady, rejectReady;
  const ready = new Promise((res, rej) => { resolveReady = res; rejectReady = rej; }); ready.catch(() => {});
  const emit = (s, detail) => { try { onState(s, detail); } catch (e) { /* UI listener errors must not break the link */ } };
  const stopHb = () => { if (hb) { clearInterval(hb); hb = null; } };

  function onCall(sock, m) {
    const reply = o => { try { if (sock.readyState === 1) sock.send(JSON.stringify(o)); } catch (e) { /* socket gone; the Worker fails the call itself */ } };
    // Tool calls run one at a time: several of them read/change app.selected, and renders are long.
    chain = chain.then(async () => {
      if (m.method !== 'tools/call') return reply({ t: 'err', id: m.id, error: `The editor does not handle ${m.method}` });
      let result;
      try { const args = { ...((m.params && m.params.arguments) || {}), requestId: `${name}:${String(m.id)}` }; result = toMcpResult(await dispatch(m.params && m.params.name, args), { download }); }
      catch (e) { result = { isError: true, content: [text((e && e.message) || e)] }; }
      reply({ t: 'res', id: m.id, result });
    }).catch(() => {});
  }

  function open() {
    emit(attempt ? 'reconnecting' : 'connecting');
    let sock;
    try { sock = new WebSocketImpl(relaySocketURL(baseURL, secret)); }
    catch (e) { stopped = true; emit('closed', { error: e }); rejectReady(e); return; }
    ws = sock;
    sock.onopen = () => {
      attempt = 0; everOpened = true;
      sock.send(JSON.stringify({ t: 'hello', name, tools, instructions }));
      stopHb(); hb = setInterval(() => { try { if (sock.readyState === 1) sock.send('ping'); } catch (e) {} }, pingMs);
      emit('connected'); resolveReady();
    };
    sock.onmessage = ev => {
      let m; try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : ''); } catch (e) { return; } // 'pong'
      if (m && m.t === 'call') onCall(sock, m);
    };
    sock.onerror = () => {};
    sock.onclose = ev => {
      stopHb();
      if (ws !== sock) return;
      if (stopped) return emit('closed');
      if (ev && ev.reason === 'replaced') { stopped = true; return emit('replaced'); }
      if (!everOpened) {
        stopped = true;
        const err = new Error(`Could not open a WebSocket to ${baseURL.replace(/^http/, 'ws')}/s/…/ws. Check the address, that the Worker is deployed, and that it is the https://…workers.dev URL.`);
        emit('closed', { error: err }); return rejectReady(err);
      }
      attempt++;
      emit('reconnecting');
      retry = setTimeout(open, Math.min(15000, 1000 * 2 ** Math.min(attempt, 4)));
    };
  }
  open();

  return {
    ready, secret, endpoint: relayEndpoint(baseURL, secret),
    close() { stopped = true; stopHb(); if (retry) clearTimeout(retry); try { ws && ws.close(1000, 'client closing'); } catch (e) {} emit('closed'); },
  };
}
