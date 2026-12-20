// Offer a generated file (a map, a content pack, a replay) to the player.
// Inside a Claude artifact the page cannot download by itself: the runtime's
// `downloads` capability asks the viewer to confirm and saves it (on phones the
// share sheet). Elsewhere a plain download link does it.

interface DownloadsNs {
  save(req: { filename: string; data: string }): Promise<{ status: 'saved' | 'delivered' }>;
}
interface DownloadsError {
  code: string;
  message?: string;
}

let ns: Promise<DownloadsNs | null> | null = null;

function runtimeDownloads(): Promise<DownloadsNs | null> {
  if (ns) return ns;
  const rt = (globalThis as { claude?: { use?: (name: string) => Promise<unknown> } }).claude;
  if (typeof rt?.use !== 'function') return (ns = Promise.resolve(null));
  ns = Promise.race([
    rt.use('downloads').then((d) => (d && typeof (d as DownloadsNs).save === 'function' ? (d as DownloadsNs) : null)).catch(() => null),
    new Promise<null>((ok) => setTimeout(() => ok(null), 10_000)),
  ]);
  return ns;
}

/** Inside a Claude viewer (where a plain download link does nothing). */
export function inClaudeViewer(): boolean {
  return typeof (globalThis as { claude?: { use?: unknown } }).claude?.use === 'function';
}

/**
 * Save `text` as `filename`. Resolves to a short message for a toast
 * ('' when the browser just downloads it).
 */
export async function saveFile(filename: string, text: string): Promise<string> {
  if (inClaudeViewer()) {
    const d = await runtimeDownloads();
    if (!d) return '這裡不能存檔：請改用「複製」，或在瀏覽器裡打開遊戲';
    try {
      await d.save({ filename, data: text });
      return `已存檔：${filename}`;
    } catch (e) {
      const code = (e as DownloadsError)?.code;
      if (code === 'declined') return '已取消存檔';
      if (code === 'rate_limited') return '已經有一個存檔視窗開著，等一下再試';
      if (code === 'host_unavailable') return '這個 app 不能存檔：請改用「複製」，或在瀏覽器、電腦上打開遊戲';
      return `存檔失敗（${code ?? '未知原因'}）：請改用「複製」`;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return '';
}
