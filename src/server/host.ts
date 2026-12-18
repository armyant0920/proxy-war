/**
 * The packaged host (proxy-war-host.exe and friends): a lobby server with the
 * browser client built in. Double-click it, and friends on the same network
 * open the address it prints (or type it into the game's 「線上…」).
 *
 *   proxy-war-host [--port 8787] [--no-open] [--max-rooms 20]
 *
 * Built by `npm run package:host` (scripts/package-host.ts) into a single
 * executable with Node's single-executable-application support.
 */
import { spawn } from 'node:child_process';
import { BUILD } from '../bots/replay';
import { lanAddresses } from './addresses';
import { serve } from './main';

declare const __CLIENT_HTML__: string;

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

/** Keep the console window open after an error, so a double-clicked exe shows why it stopped. */
function fail(msg: string): void {
  console.error(`\n${msg}\n\n按 Enter 關閉。`);
  process.stdin.resume();
  process.stdin.once('data', () => process.exit(1));
  setTimeout(() => process.exit(1), 10 * 60_000).unref();
}

function openBrowser(url: string): void {
  const [cmd, args] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    const p = spawn(cmd, args as string[], { detached: true, stdio: 'ignore' });
    p.on('error', () => {});
    p.unref();
  } catch {
    // no browser to open (a server without a desktop): the address is printed anyway
  }
}

const port = Number(arg('port') ?? process.env.PORT ?? 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`埠號不對：${arg('port')}`);
else {
  process.on('uncaughtException', (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') fail(`埠號 ${port} 已經被佔用（可能已經開了一個主機）。改用別的埠號：proxy-war-host --port ${port + 1}`);
    else fail(`主機發生錯誤：${e.message}`);
  });
  serve({ port, clientHtml: __CLIENT_HTML__, maxRooms: arg('max-rooms') ? Number(arg('max-rooms')) : undefined }).then(({ port: p }) => {
    const local = `http://localhost:${p}`;
    const lan = lanAddresses();
    console.log(`proxy-war 主機 ${BUILD} 已啟動`);
    console.log('');
    console.log(`  你自己：  ${local}`);
    for (const a of lan) console.log(`  朋友：    http://${a}:${p}   （或在遊戲的「線上…」輸入 ${a}:${p}）`);
    if (!lan.length) console.log('  （找不到區網位址：這台電腦可能沒有連上網路）');
    console.log('');
    console.log('朋友連不進來時：確認在同一個網路，並在 Windows 防火牆的詢問視窗按「允許」。');
    console.log('關掉這個視窗就會關閉主機，所有房間一起結束。');
    if (!process.argv.includes('--no-open')) openBrowser(local);
  });
}
