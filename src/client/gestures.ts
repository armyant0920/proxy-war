// Touch gestures on the map, as plain logic (no DOM) so they can be tested:
//   tap                 → select / give the smart order (what a click and a right click do)
//   one finger drag     → move the camera
//   hold, then drag     → selection box
//   two fingers         → pinch to zoom, move both to pan
// The page feeds touch points in; the recognizer calls the handlers.

export interface GestureHandlers {
  tap(x: number, y: number): void;
  pan(dx: number, dy: number): void;
  zoom(x: number, y: number, factor: number): void;
  /** Selection box: start (after the hold), every move, and the end (released or cancelled). */
  box(phase: 'start' | 'move' | 'end' | 'cancel', x: number, y: number): void;
}

/** Thresholds, in CSS pixels and milliseconds. */
export const GESTURE = {
  /** Moving further than this before the hold time turns a touch into a pan. */
  slop: 10,
  /** Held this long without moving: a selection box starts. */
  holdMs: 450,
  /** A tap is released within this time (a longer still press that never became a box is ignored). */
  tapMs: 400,
};

type State =
  | { kind: 'idle' }
  | { kind: 'press'; id: number; x0: number; y0: number; x: number; y: number; t0: number }
  | { kind: 'pan'; id: number; x: number; y: number }
  | { kind: 'box'; id: number }
  | { kind: 'pinch'; a: number; b: number; d: number; mx: number; my: number }
  /** Fingers still down after a pinch or a cancelled gesture: wait until all are up. */
  | { kind: 'wait' };

export class GestureRecognizer {
  private s: State = { kind: 'idle' };
  private pts = new Map<number, { x: number; y: number }>();

  constructor(private h: GestureHandlers) {}

  get state(): State['kind'] {
    return this.s.kind;
  }

  down(id: number, x: number, y: number, t: number): void {
    this.pts.set(id, { x, y });
    const s = this.s;
    if (this.pts.size === 1 && s.kind === 'idle') {
      this.s = { kind: 'press', id, x0: x, y0: y, x, y, t0: t };
      return;
    }
    if (this.pts.size === 2) {
      // A second finger: whatever one finger was doing becomes a pinch.
      if (s.kind === 'box') this.h.box('cancel', x, y);
      const [a, b] = [...this.pts.keys()] as [number, number];
      const pa = this.pts.get(a)!;
      const pb = this.pts.get(b)!;
      this.s = { kind: 'pinch', a, b, d: Math.hypot(pa.x - pb.x, pa.y - pb.y), mx: (pa.x + pb.x) / 2, my: (pa.y + pb.y) / 2 };
      return;
    }
    if (this.pts.size > 2 && s.kind === 'pinch') this.s = { kind: 'wait' };
  }

  move(id: number, x: number, y: number, t: number): void {
    const p = this.pts.get(id);
    if (!p) return;
    p.x = x;
    p.y = y;
    const s = this.s;
    if (s.kind === 'press' && s.id === id) {
      s.x = x;
      s.y = y;
      if (Math.hypot(x - s.x0, y - s.y0) > GESTURE.slop) {
        if (t - s.t0 >= GESTURE.holdMs) {
          this.s = { kind: 'box', id };
          this.h.box('start', s.x0, s.y0);
          this.h.box('move', x, y);
        } else {
          this.s = { kind: 'pan', id, x, y };
          this.h.pan(x - s.x0, y - s.y0);
        }
      }
    } else if (s.kind === 'pan' && s.id === id) {
      this.h.pan(x - s.x, y - s.y);
      s.x = x;
      s.y = y;
    } else if (s.kind === 'box' && s.id === id) {
      this.h.box('move', x, y);
    } else if (s.kind === 'pinch' && (id === s.a || id === s.b)) {
      const pa = this.pts.get(s.a)!;
      const pb = this.pts.get(s.b)!;
      const d = Math.hypot(pa.x - pb.x, pa.y - pb.y);
      const mx = (pa.x + pb.x) / 2;
      const my = (pa.y + pb.y) / 2;
      this.h.pan(mx - s.mx, my - s.my);
      if (s.d > 0 && d > 0) this.h.zoom(mx, my, d / s.d);
      s.d = d;
      s.mx = mx;
      s.my = my;
    }
  }

  /** Call regularly (each frame): a press held still long enough starts the selection box. */
  tick(t: number): void {
    const s = this.s;
    if (s.kind === 'press' && t - s.t0 >= GESTURE.holdMs) {
      this.s = { kind: 'box', id: s.id };
      this.h.box('start', s.x0, s.y0);
      this.h.box('move', s.x, s.y);
    }
  }

  up(id: number, x: number, y: number, t: number): void {
    if (!this.pts.has(id)) return;
    this.pts.delete(id);
    const s = this.s;
    if (s.kind === 'press' && s.id === id) {
      if (t - s.t0 < GESTURE.tapMs) this.h.tap(s.x0, s.y0);
      this.s = { kind: 'idle' };
    } else if (s.kind === 'box' && s.id === id) {
      this.h.box('end', x, y);
      this.s = { kind: 'idle' };
    } else if (s.kind === 'pan' && s.id === id) {
      this.s = { kind: 'idle' };
    } else if (s.kind === 'pinch') {
      // One finger lifted: the other does nothing more until it is lifted too.
      this.s = this.pts.size ? { kind: 'wait' } : { kind: 'idle' };
    }
    if (!this.pts.size) this.s = { kind: 'idle' };
  }

  /** The browser took the touch away (a call, a system gesture). */
  cancel(): void {
    if (this.s.kind === 'box') this.h.box('cancel', 0, 0);
    this.pts.clear();
    this.s = { kind: 'idle' };
  }
}
