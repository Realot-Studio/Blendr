// ---------- render (visual-only test: no captions) ----------
snapKeysToCuts(SHOTS);
window.renderAt = tReal => {
  const t = clamp(tReal, 0, DURATION - 1e-4);
  let sh = SHOTS[0]; for (const s of SHOTS) if (s.t0 <= t) sh = s;
  setTime(sh.time || 'day');
  for (const p of PROPS) p.update(t);
  lb_setBoard(t >= tSneeze - 0.05 && t < tGrand - 0.2 ? (t < tTen + 0.9 ? 1 : -1) : t >= tWhisper - 0.1 && t < tSneeze - 0.05 ? 0 : t >= tLaugh && t < tArrest + 0.8 ? 2 : -1);
  pillW.group.visible = t < tFive + 1.5; pillS.group.visible = t < tTen + 1.5;
  for (const A of ACTORS) poseActor(A, t);
  shotCam(sh, t);
  renderPost(null);
  og.clearRect(0, 0, VW, VH);
};
window.DURATION = DURATION;
window.CUTS = SHOTS.slice(1).map(s => s.t0);
window.EVENTS = { cuts: window.CUTS, duration: DURATION, words: WORDS.length, sfx: [] };
window.PREVIEW_TIMES = SHOTS.map(s => (s.t0 + s.t1) / 2);
enrichMaterials();
document.fonts.load('700 64px Poppins').then(() => { window.renderAt(0); window.ready = true; });
