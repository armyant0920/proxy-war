/**
 * Escape text for HTML (element content and quoted attributes). Every string that did not come
 * from this source file (content packs, replays, AI replies, room names, players' typing) goes
 * through this before it reaches innerHTML.
 */
export function esc(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
