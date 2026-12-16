import type { Content, GameMap, Observation, Vec } from '../sim/index';
import type { AgentObservation, BudgetStatus } from './gateway';

/** Static game info, sent once per game: the map and the game's content. */
export interface WireMap {
  width: number;
  height: number;
  terrain: string; // base64
  starts: Vec[];
  content: Content;
}

/** Observation on the wire: byte arrays as base64, static map omitted. */
export type WireObservation = Omit<Observation, 'map' | 'vision' | 'content'> & { vision: string; budget?: BudgetStatus };

export function bytesToB64(a: Uint8Array): string {
  let s = '';
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]!);
  return btoa(s);
}

export function b64ToBytes(b: string): Uint8Array {
  const s = atob(b);
  const a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a;
}

export function mapToWire(m: GameMap | Observation['map'], content: Content): WireMap {
  return { width: m.width, height: m.height, terrain: bytesToB64(m.terrain), starts: m.starts.map((p) => ({ ...p })), content };
}

export function obsToWire(o: Observation | AgentObservation): WireObservation {
  const { map: _map, vision, content: _content, ...rest } = o;
  return { ...rest, vision: bytesToB64(vision) };
}

/** Rebuild a full Observation from the wire form and the game's static map. */
export function obsFromWire(w: WireObservation, map: WireMap, terrain?: Uint8Array): Observation & { budget?: BudgetStatus } {
  const { vision, ...rest } = w;
  return {
    ...rest,
    content: map.content,
    vision: b64ToBytes(vision),
    map: { width: map.width, height: map.height, terrain: terrain ?? b64ToBytes(map.terrain), starts: map.starts },
  };
}
