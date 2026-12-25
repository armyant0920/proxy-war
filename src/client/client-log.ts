// What the player's device went through, for problem reports (匯出這一局 carries it): smoothness
// every few seconds (frames, slowest frame, where the time went, long stalls), the sticks' state
// every second, and every finger down / up / cancel. Only kept in memory; nothing is sent anywhere.

export interface ClientLog {
  device: { ua: string; dpr: number; screen: string; view: string; cores?: number; memory?: number };
  /** The 3D layer when the log was taken: there ('ok'), never given by the browser ('none'), or taken away ('lost'); how often it was lost; what draws it. */
  gl?: { state: 'ok' | 'none' | 'lost'; losses: number; gpu?: string; blank?: boolean; plain?: boolean; softMs?: number; softTris?: number; probe?: { webgl2: boolean; webgl: boolean; why?: string; framed: boolean } };
  /** Every 5 s: frames per second, slowest frame (ms), average ms per frame in each part, stalls over 50 ms. */
  fps: { t: number; fps: number; worst: number; sim: number; draw: number; gl: number; other: number; stalls: number; steps: number }[];
  /** Every second: sticks held (and how far the aim stick is pushed), shots sent / refused, and the game second. */
  sticks: { t: number; tick: number; move: boolean; aim: number | null; shots: number; refused: number; why?: string; music?: boolean; sound?: boolean; holds?: 'throw' | 'work' }[];
  /** Fingers (and mouse buttons): down / up / cancel / lost, which pointer, where, and the sticks' pointers after it. */
  input: { t: number; ev: string; id: number; kind: string; at: string; move: number | null; aim: number | null }[];
}

const KEEP = { fps: 240, sticks: 900, input: 600 };

export class DeviceLog {
  readonly log: ClientLog;
  private t0 = performance.now();
  private win = { frames: 0, dt: 0, worst: 0, sim: 0, draw: 0, gl: 0, other: 0, stalls: 0, steps: 0, since: 0 };
  private sec = { shots: 0, refused: 0, why: '', since: 0 };

  constructor() {
    const nav = navigator as Navigator & { deviceMemory?: number };
    this.log = {
      device: { ua: nav.userAgent, dpr: window.devicePixelRatio, screen: `${screen.width}×${screen.height}`, view: `${innerWidth}×${innerHeight}`, cores: nav.hardwareConcurrency, memory: nav.deviceMemory },
      fps: [], sticks: [], input: [],
    };
  }

  private now(): number { return Math.round(performance.now() - this.t0); }

  private push<K extends 'fps' | 'sticks' | 'input'>(k: K, v: ClientLog[K][number]): void {
    const a = this.log[k] as ClientLog[K][number][];
    a.push(v);
    if (a.length > KEEP[k]) a.shift();
  }

  /** Once per frame. */
  frame(dt: number, sim: number, draw: number, gl: number, other: number, steps: number): void {
    const w = this.win;
    w.frames++; w.dt += dt; w.worst = Math.max(w.worst, dt); w.sim += sim; w.draw += draw; w.gl += gl; w.other += other; w.steps += steps;
    if (dt > 50) w.stalls++;
    const t = this.now();
    if (t - w.since >= 5000 && w.frames) {
      const r = (x: number) => Math.round((x / w.frames) * 10) / 10;
      this.push('fps', { t, fps: Math.round((w.frames * 1000) / Math.max(1, w.dt)), worst: Math.round(w.worst), sim: r(w.sim), draw: r(w.draw), gl: r(w.gl), other: r(w.other), stalls: w.stalls, steps: r(w.steps) });
      this.win = { frames: 0, dt: 0, worst: 0, sim: 0, draw: 0, gl: 0, other: 0, stalls: 0, steps: 0, since: t };
    }
  }

  shot(ok: boolean, why?: string): void {
    this.sec.shots++;
    if (!ok) { this.sec.refused++; this.sec.why = why ?? ''; }
  }

  /** Once per frame too: a snapshot each second. */
  /**
   * Once a second: the sticks and shots. `holds`: the aim stick was not meant to fire just then
   * (aiming a grenade, which goes when let go; or working a mission spot, where nobody fires).
   */
  sticks(tick: number, move: boolean, aimPush: number | null, on: () => { music: boolean; sound: boolean; holds?: 'throw' | 'work' }): void {
    const t = this.now();
    if (t - this.sec.since < 1000) return;
    const { music, sound, holds } = on();
    this.push('sticks', { t, tick, move, aim: aimPush === null ? null : Math.round(aimPush), shots: this.sec.shots, refused: this.sec.refused, ...(this.sec.why ? { why: this.sec.why } : {}), music, sound, ...(holds ? { holds } : {}) });
    this.sec = { shots: 0, refused: 0, why: '', since: t };
  }

  input(ev: string, e: PointerEvent, at: string, move: number | null, aim: number | null): void {
    this.push('input', { t: this.now(), ev, id: e.pointerId, kind: e.pointerType, at, move, aim });
  }
}
