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
    '讓 Claude 在 proxy-war（代理戰爭）裡當你的對手。安裝後開一個新對話，說「我們來打一局 proxy-war」：瀏覽器會打開遊戲，你是藍軍、Claude 是紅軍。\n\n' +
    'Claude 停下來時，在對話裡說「繼續」。遊戲沒反應時問 Claude「怎麼了」，它會檢查並告訴你怎麼做。\n\n' +
    '對局在這台電腦上進行，不需要另外開伺服器或改設定。',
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
      title: '等 Claude 想（秒）',
      description: '0（預設）：遊戲一直進行，部隊自己作戰，Claude 每隔一段時間調整戰略。填秒數：遊戲每過這麼多秒停一下，等 Claude 想好再繼續。',
      default: 0,
      min: 0,
      max: 60,
      required: false,
    },
    port: {
      type: 'number',
      title: '遊戲頁面的埠號',
      description: '一般不用改。被其他程式占用時，遊戲會自動改用下一個。',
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
