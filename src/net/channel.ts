import type { ClientMessage, ServerMessage } from '../gateway/protocol';

/**
 * A message pipe between a client (UI, agent bridge) and a game host.
 * Over the network it is a WebSocket; in a single-page game it is an
 * in-memory link to a Room running in the same page. Messages go through
 * JSON both ways, so the in-memory link behaves exactly like the wire.
 */
export interface Channel {
  send(m: ClientMessage): void;
  close(): void;
}
export interface ChannelEvents {
  open(): void;
  message(m: ServerMessage): void;
  close(): void;
  error(e: Error): void;
}
export type Connector = ((ev: ChannelEvents) => Channel) & { label?: string };

interface WsLike {
  readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((e: unknown) => void) | null;
  onclose: ((e: unknown) => void) | null;
  onerror: ((e: unknown) => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
}
type WsCtor = new (url: string) => WsLike;

/** WebSocket connector. Browsers and Node 22 have WebSocket built in; older Node passes the `ws` package. */
export function wsConnector(url: string, Impl?: WsCtor): Connector {
  const c: Connector = (ev) => {
    const Ctor = Impl ?? ((globalThis as { WebSocket?: WsCtor }).WebSocket as WsCtor);
    const ws = new Ctor(url);
    ws.onopen = () => ev.open();
    ws.onclose = () => ev.close();
    ws.onerror = (e) => ev.error(new Error((e as { message?: string })?.message ?? 'connection failed'));
    ws.onmessage = (e) => ev.message(JSON.parse(String(e.data)) as ServerMessage);
    return {
      send: (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); },
      close: () => ws.close(),
    };
  };
  c.label = url;
  return c;
}

/** What a host must offer an in-memory client (the server's Room fits). */
export interface Host {
  connect(conn: { send(m: ServerMessage): void }): void;
  handle(conn: { send(m: ServerMessage): void }, m: ClientMessage): void;
  disconnect(conn: { send(m: ServerMessage): void }): void;
}

/** In-memory connector to a host in the same page. Delivery is async and JSON round-tripped, like a socket. */
export function memoryConnector(host: Host, label = 'local'): Connector {
  const c: Connector = (ev) => {
    let open = true;
    const later = (f: () => void) => setTimeout(() => { if (open) f(); }, 0);
    const conn = { send: (m: ServerMessage) => { const s = JSON.stringify(m); later(() => ev.message(JSON.parse(s) as ServerMessage)); } };
    host.connect(conn);
    later(() => ev.open());
    return {
      send: (m) => { const s = JSON.stringify(m); later(() => host.handle(conn, JSON.parse(s) as ClientMessage)); },
      close: () => { if (!open) return; open = false; host.disconnect(conn); ev.close(); },
    };
  };
  c.label = label;
  return c;
}
