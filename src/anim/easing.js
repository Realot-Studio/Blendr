// Interpolation curves. Smooth/linear/step are evaluated natively by Babylon (Hermite tangents / STEP keys);
// bounce, elastic and custom Bezier are baked into dense Babylon keys by tracks.js.
export const INTERPS = ['smooth', 'linear', 'step', 'bounce', 'elastic', 'custom'];
export const bezier = { p: [0.25, 0.1, 0.25, 1] };

export function cubicBezier(x, [a, b, c, d]) {
  let lo = 0, hi = 1, t = x;
  for (let i = 0; i < 24; i++) { t = (lo + hi) / 2; const X = 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * c + t * t * t; X < x ? lo = t : hi = t; }
  return 3 * (1 - t) * (1 - t) * t * b + 3 * (1 - t) * t * t * d + t * t * t;
}
export const bounce = x => { const q = 7.5625, d = 2.75; return x < 1 / d ? q * x * x : x < 2 / d ? q * (x -= 1.5 / d) * x + 0.75 : x < 2.5 / d ? q * (x -= 2.25 / d) * x + 0.9375 : q * (x -= 2.625 / d) * x + 0.984375; };
export const elastic = x => x <= 0 || x >= 1 ? x : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * 2.0944) + 1;
export function ease(mode, x) {
  switch (mode) {
    case 'linear': return x;
    case 'step': return 0;
    case 'smooth': return x * x * (3 - 2 * x);
    case 'bounce': return bounce(x);
    case 'elastic': return elastic(x);
    case 'custom': return cubicBezier(x, bezier.p);
    default: return x;
  }
}
