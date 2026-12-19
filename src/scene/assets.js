// Asset library: imported images / audio / 3D models kept as Blobs so they can be re-used and saved with projects.
import { app, bus, uid, status } from '../core/app.js';

export const assets = new Map(); // id -> {id,name,type:'image'|'audio'|'model',mime,blob,url}

export function addAsset({ id, name, type, blob, mime }) {
  const a = { id: id || uid('a'), name, type, blob, mime: mime || blob.type, url: URL.createObjectURL(blob) };
  assets.set(a.id, a); bus.emit('assets'); return a;
}
export function removeAsset(id) { const a = assets.get(id); if (a) { URL.revokeObjectURL(a.url); assets.delete(id); bus.emit('assets'); } }
export function clearAssets() { assets.forEach(a => URL.revokeObjectURL(a.url)); assets.clear(); bus.emit('assets'); }

export const IMAGE_TYPES = /\.(png|jpe?g|webp|gif|bmp)$/i;
export const MODEL_TYPES = /\.(glb|gltf|obj|stl|zip)$/i;
export const AUDIO_TYPES = /\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i;

export async function importImageFile(file) {
  if (!IMAGE_TYPES.test(file.name) && !file.type.startsWith('image/')) throw new Error(`${file.name}: not an image (PNG, JPEG, WebP, GIF)`);
  if (file.size > 64 * 1048576) throw new Error(`${file.name}: image larger than 64 MB`);
  return addAsset({ name: file.name, type: 'image', blob: file });
}
export const blobToDataURL = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
export async function dataURLToBlob(u) { return await (await fetch(u)).blob(); }
