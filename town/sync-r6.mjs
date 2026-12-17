// Keeps the editor and the town engine on ONE avatar source.
// engine/20_r6.js is the source of truth; this copies it into the editor's <script id="r6src"> block in ../index.html.
// The guide and craft documents are read directly from the local server, so only the avatar source is mirrored.
// Run after editing engine/20_r6.js:  node town/sync-r6.mjs
import { readFileSync, writeFileSync } from 'node:fs';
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
writeFileSync(idx, html);
