{
  const $ = (id) => document.getElementById(id);
  let mode = 'pixel', gpu = null, tried = false, team = 0, action = 'idle';
  const t0 = performance.now();
  const now = () => (performance.now() - t0) / 1000;
  window.__hero = { t: null };

  function size(c, cap = 2) {
    const r = $('box').getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, cap);
    const w = Math.round(r.width * d), h = Math.round(r.height * d);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return [w, h];
  }
  async function setMode(k) {
    mode = k;
    for (const b of document.querySelectorAll('#tabs button')) b.setAttribute('aria-pressed', String(b.dataset.k === k));
    for (const p of document.querySelectorAll('[data-pane]')) p.classList.toggle('on', p.dataset.pane === k);
    $('px').hidden = $('mini').hidden = k !== 'pixel';
    $('bones').hidden = $('flip').hidden = k !== 'pixel';
    $('gl').hidden = $('hint').hidden = $('auto').hidden = k !== 'gpu';
    $('msg').style.display = 'none';
    if (k === 'gpu' && !tried) {
      tried = true;
      try { gpu = await H3D.init($('gl')); } catch (e) { $('msg').textContent = '這個瀏覽器沒有開啟 WebGPU（' + (e && e.message ? e.message : e) + '）。請用新版 Chrome、Edge 或 Safari 開啟。'; }
    }
    if (k === 'gpu' && !gpu) $('msg').style.display = 'grid';
    if (gpu) { H3D.st.team = team; H3D.st.action = action; }
  }
  function frame() {
    const t = window.__hero.t ?? now();
    if (mode === 'pixel') {
      const [w, h] = size($('px'), 1);
      const scale = Math.max(2, Math.floor(Math.min(w, h) / PXH.N));
      const c = $('px');
      // centre the 64×64 sprite area by drawing into a scaled region
      const tq = Math.floor(t * 12) / 12;
      const g = c.getContext('2d');
      g.fillStyle = '#0b0c0f'; g.fillRect(0, 0, w, h);
      const off = frame.off || (frame.off = document.createElement('canvas'));
      off.width = PXH.N * scale; off.height = PXH.N * scale;
      PXH.render(off, tq, scale);
      g.imageSmoothingEnabled = false;
      g.drawImage(off, Math.round((w - off.width) / 2), Math.round((h - off.height) / 2));
      for (const id of ['m1', 'm2']) { const m = $(id).getContext('2d'); m.clearRect(0, 0, 64, 64); m.save(); if (PXH.S.flip) { m.translate(64, 0); m.scale(-1, 1); } m.drawImage(PXH.render.tmp, 0, 0); m.restore(); }
    } else if (gpu) {
      const [w, h] = size($('gl'), 1.5);
      gpu.draw(t, w, h);
    }
    requestAnimationFrame(frame);
  }
  $('tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.k); };
  $('acts').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    action = b.dataset.a;
    for (const x of document.querySelectorAll('#acts button')) x.setAttribute('aria-pressed', String(x === b));
    PXH.S.action = action; if (gpu) H3D.st.action = action;
  };
  $('team').onclick = () => { team = 1 - team; PXH.S.team = team; if (gpu) H3D.st.team = team; $('team').textContent = team ? '換藍隊' : '換紅隊'; };
  $('bones').onclick = () => { PXH.S.bones = !PXH.S.bones; $('bones').setAttribute('aria-pressed', String(PXH.S.bones)); };
  $('flip').onclick = () => { PXH.S.flip = !PXH.S.flip; $('flip').setAttribute('aria-pressed', String(PXH.S.flip)); };
  $('auto').onclick = () => { H3D.st.auto = !H3D.st.auto; $('auto').setAttribute('aria-pressed', String(H3D.st.auto)); };
  window.__hero.setMode = setMode;
  window.__hero.act = (a) => { action = a; PXH.S.action = a; if (gpu) H3D.st.action = a; };
  window.__hero.drawT = (t) => { const [w, h] = size($('gl'), 1); gpu.draw(t, w, h); };
  window.__hero.capture = async (t) => { const [w, h] = size($('gl'), 1); return gpu.capture(t, w, h); };
  setMode(location.hash === '#gpu' ? 'gpu' : 'pixel');
  requestAnimationFrame(frame);
}
