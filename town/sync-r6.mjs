// Keeps the editor and the town engine on ONE avatar source.
// engine/20_r6.js is the source of truth; this copies it into the editor's <script id="r6src"> block in ../index.html.
// It also re-bakes town/docs/*.md into index.html's TOWN_ASSETS (the editor reads those baked copies for town_help).
// Run after editing 20_r6.js or any town/docs/*.md:  node town/sync-r6.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, 'engine', '20_r6.js'), 'utf8');
if (/<\/script/i.test(src)) throw new Error('20_r6.js must not contain "</script"');
const idx = join(here, '..', 'index.html'); let html = readFileSync(idx, 'utf8');
const re = /(<script type="text\/plain" id="r6src">)[\s\S]*?(<\/script>)/;
if (!re.test(html)) throw new Error('r6src block not found in index.html');
html = html.replace(re, (_, a, b) => a + src + (src.endsWith('\n') ? '' : '\n') + b);
console.log('index.html r6src <- engine/20_r6.js (' + src.length + ' chars)');
for (const d of ['GUIDE', 'CAMERA', 'STORY', 'FIXES', 'DIRECTING']) {
  const f = join(here, 'docs', d + '.md'); if (!existsSync(f)) continue;
  const key = 'town/docs/' + d + '.md', b64 = gzipSync(readFileSync(f), { level: 9 }).toString('base64');
  const r = new RegExp('("' + key.replace(/[./]/g, '\\$&') + '":\\["gz",")[A-Za-z0-9+/=]*("\\])');
  if (r.test(html)) { html = html.replace(r, (_, a, b) => a + b64 + b); console.log('baked ' + key); } else console.log('not baked in index.html (skipped): ' + key);
}
writeFileSync(idx, html);
