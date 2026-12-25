// Plays sound recipes with Web Audio. One AudioContext for the page, started on the first touch
// or key press (browsers only allow sound after the player does something).
import type { Layer, Recipe } from './recipe';

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
/** When each sound last started, and how many are playing (so rapid fire does not pile up). */
const lastAt = new Map<string, number>();
/** When the last few sounds started. */
const recent: number[] = [];

function context(): AudioContext | null {
  if (ctx) return ctx;
  const C = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!C) return null;
  try { ctx = new C(); } catch { return null; }
  return ctx;
}

/** The page's audio, once the player has let it start (null before that, or without Web Audio). */
export function runningContext(): AudioContext | null {
  const c = context();
  return c && c.state === 'running' ? c : null;
}

/** Call from a touch or key handler: lets sound play from then on. */
export function unlockAudio(): void {
  const c = context();
  if (c && c.state === 'suspended') void c.resume();
}

export function noiseBuffer(c: BaseAudioContext): AudioBuffer {
  if (noise && noise.sampleRate === c.sampleRate) return noise;
  const b = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = b.getChannelData(0);
  let s = 12345;
  for (let i = 0; i < d.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = (s / 0x3fffffff) - 1; }
  if (c instanceof AudioContext) noise = b;
  return b;
}

/** Schedule a recipe on a context, into `out`, from time `t0`. */
function schedule(c: BaseAudioContext, r: Recipe, out: AudioNode, t0: number, pitch: number): void {
  const master = c.createGain();
  master.gain.value = r.volume ?? 0.6;
  master.connect(out);
  for (const l of r.layers) {
    const times = l.repeat ? Math.max(1, Math.floor(l.repeat.times)) : 1;
    for (let k = 0; k < times; k++) layer(c, l, master, t0 + (l.start ?? 0) + k * (l.repeat?.every ?? 0), pitch);
  }
}

function layer(c: BaseAudioContext, l: Layer, out: AudioNode, t: number, pitch: number): void {
  const dur = Math.max(0.005, l.duration);
  const g = c.createGain();
  const peak = l.gain ?? 0.8;
  const att = Math.min(dur * 0.9, Math.max(0.001, l.attack ?? 0.005));
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + att);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let src: AudioScheduledSourceNode;
  if (l.wave === 'noise') {
    const n = c.createBufferSource();
    n.buffer = noiseBuffer(c);
    n.loop = true;
    src = n;
  } else {
    const o = c.createOscillator();
    o.type = l.wave;
    const f0 = (l.freq ?? 440) * pitch;
    o.frequency.setValueAtTime(f0, t);
    if (l.freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(20, l.freqEnd * pitch), t + dur);
    if (l.vibrato && l.vibrato.depth > 0) {
      const lfo = c.createOscillator();
      const lg = c.createGain();
      lfo.frequency.value = l.vibrato.rate;
      lg.gain.value = l.vibrato.depth * pitch;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    src = o;
  }
  let node: AudioNode = src;
  if (l.filter) {
    const f = c.createBiquadFilter();
    f.type = l.filter.type;
    f.Q.value = l.filter.q ?? 1;
    f.frequency.setValueAtTime(l.filter.freq * pitch, t);
    if (l.filter.freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, l.filter.freqEnd * pitch), t + dur);
    node.connect(f);
    node = f;
  }
  node.connect(g).connect(out);
  src.start(t);
  src.stop(t + dur + 0.05);
}

/**
 * Play a recipe now. `volume` 0..1 scales it (distance), `pan` -1..1 places it left or right.
 * The same `key` is not started again within `gap` seconds (rapid fire stays clean).
 */
export function play(r: Recipe | undefined, opts: { volume?: number; pan?: number; key?: string; gap?: number } = {}): boolean {
  if (!r) return false;
  const c = context();
  if (!c || c.state !== 'running') return false;
  const vol = opts.volume ?? 1;
  if (vol <= 0.02) return false;
  const now = c.currentTime;
  // Never more than a handful of sounds starting at once (a big fight stays a sound, not a roar).
  while (recent.length && now - recent[0]! > 0.1) recent.shift();
  if (recent.length >= 6) return false;
  if (opts.key) {
    const prev = lastAt.get(opts.key);
    if (prev !== undefined && now - prev < (opts.gap ?? 0.04)) return false;
    lastAt.set(opts.key, now);
  }
  const g = c.createGain();
  g.gain.value = vol;
  let out: AudioNode = g;
  if (opts.pan && c.createStereoPanner) {
    const p = c.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, opts.pan));
    g.connect(p);
    out = p;
    p.connect(c.destination);
  } else g.connect(c.destination);
  void out;
  recent.push(now);
  const pitch = 1 + (r.vary ? (Math.random() * 2 - 1) * r.vary : 0);
  schedule(c, r, g, now + 0.01, pitch);
  return true;
}

/** Render a recipe without playing it (for the editor's picture of the sound). Mono samples. */
export async function render(r: Recipe, seconds: number): Promise<Float32Array | null> {
  const C = (window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext;
  if (!C) return null;
  const rate = 22050;
  const c = new C(1, Math.max(1, Math.ceil(seconds * rate)), rate);
  schedule(c, r, c.destination, 0, 1);
  const buf = await c.startRendering();
  return buf.getChannelData(0);
}
