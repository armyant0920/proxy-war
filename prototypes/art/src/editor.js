const EDITOR = (() => {
  const $ = (id) => document.getElementById(id);
  const ORIGINAL = JSON.stringify(PIXDATA.parts);
  try { const saved = localStorage.getItem('pw-art-pixel-parts'); if (saved) Object.assign(PIXDATA.parts, JSON.parse(saved)); } catch {}
  const NAMES_ANIM = { idle: '待機', move: '走路', attack: '攻擊', dead: '陣亡' };
  const st = { sprite: 'rifleman', anim: 'idle', frame: 0, part: 'torso', team: 1, color: 'T', pick: false, undo: [] };
  const sprites = Object.keys(PIXDATA.sprites);

  function changed() {
    PIXDATA.rev = (PIXDATA.rev || 0) + 1;
    PIX.invalidate();
    try { localStorage.setItem('pw-art-pixel-parts', JSON.stringify(PIXDATA.parts)); } catch {}
    renderStrip(); renderGrid(); renderJson();
  }
  const colorOf = (ch, team) => { const c = PIXDATA.palette[ch]; return c && c[0] === '@' ? PIXDATA.teams[team][c[1]] : c; };
  const frames = () => (PIXDATA.sprites[st.sprite].anims[st.anim] || PIXDATA.sprites[st.sprite].anims.idle).frames;

  function fill() {
    $('ed-sprite').innerHTML = sprites.map((k) => `<option value="${k}">${NAMES[k]}</option>`).join('');
    $('ed-sprite').value = st.sprite;
    $('ed-anim').innerHTML = Object.keys(PIXDATA.sprites[st.sprite].anims).map((k) => `<option value="${k}">${NAMES_ANIM[k] || k}</option>`).join('');
    $('ed-anim').value = st.anim;
    $('ed-pal').innerHTML = Object.keys(PIXDATA.palette).map((k) => `<button data-c="${k}" aria-pressed="${k === st.color}" style="background:${colorOf(k, st.team)}" title="${k}">${'TtL'.includes(k) ? k : ''}</button>`).join('') + `<button data-c="." aria-pressed="${st.color === '.'}" style="background:repeating-conic-gradient(#555 0 25%,#333 0 50%) 0 0/12px 12px" title="透明">清</button>`;
  }
  function renderStrip() {
    const fr = frames();
    $('ed-strip').innerHTML = fr.map((_, i) => `<button data-f="${i}" aria-pressed="${i === st.frame}"><canvas width="32" height="28"></canvas></button>`).join('');
    [...$('ed-strip').querySelectorAll('canvas')].forEach((c, i) => paintFrame(c, i));
    const parts = [...new Set(fr[Math.min(st.frame, fr.length - 1)].map((p) => p[0]))];
    if (!parts.includes(st.part)) st.part = parts[0];
    $('ed-parts').innerHTML = parts.map((p) => `<button data-p="${p}" aria-pressed="${p === st.part}">${p}</button>`).join('');
  }
  function paintFrame(c, fi) {
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    const sp = PIXDATA.sprites[st.sprite];
    const img = PIX.spriteCanvas(st.sprite, st.anim, fi, st.team, false);
    g.drawImage(img, Math.round((c.width - sp.size[0]) / 2) - 2, c.height - sp.size[1] - 6);
  }
  let cell = 20;
  function renderGrid() {
    const rows = PIXDATA.parts[st.part];
    if (!rows) return;
    const w = rows[0].length, h = rows.length;
    cell = Math.max(10, Math.min(28, Math.floor(360 / Math.max(w, h))));
    const c = $('ed-grid');
    c.width = w * cell; c.height = h * cell;
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    rows.forEach((r, y) => { for (let x = 0; x < w; x++) { const ch = r[x]; if (ch === '.') continue; g.fillStyle = colorOf(ch, st.team); g.fillRect(x * cell, y * cell, cell, cell); } });
    g.strokeStyle = 'rgba(255,255,255,0.08)';
    for (let x = 0; x <= w; x++) { g.beginPath(); g.moveTo(x * cell + 0.5, 0); g.lineTo(x * cell + 0.5, c.height); g.stroke(); }
    for (let y = 0; y <= h; y++) { g.beginPath(); g.moveTo(0, y * cell + 0.5); g.lineTo(c.width, y * cell + 0.5); g.stroke(); }
    let uses = 0;
    for (const sp of Object.values(PIXDATA.sprites)) for (const a of Object.values(sp.anims)) for (const f of a.frames) if (f.some((p) => p[0] === st.part)) uses++;
    $('ed-info').textContent = `${st.part}：${w}×${h}，用在 ${uses} 個畫格。左鍵畫、右鍵擦掉。`;
  }
  function renderJson() {
    const sp = PIXDATA.sprites[st.sprite];
    const used = new Set();
    for (const a of Object.values(sp.anims)) for (const f of a.frames) for (const p of f) used.add(p[0]);
    const out = { format: PIXDATA.format, version: PIXDATA.version, palette: PIXDATA.palette, parts: Object.fromEntries([...used].map((k) => [k, PIXDATA.parts[k]])), sprites: { [st.sprite]: sp } };
    $('ed-json').value = JSON.stringify(out, null, 1);
  }
  function setPixel(x, y, ch) {
    const rows = PIXDATA.parts[st.part];
    if (!rows || y < 0 || y >= rows.length || x < 0 || x >= rows[0].length) return;
    if (rows[y][x] === ch) return;
    rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1);
  }
  function snapshot() { st.undo.push([st.part, PIXDATA.parts[st.part].slice()]); if (st.undo.length > 100) st.undo.shift(); }

  // painting
  let drawing = null;
  const at = (e) => { const r = $('ed-grid').getBoundingClientRect(); const k = $('ed-grid').width / r.width; return [Math.floor((e.clientX - r.left) * k / cell), Math.floor((e.clientY - r.top) * k / cell)]; };
  $('ed-grid').addEventListener('contextmenu', (e) => e.preventDefault());
  $('ed-grid').addEventListener('pointerdown', (e) => {
    const [x, y] = at(e);
    if (st.pick) { const ch = PIXDATA.parts[st.part][y]?.[x]; if (ch) { st.color = ch; st.pick = false; $('ed-pick').setAttribute('aria-pressed', 'false'); fill(); } return; }
    snapshot();
    drawing = e.button === 2 ? '.' : st.color;
    $('ed-grid').setPointerCapture(e.pointerId);
    setPixel(x, y, drawing); changed();
  });
  $('ed-grid').addEventListener('pointermove', (e) => { if (!drawing) return; const [x, y] = at(e); setPixel(x, y, drawing); changed(); });
  $('ed-grid').addEventListener('pointerup', () => { drawing = null; });

  $('ed-pal').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; st.color = b.dataset.c; fill(); });
  $('ed-parts').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; st.part = b.dataset.p; renderStrip(); renderGrid(); });
  $('ed-strip').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; st.frame = Number(b.dataset.f); renderStrip(); renderGrid(); });
  $('ed-sprite').onchange = (e) => { st.sprite = e.target.value; st.anim = 'idle'; st.frame = 0; fill(); renderStrip(); renderGrid(); renderJson(); };
  $('ed-anim').onchange = (e) => { st.anim = e.target.value; st.frame = 0; renderStrip(); renderGrid(); };
  $('ed-team').onclick = () => { st.team = 1 - st.team; $('ed-team').textContent = st.team ? '紅隊' : '藍隊'; fill(); renderStrip(); renderGrid(); };
  $('ed-pick').onclick = () => { st.pick = !st.pick; $('ed-pick').setAttribute('aria-pressed', String(st.pick)); };
  const undo = () => { const u = st.undo.pop(); if (!u) return; PIXDATA.parts[u[0]] = u[1]; st.part = u[0]; changed(); };
  $('ed-undo').onclick = undo;
  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !$('editor').hidden) { e.preventDefault(); undo(); } });
  $('ed-reset').onclick = () => { Object.assign(PIXDATA.parts, JSON.parse(ORIGINAL)); st.undo = []; try { localStorage.removeItem('pw-art-pixel-parts'); } catch {} changed(); };
  $('ed-copy').onclick = async () => { try { await navigator.clipboard.writeText($('ed-json').value); $('ed-copied').textContent = '已複製'; } catch { $('ed-json').select(); $('ed-copied').textContent = '已選取，按 Ctrl+C 複製'; } };

  // image import: scale to the part's size, snap colours to the palette
  $('ed-import').onclick = () => $('ed-file').click();
  $('ed-file').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const bmp = await createImageBitmap(f);
    const rows = PIXDATA.parts[st.part], w = rows[0].length, h = rows.length;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    const s = Math.min(w / bmp.width, h / bmp.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, (w - bmp.width * s) / 2, (h - bmp.height * s) / 2, bmp.width * s, bmp.height * s);
    const d = g.getImageData(0, 0, w, h).data;
    const pal = Object.keys(PIXDATA.palette).map((k) => { const hex = colorOf(k, 0); return [k, [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))]; });
    snapshot();
    for (let y = 0; y < h; y++) {
      let r = '';
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (d[i + 3] < 128) { r += '.'; continue; }
        let best = '.', bd = Infinity;
        for (const [k, [R, G, B]] of pal) { const dd = (d[i] - R) ** 2 * 0.3 + (d[i + 1] - G) ** 2 * 0.59 + (d[i + 2] - B) ** 2 * 0.11; if (dd < bd) { bd = dd; best = k; } }
        r += best;
      }
      rows[y] = r;
    }
    e.target.value = '';
    changed();
  };

  // live preview loop
  function loop(now) {
    if (!$('editor').hidden) {
      const a = PIXDATA.sprites[st.sprite].anims[st.anim];
      paintFrame($('ed-prev'), ((now / 1000) * a.fps | 0) % a.frames.length);
    }
    requestAnimationFrame(loop);
  }
  fill(); renderStrip(); renderGrid(); renderJson();
  requestAnimationFrame(loop);
  return { st };
})();
