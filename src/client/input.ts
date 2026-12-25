// Wires the page's events to the game: mouse, keyboard, touch, the minimap and the form fields
// that apply as they change. The listeners are added in the same order as when this lived in
// main.ts (several share `window`), so keep bindInput's order when adding more.
import type { App } from './main';
import { $, canvas, commands, llmPanel, mainMenu, minimap, overlay, overlayCard, rbSlider, replayBar, sideBanner, topbar } from './dom';
import { GestureRecognizer } from './gestures';
import { saveSettings } from './menu';
import { isFullscreen } from './screen';

type MinimapTo = (e: MouseEvent) => { x: number; y: number };

/** Mouse on the battlefield, and the pointer leaving the page (edge scrolling goes on). */
function bindMouse(app: App): void {
  canvas.addEventListener('mousedown', (e) => app.onMouseDown(e));
  window.addEventListener('mousemove', (e) => {
    if (e.target === canvas) app.mouse.inside = true;
    app.mouse.wx = e.clientX;
    app.mouse.wy = e.clientY;
    app.mouse.inWindow = true;
    app.mouseGone = null;
    app.onMouseMove(e);
  });
  canvas.addEventListener('mouseleave', () => (app.mouse.inside = false));
  // The pointer left the page (not just the map). Through an edge (the last position was near it):
  // keep edge-scrolling that way — in a frame (inside Claude) the mouse cannot stay on the edge.
  // Elsewhere, or once the page loses focus (clicked outside), stop.
  document.addEventListener('mouseout', (e) => {
    if (e.relatedTarget) return;
    app.mouse.inWindow = false;
    const near = 32;
    const x = e.clientX;
    const y = e.clientY;
    const dx = x <= near ? -1 : x >= window.innerWidth - near ? 1 : 0;
    const dy = y <= near ? -1 : y >= window.innerHeight - near ? 1 : 0;
    app.mouseGone = dx || dy ? { dx, dy } : null;
  });
  window.addEventListener('blur', () => (app.mouseGone = null));
  window.addEventListener('mouseup', (e) => app.onMouseUp(e));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      app.camera.zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.15 : 1 / 1.15);
    },
    { passive: false },
  );
}

/** Keyboard, the voice key, and the page changing size or going full screen. */
function bindKeys(app: App): void {
  window.addEventListener('keydown', (e) => app.onKey(e));
  window.addEventListener('keyup', (e) => {
    app.keys.delete(e.key);
    app.heroDrive?.onKeyUp(e);
    if (e.key.toLowerCase() === 'v' && app.voice.listening) void app.voice.end();
  });
  void app.voice.ready.then((on) => app.agentPanel.setVoice(on));
  window.addEventListener('blur', () => { app.keys.clear(); app.heroDrive?.letGo(); });
  window.addEventListener('resize', () => app.renderer.resize());
  document.addEventListener('fullscreenchange', () => {
    app.renderer.resize();
    mainMenu.querySelectorAll('[data-action=fullscreen]').forEach((b) => (b.textContent = isFullscreen() ? '結束全螢幕' : '全螢幕'));
  });
}

/** Buttons anywhere in the HUD (`data-action`), the replay slider and the art test bar. */
function bindHud(app: App): void {
  // HUD buttons act on mousedown so a HUD refresh between press and release cannot eat the click.
  rbSlider.addEventListener('input', () => (app.seeking = true));
  rbSlider.addEventListener('change', () => {
    app.seeking = false;
    app.seek(Number(rbSlider.value));
  });
  const artBar = $<HTMLDivElement>('arttest');
  artBar.addEventListener('change', () => {
    const look = (artBar.querySelector('#atBarLook') as HTMLSelectElement | null)?.value ?? app.artChoice.look;
    const view = ((artBar.querySelector('#atBarView') as HTMLSelectElement | null)?.value ?? app.artChoice.view) as 'top' | 'tilt';
    const side = (i: number) => (artBar.querySelector(`#atBarSet${i}`) as HTMLSelectElement | null)?.value ?? app.artChoice.sides[i]!;
    void app.setArt(look, view, [side(0), side(1)]);
  });
  for (const el of [topbar, commands, overlay, replayBar, llmPanel, mainMenu, sideBanner, artBar]) {
    el.addEventListener('mousedown', (e) => {
      const t = (e.target as HTMLElement).closest('[data-action]') as HTMLElement | null;
      if (t && e.button === 0 && !(t as HTMLButtonElement).disabled) {
        e.preventDefault();
        app.shiftClick = e.shiftKey;
        app.onHudAction(t);
      }
    });
  }
}

/** Mouse on the minimap. Returns the function that turns a pointer position into map coordinates. */
function bindMinimap(app: App): MinimapTo {
  // Minimap: left = move camera, right = move order.
  const minimapTo = (e: MouseEvent) => {
    const r = minimap.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * app.obs.map.width,
      y: ((e.clientY - r.top) / r.height) * app.obs.map.height,
    };
  };
  let minimapDrag = false;
  minimap.addEventListener('mousedown', (e) => {
    const w = minimapTo(e);
    if (e.button === 0 && app.mode.kind === 'attackMove') {
      const ids = app.selectedUnits().map((u) => u.id);
      if (ids.length) app.send({ type: 'attackMove', unitIds: ids, x: w.x, y: w.y });
      app.setMode({ kind: 'normal' });
    } else if (e.button === 0 && app.mode.kind === 'guard') {
      app.guardAt(w.x, w.y);
      app.setMode({ kind: 'normal' });
    } else if (e.button === 0) {
      minimapDrag = true;
      app.camera.centerOn(w.x, w.y);
    } else if (e.button === 2) {
      app.rightClick(w.x, w.y);
    }
  });
  window.addEventListener('mousemove', (e) => {
    if (minimapDrag) {
      const w = minimapTo(e);
      app.camera.centerOn(w.x, w.y);
    }
  });
  window.addEventListener('mouseup', () => (minimapDrag = false));
  minimap.addEventListener('contextmenu', (e) => e.preventDefault());
  return minimapTo;
}

/** Touch screens: gestures on the battlefield and taps on the minimap. */
function bindTouch(app: App, minimapTo: MinimapTo): void {
  // Touch screens: gestures on the map (src/client/gestures.ts), taps on the minimap.
  const gestures = new GestureRecognizer({
    tap: (x, y) => app.touchTap(x, y),
    pan: (dx, dy) => {
      app.camera.x -= dx / app.camera.zoom;
      app.camera.y -= dy * app.camera.perPxY;
    },
    zoom: (x, y, f) => app.camera.zoomAt(x, y, f),
    box: (phase, x, y) => app.touchBox(phase, x, y),
  });
  const markTouch = () => {
    if (app.touch) return;
    app.touch = true;
    document.body.classList.add('touch');
  };
  window.addEventListener('touchstart', markTouch, { passive: true, capture: true });
  const onTouches = (e: TouchEvent, fn: (id: number, x: number, y: number, t: number) => void) => {
    e.preventDefault(); // no page scroll, zoom or mouse emulation over the map
    const r = canvas.getBoundingClientRect();
    for (const t of Array.from(e.changedTouches)) fn.call(gestures, t.identifier, t.clientX - r.left, t.clientY - r.top, performance.now());
  };
  // Hero versus: the battlefield is the hero's stick, not a map to pan and tap.
  const hero = (e: TouchEvent, phase: 'start' | 'move' | 'end') => !!app.heroDrive && !app.playback && app.heroDrive.onTouch(e, phase);
  canvas.addEventListener('touchstart', (e) => hero(e, 'start') || onTouches(e, gestures.down), { passive: false });
  canvas.addEventListener('touchmove', (e) => hero(e, 'move') || onTouches(e, gestures.move), { passive: false });
  canvas.addEventListener('touchend', (e) => hero(e, 'end') || onTouches(e, gestures.up), { passive: false });
  canvas.addEventListener('touchcancel', (e) => {
    e.preventDefault();
    app.heroDrive?.letGo();
    gestures.cancel();
  });
  const tickGestures = () => {
    gestures.tick(performance.now());
    requestAnimationFrame(tickGestures);
  };
  requestAnimationFrame(tickGestures);
  const minimapTouch = (e: TouchEvent, first: boolean) => {
    e.preventDefault();
    const t = e.changedTouches[0];
    if (!t) return;
    const w = minimapTo(t as unknown as MouseEvent);
    if (first && app.mode.kind === 'attackMove') {
      const ids = app.selectedUnits().map((u) => u.id);
      if (ids.length) app.send({ type: 'attackMove', unitIds: ids, x: w.x, y: w.y });
      app.setMode({ kind: 'normal' });
    } else if (first && app.mode.kind === 'guard') {
      app.guardAt(w.x, w.y);
      app.setMode({ kind: 'normal' });
    } else app.camera.centerOn(w.x, w.y);
  };
  minimap.addEventListener('touchstart', (e) => minimapTouch(e, true), { passive: false });
  minimap.addEventListener('touchmove', (e) => minimapTouch(e, false), { passive: false });
}

/** Form fields in the menus and dialogs that apply as they change (settings, the replay file picker). */
function bindForms(app: App): void {
  // A replay file picked in the 觀看重播 dialog goes into its text box.
  overlay.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id !== 'replayFile' || !t.files?.[0]) return;
    void t.files[0].text().then((text) => {
      const box = overlayCard.querySelector('#replayIn') as HTMLTextAreaElement | null;
      if (box) box.value = text;
    });
  });

  // Settings (title screen panel or in-game menu) and the skirmish map choice apply as they change.
  for (const root of [mainMenu, overlay]) {
    root.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.id === 'llmModelPick') {
        const input = root.querySelector('#llmModel') as HTMLInputElement | null;
        if (input && t.value) input.value = t.value;
        return;
      }
      if (t.name === 'aiBlue') {
        root.querySelectorAll<HTMLElement>('.ai-blue').forEach((el) => (el.hidden = t.value !== 'claude'));
        return;
      }
      if (t.id === 'stEdge') app.settings.edgeScroll = t.checked;
      else if (t.id === 'stSpeed') {
        app.settings.scrollSpeed = Number(t.value);
        const v = root.querySelector('#stSpeedV');
        if (v) v.textContent = `${Number(t.value).toFixed(1)}×`;
      } else if (t.id === 'skMap') {
        const row = root.querySelector('#skSeedRow') as HTMLElement | null;
        if (row) row.hidden = t.value !== 'random';
        return;
      } else return;
      saveSettings(app.settings);
    });
  }
}

/** Add every listener. Call once, after the game has started. */
export function bindInput(app: App): void {
  bindMouse(app);
  bindKeys(app);
  bindHud(app);
  const minimapTo = bindMinimap(app);
  bindTouch(app, minimapTo);
  bindForms(app);
}
