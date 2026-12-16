{
  const $ = (id) => document.getElementById(id);
  const box = $('box'), cv = $('cv'), pix = $('pix'), gl = $('gl'), ov = $('ov'), msg = $('msg');
  let S = makeScene();
  let mode = 'vector', playing = true, speed = 1, near = true, acc = 0, last = performance.now();
  const opt = { fog: true, bars: true, view: null };
  let gpu = null, gpuTried = false;

  function view(cw, ch) {
    // Near view frames the fight around the blue point; full view fits the map.
    if (!near) return camera(cw, ch);
    const span = 27, cx = 22, cy = 14;
    const s = Math.max(cw / span, ch / (span * 9 / 16));
    let ox = cw / 2 - cx * s, oy = ch / 2 - cy * s;
    ox = Math.min(0, Math.max(cw - W * s, ox));
    oy = Math.min(0, Math.max(ch - H * s, oy));
    return { s, ox, oy, near: true, cx, cy, span };
  }

  function size(c, dprCap = 2) {
    const r = box.getBoundingClientRect();
    const d = Math.min(window.devicePixelRatio || 1, dprCap);
    const w = Math.round(r.width * d), h = Math.round(r.height * d);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return [w, h];
  }

  async function setMode(k) {
    mode = k;
    for (const b of document.querySelectorAll('#tabs button')) b.setAttribute('aria-selected', String(b.dataset.k === k));
    for (const p of document.querySelectorAll('[data-pane]')) p.classList.toggle('on', p.dataset.pane === k);
    cv.hidden = k !== 'vector';
    pix.hidden = k !== 'pixel';
    gl.hidden = ov.hidden = k !== 'gpu';
    msg.style.display = 'none';
    const ed = document.getElementById('editor');
    if (ed) ed.hidden = k !== 'pixel';
    if (k === 'gpu' && !gpuTried) {
      gpuTried = true;
      try {
        gpu = await GPU3D.init(gl);
      } catch (e) {
        gpu = null;
        msg.textContent = '這個瀏覽器沒有開啟 WebGPU（' + (e && e.message ? e.message : e) + '）。請用新版 Chrome、Edge 或 Safari 18 以上開啟。';
      }
    }
    if (k === 'gpu' && !gpu) msg.style.display = 'grid';
    try { localStorage.setItem('pw-art-tab', k); } catch {}
  }

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (playing) {
      acc += dt * speed;
      while (acc >= DT) { acc -= DT; stepScene(S); if (S.t >= LOOP) S = makeScene(); }
    }
    $('time').textContent = S.t.toFixed(1) + ' 秒';
    if (mode === 'vector') {
      const [w, h] = size(cv);
      const ctx = cv.getContext('2d');
      opt.view = view(w, h);
      VEC.draw(ctx, S, w, h, opt);
      fade(ctx, w, h);
    } else if (mode === 'pixel') {
      PIX.draw(pix, S, box.getBoundingClientRect(), opt, near);
    } else if (mode === 'gpu' && gpu) {
      const [w, h] = size(gl, 1.5);
      size(ov, 1.5);
      gpu.draw(S, w, h, opt, near, ov);
    }
    requestAnimationFrame(frame);
  }
  function fade(ctx, w, h) {
    if (S.fade > 0) { ctx.fillStyle = `rgba(14,16,20,${S.fade})`; ctx.fillRect(0, 0, w, h); }
  }

  $('tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.k); });
  $('play').onclick = () => { playing = !playing; $('play').textContent = playing ? '暫停' : '播放'; };
  $('again').onclick = () => { S = makeScene(); acc = 0; };
  $('zoom').onclick = () => { near = !near; $('zoom').textContent = near ? '看全圖' : '近看戰鬥'; };
  $('fog').onchange = (e) => { opt.fog = e.target.checked; };
  $('bars').onchange = (e) => { opt.bars = e.target.checked; };
  $('speed').oninput = (e) => { speed = Number(e.target.value); };
  window.__art = { capture: async () => { const [w, h] = size(gl, 1.5); size(ov, 1.5); return gpu.capture(S, w, h, opt, near, ov); }, setMode, get S() { return S; }, set S(v) { S = v; }, step: (n) => { for (let i = 0; i < n; i++) stepScene(S); }, pause: () => { playing = false; }, setNear: (v) => { near = v; } };

  let start = 'vector';
  try { start = localStorage.getItem('pw-art-tab') || 'vector'; } catch {}
  if (location.hash === '#pixel' || location.hash === '#gpu' || location.hash === '#vector') start = location.hash.slice(1);
  setMode(start);
  requestAnimationFrame(frame);
}
