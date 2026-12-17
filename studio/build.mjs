// Rebuild the browser app from its editable source files.
// Inlines the unified World bridge, Studio UI/router and current owner-editable rule defaults.
// Run from this folder or project root: node studio/build.mjs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const brief = {};
for (const f of readdirSync(join(root, 'studio-brief')).filter(f => /\.(md|txt)$/i.test(f)).sort()) {
  brief[f] = readFileSync(join(root, 'studio-brief', f), 'utf8');
}
let js = readFileSync(join(root, 'studio', 'studio.js'), 'utf8')
  .replace('/*__BRIEF_DEFAULT__*/{}', JSON.stringify(brief).replace(/<\//g, '<\\/'));
if (/<\/script/i.test(js)) throw new Error('studio.js must not contain "</script"');
let bridge = readFileSync(join(root, 'town', 'town-bridge.js'), 'utf8')
  .replace(/<\/script/gi, '<\\/script');
const idx = join(root, 'index.html');
let html = readFileSync(idx, 'utf8');
const bridgeBlock = '<script id="town-bridge">\n' + bridge + '\n</script>';
const studioBlock = '<script id="studio-layer">' + js + '</script>';
function replaceBlock(source, id, block) {
  const startTag = '<script id="' + id + '">';
  const start = source.indexOf(startTag);
  if (start < 0) throw new Error('Missing <script id="' + id + '"> in index.html');
  const end = source.indexOf('</script>', start);
  if (end < 0) throw new Error('Missing closing </script> for ' + id);
  return source.slice(0, start) + block + source.slice(end + 9);
}
html = replaceBlock(html, 'town-bridge', bridgeBlock);
html = replaceBlock(html, 'studio-layer', studioBlock);
writeFileSync(idx, html);
console.log('Unified app rebuilt: town bridge (' + bridge.length + ' chars), Studio layer (' + js.length + ' chars), ' + Object.keys(brief).length + ' editable rule files.');
