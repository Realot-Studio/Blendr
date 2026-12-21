// Atlas painting + geometry builders shared by the live engine and the thumbnail renderer (no Babylon here).
import { itemById, defaultColors } from './library.js';

export const KIND = { torso: 'torso', armL: 'arm', armR: 'arm', legL: 'leg', legR: 'leg', head: 'head' };
// nominal Roblox-like proportions in torso-width units (matches the default character)
export const NOMINAL = { head: { w: 11.9, h: 12.6, d: 11.9 }, torso: { w: 20, h: 20, d: 10 }, armL: { w: 10, h: 20, d: 10 }, armR: { w: 10, h: 20, d: 10 }, legL: { w: 10, h: 20, d: 10 }, legR: { w: 10, h: 20, d: 10 } };
const CELLS = [['front', 0, 0], ['back', 1, 0], ['right', 2, 0], ['left', 0, 1], ['top', 1, 1], ['bottom', 2, 1]];
export const CELL_INDEX = Object.fromEntries(CELLS.map(([n, c, r]) => [n, [c, r]]));
export const atlasSize = dims => { const cw = 256, ch = Math.round(Math.max(128, Math.min(512, 256 * dims.h / dims.w))); return { cw, ch, w: cw * 3, h: ch * 2 }; };
const mk = (w, h) => { if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; } return new OffscreenCanvas(w, h); };

/** Paint every cell of one part's atlas into `canvas` (created when omitted). dims = real extents {w,h,d} of the part. */
export function paintAtlas(item, partKey, colors, dims, { canvas = null, ref = 20 } = {}) {
  const sh = item.shell; if (!sh?.paint) return null;
  const { cw, ch, w, h } = atlasSize(dims), cv = canvas || mk(w, h), g = cv.getContext('2d'); g.clearRect(0, 0, w, h);
  const kind = KIND[partKey], left = partKey.endsWith('L');
  for (const [cell, col, row] of CELLS) {
    const fw = cell === 'right' || cell === 'left' ? dims.d : dims.w, fh = cell === 'top' || cell === 'bottom' ? dims.d : dims.h, ar = fh / fw;
    let sem = cell; if (cell === 'right') sem = left || kind === 'torso' ? 'outer' : 'inner'; if (cell === 'left') sem = left && kind !== 'torso' ? 'inner' : 'outer'; if (kind === 'torso' && cell === 'left') sem = 'inner';
    g.save(); g.beginPath(); g.rect(col * cw, row * ch, cw, ch); g.clip(); g.translate(col * cw, row * ch); g.scale(cw, ch / ar);
    try { sh.paint(g, { part: partKey, kind, cell: sem, ar, pw: fw / ref, c: colors }); } catch (e) { console.warn('paint', item.id, partKey, cell, e); }
    g.restore();
  }
  return cv;
}
/** Geometry accessories for an item as {partKey: Batch}. dims: {head:{h,d},torso:{h,d},arm:{h,d},leg:{h,d}} normalised to each part's width. */
export function buildGeo(item, colors, dims) { try { return item.build ? item.build({ c: colors, dims }, colors) || {} : {}; } catch (e) { console.warn('build', item.id, e); return {}; } }
export const normDims = real => { const n = k => ({ h: real[k].h / real[k].w, d: real[k].d / real[k].w }); return { head: n('head'), torso: n('torso'), arm: n('armL'), leg: n('legL') }; };
export const NOMINAL_NORM = normDims(NOMINAL);
