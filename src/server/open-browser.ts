import { spawn } from 'node:child_process';

/** Open a URL in the default browser; silently does nothing where there is none (a server without a desktop). */
export function openBrowser(url: string): void {
  const [cmd, args] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    const p = spawn(cmd, args as string[], { detached: true, stdio: 'ignore' });
    p.on('error', () => {});
    p.unref();
  } catch {
    // no browser to open: the address is printed anyway
  }
}
