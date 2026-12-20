// Sound effects as data: a recipe of a few layers (a tone or noise, with a pitch sweep, an
// envelope and an optional filter), synthesised in the browser when played (synth.ts). No sound
// files. Recipes are small enough for Claude (or any AI) to write from a description.

export type Wave = 'sine' | 'square' | 'sawtooth' | 'triangle' | 'noise';

export interface Layer {
  wave: Wave;
  /** Seconds after the sound starts. */
  start?: number;
  /** Seconds the layer lasts (its envelope fades out by then). */
  duration: number;
  /** Tone: pitch in Hz, sliding to `freqEnd`. Noise: ignored (shape it with the filter). */
  freq?: number;
  freqEnd?: number;
  /** Seconds to reach full loudness; the rest of the duration fades out. */
  attack?: number;
  /** 0..1. */
  gain?: number;
  filter?: { type: 'lowpass' | 'highpass' | 'bandpass'; freq: number; freqEnd?: number; q?: number };
  /** Wobble of the pitch: `rate` times a second, `depth` Hz. */
  vibrato?: { rate: number; depth: number };
  /** Played again `times` times in all, `every` seconds apart (chitter, bubbles, beeps). */
  repeat?: { times: number; every: number };
}

export interface Recipe {
  /** Overall loudness 0..1. */
  volume?: number;
  /** Random pitch change each time it plays (0.1 = up to ±10%), so repeats do not sound identical. */
  vary?: number;
  layers: Layer[];
}

const WAVES: Wave[] = ['sine', 'square', 'sawtooth', 'triangle', 'noise'];
const FILTERS = ['lowpass', 'highpass', 'bandpass'];

/** Problems with a recipe, in plain Chinese (empty: fine). */
export function check(r: unknown): string[] {
  const out: string[] = [];
  const num = (v: unknown, lo: number, hi: number, what: string, optional = true) => {
    if (v === undefined && optional) return;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) out.push(`${what} 要在 ${lo}～${hi} 之間`);
  };
  if (!r || typeof r !== 'object') return ['不是一個音效'];
  const x = r as Recipe;
  num(x.volume, 0, 1, '音量');
  num(x.vary, 0, 0.5, '隨機音高');
  if (!Array.isArray(x.layers) || x.layers.length === 0) return [...out, '至少要有一層聲音'];
  if (x.layers.length > 8) out.push('最多 8 層');
  x.layers.forEach((l, i) => {
    const w = `第 ${i + 1} 層`;
    if (!l || typeof l !== 'object') { out.push(`${w}不是物件`); return; }
    if (!WAVES.includes(l.wave)) out.push(`${w}的 wave 要是 ${WAVES.join('、')}`);
    num(l.start, 0, 4, `${w}的 start`);
    num(l.duration, 0.005, 4, `${w}的 duration`, false);
    num(l.freq, 20, 16000, `${w}的 freq`);
    num(l.freqEnd, 20, 16000, `${w}的 freqEnd`);
    num(l.attack, 0, 4, `${w}的 attack`);
    num(l.gain, 0, 1, `${w}的 gain`);
    if (l.filter !== undefined) {
      if (!FILTERS.includes(l.filter?.type)) out.push(`${w}的 filter.type 要是 lowpass、highpass 或 bandpass`);
      num(l.filter?.freq, 20, 16000, `${w}的 filter.freq`, false);
      num(l.filter?.freqEnd, 20, 16000, `${w}的 filter.freqEnd`);
      num(l.filter?.q, 0.1, 30, `${w}的 filter.q`);
    }
    if (l.vibrato !== undefined) { num(l.vibrato?.rate, 0, 40, `${w}的 vibrato.rate`, false); num(l.vibrato?.depth, 0, 2000, `${w}的 vibrato.depth`, false); }
    if (l.repeat !== undefined) { num(l.repeat?.times, 1, 16, `${w}的 repeat.times`, false); num(l.repeat?.every, 0.01, 2, `${w}的 repeat.every`, false); }
  });
  if (out.length === 0 && length(x) > 4) out.push('整個音效最長 4 秒');
  return out;
}

/** How long the whole sound lasts (seconds). */
export function length(r: Recipe): number {
  let end = 0;
  for (const l of r.layers) {
    const reps = l.repeat ? (l.repeat.times - 1) * l.repeat.every : 0;
    end = Math.max(end, (l.start ?? 0) + reps + l.duration);
  }
  return end;
}

/** The same sound, louder or quieter, higher or lower, longer or shorter (the editor's sliders). */
export function scaled(r: Recipe, k: { volume?: number; pitch?: number; time?: number }): Recipe {
  const p = k.pitch ?? 1, t = k.time ?? 1;
  const f = (v: number | undefined) => (v === undefined ? undefined : Math.max(20, Math.min(16000, v * p)));
  return {
    ...r,
    volume: Math.max(0, Math.min(1, (r.volume ?? 0.6) * (k.volume ?? 1))),
    layers: r.layers.map((l) => ({
      ...l,
      start: l.start !== undefined ? l.start * t : undefined,
      duration: l.duration * t,
      attack: l.attack !== undefined ? l.attack * t : undefined,
      freq: f(l.freq),
      freqEnd: f(l.freqEnd),
      ...(l.filter ? { filter: { ...l.filter, freq: f(l.filter.freq)!, freqEnd: f(l.filter.freqEnd) } } : {}),
      ...(l.repeat ? { repeat: { ...l.repeat, every: l.repeat.every * t } } : {}),
    })),
  };
}

/** The recipe format, for Claude or any other AI writing one. */
export const FORMAT = `A sound effect is a JSON "recipe", synthesised in the browser (Web Audio); no audio files.
{
  "volume": 0..1 (overall loudness, default 0.6),
  "vary": 0..0.5 (random pitch change each play, e.g. 0.08, so repeats are not identical),
  "layers": [ up to 8 layers, played together:
    {
      "wave": "sine" | "square" | "sawtooth" | "triangle" | "noise",
      "start": seconds after the sound starts (default 0),
      "duration": seconds (0.005..4),
      "freq": Hz (tones: starting pitch), "freqEnd": Hz (pitch it slides to),
      "attack": seconds to full loudness (default 0.005); the rest of the duration fades out,
      "gain": 0..1 (this layer's loudness),
      "filter": { "type": "lowpass" | "highpass" | "bandpass", "freq": Hz, "freqEnd": Hz (sweep), "q": 0.1..30 } (optional; noise is shaped only by this),
      "vibrato": { "rate": times per second, "depth": Hz } (optional wobble),
      "repeat": { "times": 1..16, "every": seconds } (optional: chitter, bubbles, beeps)
    }
  ]
}
The whole sound is at most 4 seconds. Tips: gunshots = short noise burst (highpass or bandpass, sweeping down) plus a low thump (sine or square sliding down); explosions = long lowpass noise sweeping down plus a deep sine; creatures = sawtooth or square with vibrato through a lowpass, chitter = short high squares repeated; wet sounds = bandpass noise plus quick rising sine "bubbles" repeated; machines = steady low sawtooth through a lowpass; alerts = clean sine or square beeps. Keep game sounds short (most under 0.5 s) and not harsh: they repeat a lot.`;
