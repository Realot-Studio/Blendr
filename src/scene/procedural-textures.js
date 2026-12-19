// Small offline procedural texture studio. Generated maps are PNG blobs and become normal
// project assets, so they are saved inside .blendr files and work without network access.
import { addAsset } from './assets.js';
import { assignImage } from './materials.js';
import { bus, status } from '../core/app.js';

const TYPES = ['checker', 'grid', 'stripes', 'gradient', 'noise', 'brick', 'wood', 'fabric', 'stone', 'metal'];
export const proceduralTextureTypes = () => [...TYPES];
const clamp = n => Math.max(0, Math.min(255, Math.round(n)));
const hex = s => { const t = String(s || '#ffffff').replace('#', ''); const v = t.length === 3 ? t.split('').map(c => c + c).join('') : t; return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)]; };
const mix = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t);
function hash(x, y, seed) { let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; }

export async function generateProceduralTexture({ type = 'checker', name, colorA = '#c7c7c7', colorB = '#242832', size = 1024, scale = 8, seed = 12, slot = 'albedo', mesh = null } = {}) {
  if (!TYPES.includes(type)) throw new Error(`Unknown texture type. Choose: ${TYPES.join(', ')}`);
  size = Math.max(64, Math.min(2048, Math.round(Number(size) || 1024)));
  scale = Math.max(1, Math.min(64, Math.round(Number(scale) || 8)));
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const img = ctx.createImageData(size, size), a = hex(colorA), b = hex(colorB);
  const brickW = Math.max(8, Math.floor(size / scale)), brickH = Math.max(6, Math.floor(brickW * 0.5));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4, nx = x / size, ny = y / size;
    let col = a;
    if (type === 'checker' || type === 'grid') {
      const cell = Math.floor(nx * scale) + Math.floor(ny * scale);
      col = (cell & 1) ? b : a;
      if (type === 'grid') { const line = Math.min((x % brickW), brickW - (x % brickW), (y % brickW), brickW - (y % brickW)) < Math.max(1, size / 280); if (line) col = b; }
    } else if (type === 'stripes') col = (Math.floor(nx * scale * 2) & 1) ? b : a;
    else if (type === 'gradient') col = mix(a, b, ny);
    else if (type === 'noise' || type === 'stone' || type === 'fabric') {
      const n = hash(x, y, seed), broad = hash(Math.floor(x / 17), Math.floor(y / 17), seed + 7);
      let t = type === 'fabric' ? (Math.sin(x * 0.42) * 0.04 + Math.cos(y * 0.42) * 0.04 + n * 0.22) : (n * 0.55 + broad * 0.45);
      if (type === 'stone') t = Math.pow(t, 1.7);
      col = mix(a, b, Math.max(0, Math.min(1, t)));
    } else if (type === 'brick') {
      const row = Math.floor(y / brickH), shift = row % 2 ? brickW / 2 : 0, localX = (x + shift) % brickW, localY = y % brickH;
      const mortar = localX < Math.max(2, size / 220) || localY < Math.max(2, size / 220);
      const shade = 0.82 + hash(Math.floor(x / brickW), row, seed) * 0.18;
      col = mortar ? b : a.map(v => v * shade);
    } else if (type === 'wood') {
      const wave = Math.sin((y / size * scale * 8 + Math.sin(x / size * 15) * 0.3) * Math.PI);
      const ring = (Math.sin(x / size * 46 + Math.sin(y / size * 21) * 2) + wave) * 0.5 + 0.5;
      col = mix(a, b, Math.max(0, Math.min(1, ring * 0.42 + hash(x >> 2, y >> 2, seed) * 0.22)));
    } else if (type === 'metal') {
      const brushed = 0.82 + hash(x >> 2, y, seed) * 0.12 + Math.sin(y * 0.12) * 0.04;
      col = a.map(v => v * brushed);
    }
    img.data[i] = clamp(col[0]); img.data[i + 1] = clamp(col[1]); img.data[i + 2] = clamp(col[2]); img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const blob = await new Promise((resolve, reject) => c.toBlob(v => v ? resolve(v) : reject(new Error('Could not encode the procedural texture.')), 'image/png'));
  const asset = addAsset({ name: name || `${type}-${size}.png`, type: 'image', blob, mime: 'image/png' });
  if (mesh) assignImage(mesh, slot, asset.id);
  bus.emit('assets'); status(`Created ${asset.name}${mesh ? ` and assigned it to ${mesh.name}` : ''}`);
  return { ...asset, blob: undefined, url: asset.url };
}
