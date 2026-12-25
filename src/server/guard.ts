// Who may talk to a proxy-war server, and how much. A host runs on someone's own computer: any
// web page that person visits could otherwise reach it at localhost and create rooms or send
// commands (issue #71). Programs (the desktop extension, command-line agents) send no Origin.

/** Private-network and local addresses: the host's own page, or a friend's host on the same network. */
function localHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h === '::1') return true;
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (!m) return /^f[cd][0-9a-f]{2}:/.test(h) || /^fe80:/.test(h); // IPv6 private and link-local
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}

/**
 * May a request with this Origin header use the server? No Origin (not a browser page): yes.
 * A page on a local or private-network address over http(s): yes. Anything listed in `extra`
 * (exact origins, "null" for a page opened from disk, "*" for anything): yes. Else no — in
 * particular public web sites, and pages opened from disk unless the host allows them.
 */
export function originAllowed(origin: string | undefined, extra: readonly string[] = []): boolean {
  if (origin === undefined || origin === '') return true;
  if (extra.includes('*') || extra.includes(origin)) return true;
  if (origin === 'null') return false;
  try {
    const u = new URL(origin);
    return (u.protocol === 'http:' || u.protocol === 'https:') && localHost(u.hostname);
  } catch {
    return false;
  }
}

/** A token bucket: `rate` per second, up to `burst` at once. */
export class Bucket {
  private tokens: number;
  private at: number;
  constructor(private readonly rate: number, private readonly burst: number, now = Date.now()) {
    this.tokens = burst;
    this.at = now;
  }
  take(now = Date.now()): boolean {
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.at) / 1000) * this.rate);
    this.at = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/** Limits for one server. */
export const LIMITS = {
  /** Open connections in all. */
  connections: 64,
  /** Open connections from one address. */
  perAddress: 16,
  /**
   * Messages per second per connection at normal game speed (and the burst allowed); a faster
   * game allows more. Commands and observations also pay the gateway's budget.
   */
  messagesPerSecond: 40,
  messageBurst: 120,
  /** Rooms one address may create per minute. */
  roomsPerMinute: 10,
};
