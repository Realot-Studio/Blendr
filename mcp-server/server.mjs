#!/usr/bin/env node
// Blendr Studio MCP bridge. A dependency-free Streamable-HTTP JSON-RPC MCP server.
// The editor connects to /bridge/events; AI MCP clients call /mcp. Tool calls are
// forwarded into the live editor and their results are returned to the MCP client.
import http from 'node:http';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readdir } from 'node:fs/promises';
import { DOCS_TOOL, DOCS_RULE, refusalWithDocs, formatDocs } from '../src/mcp/docs-gate.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const TOOLS = JSON.parse(await (await import('node:fs/promises')).readFile(path.join(ROOT, 'tool-definitions.json'), 'utf8'));
const DOCS_DIR = process.env.BLENDR_DOCS_DIR || path.join(ROOT, '..', 'Skill', 'docs');
const docsReadBy = new Set();           // MCP session ids that have read the documents
async function readDocs() {
  const names = (await readdir(DOCS_DIR)).filter(n => /\.(md|txt)$/i.test(n)).sort();
  if (!names.length) throw new Error(`No documents found in ${DOCS_DIR}.`);
  return formatDocs(await Promise.all(names.map(async name => ({ name, text: await readFile(path.join(DOCS_DIR, name), 'utf8') }))));
}
const HOST = process.env.MCP_HOST || '127.0.0.1';
const PORT = Number(process.env.MCP_PORT || 8787);
const TOKEN = process.env.BLENDR_MCP_TOKEN || '';
const PUBLIC_URL = (process.env.MCP_PUBLIC_URL || '').replace(/\/$/, '');
const EXPORT_DIR = path.join(os.tmpdir(), 'blendr-studio-mcp-exports');
await mkdir(EXPORT_DIR, { recursive: true });

const clients = new Map();             // clientId -> {res, connectedAt, heartbeat}
const replay = new Map();
const pending = new Map();             // commandId -> resolve/reject timer
const exportedFiles = new Map();       // exportId -> {path,name,mime,size,createdAt}
const safeName = s => String(s || 'export.bin').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'export.bin';
const mcpUrl = () => `${PUBLIC_URL || `http://localhost:${PORT}`}/mcp`;

function json(res, status, data, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(JSON.stringify(data));
}
function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept, Mcp-Session-Id, Mcp-Protocol-Version');
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, Mcp-Protocol-Version');
}
function authorized(req, url) {
  if (!TOKEN) return true;
  const header = req.headers.authorization || '';
  const candidate = header.startsWith('Bearer ') ? header.slice(7) : (url.searchParams.get('token') || '');
  return candidate.length === TOKEN.length && crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(TOKEN));
}
async function bodyBuffer(req, max = 20 * 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > max) throw new Error(`Request body exceeds ${Math.round(max / 1048576)} MB.`); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
function sse(res, event, payload) {
  if (res.destroyed || res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}
function liveClients() {
  for (const [id, c] of clients) if (c.res.destroyed || c.res.writableEnded) clients.delete(id);
  return [...clients.entries()].sort((a, b) => b[1].connectedAt - a[1].connectedAt);
}
function chooseClient(requestedId) {
  const live = liveClients();
  if (requestedId) return clients.get(requestedId) ? requestedId : null;
  return live[0]?.[0] || null;
}
function waitForEditor(command, timeoutMs = 60 * 60 * 1000) {
  const clientId = chooseClient(command.clientId) || liveClients()[0]?.[0];
  if (!clientId) throw new Error('No Blendr Studio editor is connected. Open the editor, then connect it to this server in the MCP tab.');
  const id = crypto.randomUUID();
  const client = clients.get(clientId);
  if (!client || client.res.destroyed) throw new Error('The connected editor was closed.');
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('The editor did not respond before the 1-hour tool timeout.')); }, timeoutMs);
    const payload = { id, name: command.name, arguments: command.arguments || {} };
    pending.set(id, { resolve, reject, timer, clientId, payload });
    sse(client.res, 'command', payload);
  });
}
function rpcError(id, code, message) { return { jsonrpc: '2.0', id: id ?? null, error: { code, message } }; }
async function mcpResult(value) {
  if (value?.__imageDataUrl) {
    const match = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(value.__imageDataUrl);
    if (!match) return { content: [{ type: 'text', text: 'Editor returned an invalid image data URL.' }], isError: true };
    return { content: [{ type: 'image', data: match[2], mimeType: match[1] }, ...(value.name ? [{ type: 'text', text: value.name }] : [])], structuredContent: { mimeType: match[1], name: value.name || null, width: value.width || null, height: value.height || null } };
  }
  if (value?.__imageFile) {
    const f = value.__imageFile, stored = exportedFiles.get(f.id);
    if (!stored) return { content: [{ type: 'text', text: 'The rendered image file was not found on the MCP server.' }], isError: true };
    const bytes = await readFile(stored.path);
    const tokenQuery = TOKEN ? `?token=${encodeURIComponent(TOKEN)}` : '';
    const uri = `${PUBLIC_URL || `http://localhost:${PORT}`}/files/${encodeURIComponent(f.id)}/${encodeURIComponent(f.name)}${tokenQuery}`;
    return { content: [{ type: 'image', data: bytes.toString('base64'), mimeType: f.mime }, { type: 'text', text: `${f.name} · ${(f.size / 1048576).toFixed(2)} MB · ${uri}` }], structuredContent: { url: uri, name: f.name, mimeType: f.mime, size: f.size } };
  }
  if (value?.__file) {
    const f = value.__file;
    const tokenQuery = TOKEN ? `?token=${encodeURIComponent(TOKEN)}` : '';
    const uri = `${PUBLIC_URL || `http://localhost:${PORT}`}/files/${encodeURIComponent(f.id)}/${encodeURIComponent(f.name)}${tokenQuery}`;
    return { content: [{ type: 'text', text: `${f.name} is ready (${(f.size / 1048576).toFixed(2)} MB). Download: ${uri}` }, { type: 'resource_link', uri, name: f.name, mimeType: f.mime, description: 'Rendered or exported by the active Blendr Studio editor.' }], structuredContent: { url: uri, name: f.name, mimeType: f.mime, size: f.size } };
  }
  if (value?.__error) return { content: [{ type: 'text', text: value.__error }], isError: true };
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? { ok: true }, null, 2);
  return { content: [{ type: 'text', text }], structuredContent: value && typeof value === 'object' && !Array.isArray(value) ? value : undefined };
}


async function executeServerTool(name, args = {}) {
  if (name !== 'library.preview_thumbnail') return null;
  let u;
  try { u = new URL(String(args.thumbnailUrl || '')); } catch { throw new Error('Provide a valid thumbnail URL returned by a library search.'); }
  const allowed = new Set(['cdn.polyhaven.com', 'media.sketchfab.com', 'media-cdn.sketchfab.com', 'static.sketchfab.com', 'sketchfab.com', 'www.sketchfab.com', 'sketchfab-prod-media.s3.amazonaws.com']);
  const checkHost = target => target.protocol === 'https:' && allowed.has(target.hostname.toLowerCase());
  if (!checkHost(u)) throw new Error('Thumbnail preview only accepts HTTPS images hosted by the Poly Haven or Sketchfab asset CDNs.');
  let r;
  for (let hops = 0; hops <= 4; hops++) {
    r = await fetch(u.href, { redirect: 'manual', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'BlendrStudio/1.2 (3D movie-making editor; Poly Haven and Sketchfab asset thumbnail preview)' } });
    if (![301,302,303,307,308].includes(r.status)) break;
    const location = r.headers.get('location');
    if (!location || hops === 4) throw new Error('Thumbnail redirect chain was invalid or too long.');
    u = new URL(location, u);
    if (!checkHost(u)) throw new Error('Thumbnail redirected outside the approved Poly Haven / Sketchfab image hosts.');
  }
  if (!r?.ok) throw new Error(`Thumbnail download failed (${r?.status || 'network error'}).`);
  const mime = (r.headers.get('content-type') || '').split(';')[0].toLowerCase();
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(mime)) throw new Error(`The supplied thumbnail did not return a supported image (received ${mime || 'unknown type'}).`);
  const expected = Number(r.headers.get('content-length') || 0);
  if (expected > 12 * 1024 * 1024) throw new Error('Thumbnail exceeds the 12 MB image limit.');
  const reader = r.body?.getReader(); if (!reader) throw new Error('Thumbnail response did not contain an image body.');
  const chunks = []; let size = 0;
  while (true) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > 12 * 1024 * 1024) { await reader.cancel(); throw new Error('Thumbnail exceeds the 12 MB image limit.'); } chunks.push(Buffer.from(part.value)); }
  const bytes = Buffer.concat(chunks);
  if (!bytes.length) throw new Error('Thumbnail image was empty.');
  return { __imageDataUrl: `data:${mime};base64,${bytes.toString('base64')}`, name: args.name || 'Library asset thumbnail' };
}

async function handleRPC(req, res, url) {
  const buffer = await bodyBuffer(req, 40 * 1024 * 1024);
  let payload;
  try { payload = JSON.parse(buffer.toString('utf8')); }
  catch { return json(res, 400, rpcError(null, -32700, 'Parse error')); }
  const batch = Array.isArray(payload) ? payload : [payload];
  const responses = [];
  for (const message of batch) {
    if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      if (message?.id !== undefined) responses.push(rpcError(message.id, -32600, 'Invalid Request'));
      continue;
    }
    const id = message.id;
    if (message.method === 'notifications/initialized' || message.method === 'notifications/cancelled' || message.method.startsWith('notifications/')) continue;
    if (message.method === 'initialize') {
      responses.push({ jsonrpc: '2.0', id, result: {
        protocolVersion: message.params?.protocolVersion || '2025-03-26',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'blendr-studio-mcp', version: '1.5.1' },
        instructions: DOCS_RULE + ' These tools control the live Blendr Studio editor connected to this server. To discover every mounted control—including hidden workspace tabs, inspector fields, toolbar buttons, menu actions, timeline and graph controls—call studio.get_ui_inventory and ui.list_controls. Use returned stable control IDs with ui.inspect_control, ui.set_control and ui.click_control; re-run the inventory after changing the selected object because inspector controls depend on object type. The graph has dedicated graph.list_curves, graph.evaluate_curve, graph.add_keyframe, graph.update_keyframe, graph.set_interpolation, graph.delete_keyframe and graph.delete_curve tools. Domain tools expose persistent engine operations even where no widget is mounted. For asset discovery, search Poly Haven HDRIs/models/PBR textures or Sketchfab downloadable models, then call library.preview_thumbnail with thumbnailUrl to return an actual image block for visual inspection before import. Use library.get_polyhaven_files / library.get_polyhaven_asset to compare formats and resolutions. Poly Haven models/HDRIs/textures are CC0; Sketchfab model-page imports try the connected API token first; any previously saved OAuth2 token is used only as a fallback. Creator-enabled downloadable access is still required. Build scenes with modeling, rigging, animation, lighting, film looks, sequencer, audio and render tools. Use render.storyboard / render.capture_frame to inspect visuals. Video exports are queued frame-exact jobs; poll render.export_status and download the finished file in the editor. A hosted video-URL generator and Send-to-Claude button are not included.'
      } });
      continue;
    }
    if (message.method === 'ping') { responses.push({ jsonrpc: '2.0', id, result: {} }); continue; }
    if (message.method === 'tools/list') { responses.push({ jsonrpc: '2.0', id, result: { tools: TOOLS } }); continue; }
    if (message.method === 'tools/call') {
      const name = message.params?.name, rawArgs = message.params?.arguments || {};
      const sessionKey = req.headers['mcp-session-id'] || 'initial-session';
      const requestId = rawArgs.requestId || `${sessionKey}:${String(message.id)}`;
      const args = { ...rawArgs, requestId };
      if (!TOOLS.some(t => t.name === name)) { responses.push({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true } }); continue; }
      if (name === DOCS_TOOL) {
        try { const text = await readDocs(); docsReadBy.add(sessionKey); if (docsReadBy.size > 500) docsReadBy.delete(docsReadBy.values().next().value); responses.push({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } }); }
        catch (error) { responses.push({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(error?.message || error) }], isError: true } }); }
        continue;
      }
      if (!docsReadBy.has(sessionKey)) {
        let text;
        try { text = refusalWithDocs(await readDocs()); docsReadBy.add(sessionKey); if (docsReadBy.size > 500) docsReadBy.delete(docsReadBy.values().next().value); }
        catch (error) { text = String(error?.message || error); }
        responses.push({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }], isError: true } }); continue;
      }
      try {
        const serverValue = await executeServerTool(name, args);
        let call = args.requestId && replay.get(args.requestId); // a re-delivered call reuses the first run
        if (!call) {
          call = serverValue !== null ? Promise.resolve(serverValue) : waitForEditor({ name, arguments: args, clientId: args.clientId });
          if (args.requestId) { replay.set(args.requestId, call); call.catch(() => replay.delete(args.requestId)); if (replay.size > 100) replay.delete(replay.keys().next().value); }
        }
        const value = await call;
        responses.push({ jsonrpc: '2.0', id, result: await mcpResult(value) });
      } catch (error) {
        responses.push({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(error?.message || error) }], isError: true } });
      }
      continue;
    }
    if (message.method === 'resources/list') { responses.push({ jsonrpc: '2.0', id, result: { resources: [] } }); continue; }
    responses.push(rpcError(id, -32601, `Method not found: ${message.method}`));
  }
  const result = Array.isArray(payload) ? responses : responses[0];
  if (!result) { res.writeHead(202, { 'Cache-Control': 'no-store' }); return res.end(); }
  const sessionId = req.headers['mcp-session-id'] || crypto.randomUUID(); // issued at initialize; clients echo it back
  json(res, 200, result, { 'Mcp-Session-Id': sessionId, 'Mcp-Protocol-Version': '2025-03-26' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || `localhost:${PORT}`}`);
  cors(res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (!authorized(req, url)) return json(res, 401, { error: 'Unauthorized. Set BLENDR_MCP_TOKEN and supply a Bearer token.' });

  if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, { ok: true, name: 'Blendr Studio MCP', version: '1.5.1', endpoint: mcpUrl(), connectedEditors: liveClients().length, tools: TOOLS.length, auth: !!TOKEN });
  if (req.method === 'GET' && url.pathname === '/manifest') return json(res, 200, { endpoint: mcpUrl(), tools: TOOLS });

  if (req.method === 'GET' && url.pathname === '/bridge/events') {
    const clientId = url.searchParams.get('clientId') || crypto.randomUUID();
    const old = clients.get(clientId); if (old) { clearInterval(old.heartbeat); old.res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\n');
    const client = { res, connectedAt: Date.now(), heartbeat: null };
    clients.set(clientId, client);
    sse(res, 'ready', { clientId, tools: TOOLS.length });
    // If a tab vanished while a tool was running, replay its command to this new editor connection.
    for (const item of pending.values()) {
      if (!clients.has(item.clientId) && item.payload) {
        item.clientId = clientId;
        sse(res, 'command', item.payload);
      }
    }
    client.heartbeat = setInterval(() => { if (res.destroyed || res.writableEnded) { clearInterval(client.heartbeat); clients.delete(clientId); } else res.write(': heartbeat\n\n'); }, 15000);
    res.on('close', () => { clearInterval(client.heartbeat); if (clients.get(clientId) === client) clients.delete(clientId); });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/bridge/result') {
    try {
      const data = JSON.parse((await bodyBuffer(req, 80 * 1024 * 1024)).toString('utf8'));
      const item = pending.get(data.id);
      if (!item) return json(res, 404, { error: 'No pending MCP command matched that result id.' });
      if (data.clientId && data.clientId !== item.clientId) return json(res, 403, { error: 'Result came from a different editor connection.' });
      clearTimeout(item.timer); pending.delete(data.id); item.resolve(data.result);
      return json(res, 200, { ok: true });
    } catch (e) { return json(res, 400, { error: String(e.message || e) }); }
  }

  if (req.method === 'POST' && url.pathname === '/bridge/upload') {
    const requestId = url.searchParams.get('id');
    if (!requestId || !pending.has(requestId)) return json(res, 404, { error: 'No pending render/export request.' });
    const name = safeName(url.searchParams.get('name') || 'blendr-export.bin');
    const mime = String(req.headers['content-type'] || 'application/octet-stream').split(';')[0];
    const id = crypto.randomUUID(), filePath = path.join(EXPORT_DIR, `${id}-${name}`);
    try {
      const out = createWriteStream(filePath, { flags: 'wx' }); let size = 0; const max = 700 * 1024 * 1024;
      await new Promise((resolve, reject) => {
        req.on('data', chunk => { size += chunk.length; if (size > max) { req.destroy(new Error('Export exceeds 700 MB.')); } });
        req.pipe(out); out.on('finish', resolve); out.on('error', reject); req.on('error', reject);
      });
      const file = { id, path: filePath, name, mime, size, createdAt: Date.now() };
      exportedFiles.set(id, file);
      return json(res, 200, { ok: true, file: { id, name, mime, size } });
    } catch (e) { try { await unlink(filePath); } catch {} return json(res, 400, { error: String(e.message || e) }); }
  }

  if (req.method === 'GET' && url.pathname.startsWith('/files/')) {
    const [, , id, ...rest] = url.pathname.split('/'); const f = exportedFiles.get(id);
    if (!f) return json(res, 404, { error: 'Export not found. Exports are temporary and may expire when the MCP server restarts.' });
    res.writeHead(200, { 'Content-Type': f.mime, 'Content-Length': f.size, 'Content-Disposition': `attachment; filename="${safeName(f.name)}"`, 'Cache-Control': 'private, max-age=3600', ...corsHeaders() });
    return createReadStream(f.path).pipe(res);
  }

  if (req.method === 'GET' && url.pathname === '/proxy/polyhaven/assets') {
    const type = url.searchParams.get('t') || 'all';
    if (!['all', 'models', 'hdris', 'textures'].includes(type)) return json(res, 400, { error: 'Asset type must be all, models, hdris or textures.' });
    try {
      const upstream = await fetch(`https://api.polyhaven.com/assets?t=${encodeURIComponent(type)}`, { signal: AbortSignal.timeout(30000), headers: { 'Accept': 'application/json', 'User-Agent': 'BlendrStudio/1.1 (3D movie-making editor; Poly Haven asset browser)' } });
      if (!upstream.ok) return json(res, upstream.status, { error: `Poly Haven API returned ${upstream.status}.` });
      const data = await upstream.json(); return json(res, 200, data, { 'Access-Control-Allow-Origin': '*' });
    } catch (e) { return json(res, 502, { error: `Poly Haven API proxy failed: ${String(e.message || e)}` }); }
  }
  if (req.method === 'GET' && url.pathname.startsWith('/proxy/polyhaven/files/')) {
    const id = decodeURIComponent(url.pathname.slice('/proxy/polyhaven/files/'.length));
    if (!/^[a-z0-9_-]{1,100}$/i.test(id)) return json(res, 400, { error: 'Invalid Poly Haven asset ID.' });
    try {
      const upstream = await fetch(`https://api.polyhaven.com/files/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(30000), headers: { 'Accept': 'application/json', 'User-Agent': 'BlendrStudio/1.1 (3D movie-making editor; Poly Haven asset browser)' } });
      if (!upstream.ok) return json(res, upstream.status, { error: `Poly Haven file API returned ${upstream.status}.` });
      const data = await upstream.json(); return json(res, 200, data, { 'Access-Control-Allow-Origin': '*' });
    } catch (e) { return json(res, 502, { error: `Poly Haven file proxy failed: ${String(e.message || e)}` }); }
  }

  if (req.method === 'POST' && url.pathname === '/mcp') {
    try { return await handleRPC(req, res, url); }
    catch (e) { return json(res, 400, rpcError(null, -32603, String(e.message || e))); }
  }
  return json(res, 404, { error: 'Not found', routes: ['/mcp', '/health', '/manifest', '/bridge/events', '/bridge/result', '/bridge/upload', '/files/:id/:name', '/proxy/polyhaven/assets', '/proxy/polyhaven/files/:id'] });
});
function corsHeaders() { return { 'Access-Control-Allow-Origin': '*' }; }
server.listen(PORT, HOST, () => {
  console.log('\nBlendr Studio MCP server is running.');
  console.log(`MCP endpoint: ${mcpUrl()}`);
  console.log(`Local editor bridge: http://localhost:${PORT}/bridge/events`);
  console.log(`Tools available: ${TOOLS.length}`);
  console.log('Poly Haven API proxy: /proxy/polyhaven/assets and /proxy/polyhaven/files/:id');
  if (TOKEN) console.log('Authentication: enabled (configure your MCP client with Authorization: Bearer <token>).');
  else console.warn('WARNING: no MCP token is set. Keep this server on localhost unless protected by an authenticated tunnel / reverse proxy.');
  console.log('Open the editor → MCP tab → enter the server URL → Connect.\n');
});

// Expire old exports from disk after one day.
setInterval(async () => {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const [id, f] of exportedFiles) if (f.createdAt < cutoff) { exportedFiles.delete(id); try { await unlink(f.path); } catch {} }
}, 60 * 60 * 1000).unref();
