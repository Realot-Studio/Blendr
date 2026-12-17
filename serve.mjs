// Town Studio local server: serves this folder and gives the editor a tiny file API (zero dependencies, Node 18+).
//   node serve.mjs [port]      then open http://localhost:8765/index.html
import { createServer } from 'node:http';
import { createReadStream, statSync, readdirSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join, extname, normalize, sep, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = dirname(fileURLToPath(import.meta.url)), PORT = +(process.argv[2] || process.env.PORT || 8765);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
const WRITABLE = ['town/episodes/', 'town/exports/', 'town/music/', 'town/audio/', 'studio-brief/', 'studio/'];
const okOrigin = req => { const o = req.headers.origin; return !o || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o); };
const safe = rel => { const p = normalize(rel).replace(/\\/g, '/'); if (p.startsWith('..') || p.includes('/../') || p.startsWith('/')) return null; return join(ROOT, p); };
const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
const ls = (d, filter = () => true) => { try { return readdirSync(join(ROOT, d), { withFileTypes: true }).filter(filter).map(e => e.name).sort(); } catch { return []; } };
const files = d => { try { return readdirSync(join(ROOT, d)).filter(f => statSync(join(ROOT, d, f)).isFile()).sort().map(f => { const s = statSync(join(ROOT, d, f)); return { name: f, size: s.size, mtime: s.mtimeMs }; }); } catch { return []; } };
function list() {
  const episodes = ls('town/episodes', e => e.isDirectory()).map(slug => ({ slug, src: files(`town/episodes/${slug}/src`), voice: files(`town/episodes/${slug}/voice`).filter(f => f.name !== 'words.json'), config: existsSync(join(ROOT, 'town/episodes', slug, 'config.json')) }));
  return { episodes, exports: files('town/exports'), music: files('town/music'), audio: files('town/audio'), briefs: files('studio-brief'), scripts: files('studio'), port: PORT };
}
createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x'), path = decodeURIComponent(u.pathname);
    if (path === '/api/list') return json(res, 200, list());
    if (path.startsWith('/api/file/')) {
      if (!okOrigin(req)) return json(res, 403, { error: 'bad origin' });
      const rel = path.slice('/api/file/'.length), abs = safe(rel);
      if (!abs || !WRITABLE.some(w => rel.startsWith(w))) return json(res, 403, { error: 'path not writable: ' + rel });
      if (req.method === 'PUT') { const chunks = []; let n = 0; for await (const c of req) { n += c.length; if (n > 600e6) return json(res, 413, { error: 'too big' }); chunks.push(c); } mkdirSync(dirname(abs), { recursive: true }); writeFileSync(abs, Buffer.concat(chunks)); return json(res, 200, { ok: true, bytes: n, path: rel }); }
      if (req.method === 'DELETE') { rmSync(abs, { force: true, recursive: rel.split('/').length <= 3 }); return json(res, 200, { ok: true }); }
      return json(res, 405, { error: 'method' });
    }
    let rel = path === '/' ? 'index.html' : path.slice(1), abs = safe(rel);
    if (!abs) return json(res, 403, { error: 'forbidden' });
    let st; try { st = statSync(abs); } catch { return json(res, 404, { error: 'not found: ' + rel }); }
    if (st.isDirectory()) return json(res, 404, { error: 'directory' });
    const type = MIME[extname(abs).toLowerCase()] || 'application/octet-stream', range = req.headers.range;
    const h = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-store' };
    if (range) { const m = /bytes=(\d*)-(\d*)/.exec(range); let a = m[1] ? +m[1] : 0, b = m[2] ? +m[2] : st.size - 1; if (!m[1] && m[2]) { a = st.size - +m[2]; b = st.size - 1; } b = Math.min(b, st.size - 1); res.writeHead(206, { ...h, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 }); return createReadStream(abs, { start: a, end: b }).pipe(res); }
    res.writeHead(200, { ...h, 'content-length': st.size }); createReadStream(abs).pipe(res);
  } catch (e) { json(res, 500, { error: String(e.message || e) }); }
}).listen(PORT, '127.0.0.1', () => console.log(`Town Studio running: http://localhost:${PORT}/index.html   (Ctrl+C to stop)`));
