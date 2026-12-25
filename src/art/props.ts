// The squad missions' obstacles as models (rock pile, sandbag cover, nest, gas canister, crate).
// Drawn live in the squad view (`client/hero-3d.ts`); since v0.62.2 the plain ones also stand on
// the command modes' battlefield as scenery (`scenery.ts`).
import type { ModelDef } from './rig';

export const PROP_MODELS: Record<string, ModelDef> = {
  rocks: {
    palette: { rock: '#8d877b', rockDark: '#6d685f', rockLight: '#a39d90' },
    parts: [
      { shape: 'rock', size: [0.62, 0.5, 0.58], at: [-0.12, 0.22, -0.06], color: 'rock', detail: 0 },
      { shape: 'rock', size: [0.5, 0.4, 0.46], at: [0.2, 0.18, 0.14], color: 'rockDark', detail: 0 },
      { shape: 'rock', size: [0.36, 0.32, 0.34], at: [0.12, 0.42, -0.12], color: 'rockLight', detail: 0 },
      { shape: 'rock', size: [0.3, 0.22, 0.28], at: [-0.28, 0.1, 0.26], color: 'rockDark', detail: 0 },
    ],
  },
  cover: {
    palette: { bag: '#b39d6e', bag2: '#9c8a62', tie: '#5e5238' },
    parts: [
      ...[-0.75, -0.25, 0.25, 0.75].map((x) => ({ shape: 'capsule' as const, size: [0.17, 0.22], at: [x, 0.17, 0] as [number, number, number], rot: [0, 0, 90] as [number, number, number], color: 'bag' })),
      ...[-0.5, 0, 0.5].map((x) => ({ shape: 'capsule' as const, size: [0.16, 0.22], at: [x, 0.46, 0] as [number, number, number], rot: [0, 0, 90] as [number, number, number], color: 'bag2' })),
      ...[-0.25, 0.25].map((x) => ({ shape: 'capsule' as const, size: [0.15, 0.2], at: [x, 0.72, 0.02] as [number, number, number], rot: [0, 0, 90] as [number, number, number], color: 'bag' })),
    ],
  },
  hive: {
    // A mound of flesh with glowing openings and bone spikes (2×2 tiles).
    palette: { flesh: '#5a2a4a', flesh2: '#7a3a62', glow: '#c8ff5a', bone: '#d8cdb0' },
    parts: [
      { shape: 'rock', size: [1.75, 0.95, 1.65], at: [0, 0.42, 0], color: 'flesh', detail: 1 },
      { shape: 'rock', size: [1.15, 0.75, 1.05], at: [0.1, 0.95, -0.05], color: 'flesh2', detail: 1 },
      { shape: 'sphere', size: [0.2], at: [0.55, 0.7, 0.62], color: 'glow' },
      { shape: 'sphere', size: [0.17], at: [-0.6, 0.62, 0.5], color: 'glow' },
      { shape: 'sphere', size: [0.22], at: [0.05, 1.25, 0.35], color: 'glow' },
      { shape: 'cone', size: [0.1, 0.7], at: [-0.7, 1.05, -0.35], rot: [0, 0, 25], color: 'bone' },
      { shape: 'cone', size: [0.09, 0.6], at: [0.72, 0.95, -0.3], rot: [0, 0, -25], color: 'bone' },
      { shape: 'cone', size: [0.1, 0.8], at: [-0.1, 1.45, -0.4], rot: [-15, 0, 0], color: 'bone' },
    ],
  },
  gas: {
    palette: { red: '#b8382a', band: '#f2c230', cap: '#8f8a80' },
    parts: [
      { shape: 'cyl', size: [0.26, 0.62], at: [0, 0.31, 0], color: 'red' },
      { shape: 'cyl', size: [0.27, 0.1], at: [0, 0.42, 0], color: 'band' },
      { shape: 'cyl', size: [0.27, 0.1], at: [0, 0.2, 0], color: 'band' },
      { shape: 'cyl', size: [0.1, 0.12], at: [0, 0.67, 0], color: 'cap' },
    ],
  },
  crate: {
    palette: { wood: '#9a6a3a', dark: '#5a3a1e', metal: '#6b6f74' },
    parts: [
      { shape: 'box', size: [0.74, 0.7, 0.74], at: [0, 0.35, 0], color: 'wood', round: 0.03 },
      { shape: 'box', size: [0.78, 0.08, 0.78], at: [0, 0.68, 0], color: 'dark', round: 0.02 },
      { shape: 'box', size: [0.78, 0.08, 0.78], at: [0, 0.04, 0], color: 'dark', round: 0.02 },
      { shape: 'box', size: [0.08, 0.66, 0.08], at: [0.35, 0.35, 0.35], color: 'metal', mirror: true },
      { shape: 'box', size: [0.08, 0.66, 0.08], at: [0.35, 0.35, -0.35], color: 'metal', mirror: true },
    ],
  },
};
