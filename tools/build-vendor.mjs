// Bundles only the Babylon.js modules the app imports (plus JSZip) into vendor/*.js (ES modules, offline).
// Usage: npm run build:vendor
import { build } from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
// Babylon marks its scene-component / loader registration files as side-effect-free; they must run, so force them in.
const keepSideEffects = { name: 'keep-side-effects', setup(b) {
  b.onResolve({ filter: /^@babylonjs\/(core|loaders)\/.*\.js$/ }, async args => {
    if (args.pluginData || !/babylon-entry\.js$/.test(args.importer) || args.kind !== 'import-statement') return;
    const r = await b.resolve(args.path, { importer: args.importer, resolveDir: args.resolveDir, kind: args.kind, pluginData: 1 });
    return r.errors.length ? r : { ...r, sideEffects: true };
  });
} };
const common = { bundle: true, format: 'esm', minify: true, legalComments: 'none', logLevel: 'info', target: 'es2022' };
await build({ ...common, plugins: [keepSideEffects], entryPoints: [path.join(root, 'tools/babylon-entry.js')], outfile: path.join(root, 'vendor/babylon.js') });
await build({ ...common, entryPoints: [path.join(root, 'tools/jszip-entry.js')], outfile: path.join(root, 'vendor/jszip.js') });
for (const f of fs.readdirSync(path.join(root, 'vendor'))) console.log(f, (fs.statSync(path.join(root, 'vendor', f)).size / 1048576).toFixed(2) + ' MB');
