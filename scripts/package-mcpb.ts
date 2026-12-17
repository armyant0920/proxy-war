/**
 * The Claude Desktop extension: dist-mcpb/proxy-war.mcpb (a zip of manifest.json, the bundled
 * bridge and an icon). Claude Desktop runs it with its own Node, so the player installs nothing else:
 * double-click the file (or Settings → Extensions → install), then ask Claude to play.
 *   npm run package:mcpb
 */
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { zip } from './zip';

const root = resolve('.');
// --no-client: the single-file client is already built (dist-single); --no-build: the bridge too (dist-mcp).
if (!process.argv.includes('--no-build')) execSync(`npx tsx scripts/build-mcp.ts${process.argv.includes('--no-client') ? ' --no-client' : ''}`, { stdio: 'inherit' });
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };

export const manifest = {
  manifest_version: '0.3',
  name: 'proxy-war',
  display_name: 'proxy-war（代理戰爭）',
  version: pkg.version,
  description: 'Command an army in the proxy-war RTS: Claude plays one side against you (or against a bot, another AI) in your browser.',
  long_description:
    '讓 Claude 在 proxy-war 裡當指揮官。安裝後在對話裡說「我們來打一局 proxy-war」：第一次用到工具時會在這台電腦開一局（你是藍軍、Claude 是紅軍），並在瀏覽器打開遊戲頁面。\n\n' +
    '如果這台電腦已經開著 proxy-war 主機程式，Claude 會加入主機上最新一個等待「AI 代理」的房間（在遊戲主選單「線上對戰」建立房間時把一方設成 AI 代理）。\n\n' +
    'Claude 和其他代理一樣只能透過有上限的觀察與指令作戰。',
  author: { name: 'armyant0920' },
  repository: { type: 'git', url: 'https://github.com/armyant0920/proxy-war' },
  icon: 'icon.png',
  server: {
    type: 'node',
    entry_point: 'server/proxy-war-mcp.mjs',
    mcp_config: {
      command: 'node',
      args: ['${__dirname}/server/proxy-war-mcp.mjs'],
      env: {
        PROXY_WAR_PORT: '${user_config.port}',
        PROXY_WAR_WINDOW: '${user_config.window}',
        PROXY_WAR_OPEN: '${user_config.open_browser}',
      },
    },
  },
  user_config: {
    window: {
      type: 'number',
      title: '決策窗口（秒）',
      description: '遊戲每過幾秒暫停一次，等 Claude 想完下令；0 是即時（Claude 想的時候遊戲照跑）。',
      default: 15,
      min: 0,
      max: 60,
      required: false,
    },
    port: {
      type: 'number',
      title: '埠號',
      description: '遊戲頁面的位址是 http://localhost:這個埠號。已經開著主機程式時要和它相同。',
      default: 8787,
      min: 1024,
      max: 65535,
      required: false,
    },
    open_browser: {
      type: 'boolean',
      title: '自動打開遊戲頁面',
      description: '開局時在瀏覽器打開遊戲頁面。',
      default: true,
      required: false,
    },
  },
  keywords: ['game', 'rts', 'strategy'],
  license: 'UNLICENSED',
  compatibility: { platforms: ['win32', 'darwin', 'linux'], runtimes: { node: '>=18.0.0' } },
};

const out = join(root, 'dist-mcpb');
mkdirSync(out, { recursive: true });
const bundle = zip([
  ['manifest.json', Buffer.from(JSON.stringify(manifest, null, 2))],
  ['icon.png', readFileSync(join(root, 'assets', 'icon.png'))],
  ['server/proxy-war-mcp.mjs', readFileSync(join(root, 'dist-mcp', 'proxy-war-mcp.mjs'))],
]);
writeFileSync(join(out, 'proxy-war.mcpb'), bundle);
console.log(`dist-mcpb/proxy-war.mcpb (${(bundle.length / 1024).toFixed(0)} KB)`);
