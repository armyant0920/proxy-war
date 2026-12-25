// Talking to a proxy-war server's lobby from the browser: the page may be served
// by that server, or opened from disk (the single-file build) with an address typed in.
import type { ContentSource } from '../content';
import type { SeatConfig } from '../gateway/protocol';
import type { MapSource } from '../maps/format';

export interface RoomSummary {
  code: string;
  name: string;
  seats: { kind: SeatConfig['kind']; style?: string; taken: boolean }[];
  started: boolean;
  over: boolean;
  winner: number | null;
  tick: number;
  seed: number;
  map: string | null;
  content: string | null;
  window: number;
  spectators: number;
  debug: boolean;
  created?: number;
}

export interface ServerInfo {
  server: true;
  build: string;
  /** Who runs the server: the Claude desktop extension, the host program or the command line. */
  kind?: 'extension' | 'host' | 'cli';
  rooms: RoomSummary[];
  maxRooms: number;
  /** The room made from the server's command line, if any. */
  mainRoom: string | null;
  styles: string[];
  /** host:port on the server's local network(s). */
  addresses?: string[];
  seats?: SeatConfig[];
  debug?: boolean;
}

export class OnlineError extends Error {
  constructor(message: string, readonly details: string[] = []) {
    super(message);
  }
}

/** "192.168.1.5:8787", "http://host:8787/", "ws://host:8787/ws" → "http://host:8787". */
export function normalizeBase(input: string): string {
  let t = input.trim().replace(/\/+$/, '');
  if (!t) return '';
  if (/^wss?:\/\//i.test(t)) t = t.replace(/^ws/i, 'http');
  if (!/^https?:\/\//i.test(t)) t = `http://${t}`;
  try {
    const u = new URL(t);
    return `${u.protocol}//${u.host}`;
  } catch {
    return '';
  }
}

export function wsUrl(base: string, code: string): string {
  return `${base.replace(/^http/i, 'ws')}/ws?room=${encodeURIComponent(code)}`;
}

/** A page opened over https cannot reach a plain-http host (the browser blocks it). */
export function mixedContentBlocked(base: string): boolean {
  return typeof location !== 'undefined' && location.protocol === 'https:' && base.startsWith('http:');
}

async function call(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), init.timeoutMs ?? 5000);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } catch {
    throw new OnlineError(`連不上 ${new URL(url).host}`, ['確認主機有開、位址和埠號正確，兩台電腦在同一個網路（或主機的防火牆允許連入）', '主機只接受同一個網路裡打開的遊戲：請用主機視窗顯示的網址打開遊戲，不要從檔案或其他網站打開']);
  } finally {
    clearTimeout(t);
  }
}

export async function fetchInfo(base: string, timeoutMs = 5000): Promise<ServerInfo> {
  const r = await call(`${base}/api/info`, { timeoutMs });
  if (!r.ok) throw new OnlineError(`主機回應 ${r.status}`);
  const j = (await r.json().catch(() => null)) as ServerInfo | null;
  if (!j?.server) throw new OnlineError('那個位址不是 proxy-war 主機');
  // Servers older than the lobby (v0.17 and before) only had one room.
  if (!Array.isArray(j.rooms)) throw new OnlineError(`主機版本太舊（${j.build ?? '?'}），沒有大廳`);
  return j;
}

export interface CreateRoom {
  name?: string;
  seats: string[];
  window?: number;
  seed?: number;
  map?: MapSource;
  content?: ContentSource;
}

export async function createRoom(base: string, req: CreateRoom): Promise<RoomSummary> {
  const r = await call(`${base}/api/rooms`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req) });
  const j = (await r.json().catch(() => ({}))) as RoomSummary & { error?: string; details?: string[] };
  if (r.status === 429) throw new OnlineError('建立房間太頻繁了，等一分鐘再試');
  if (!r.ok) throw new OnlineError(j.error ?? `主機回應 ${r.status}`, j.details ?? []);
  return j;
}
