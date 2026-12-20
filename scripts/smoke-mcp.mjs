// Run the bundled MCP bridge the way Claude Desktop runs the extension (stdio, settings in the
// environment), check it hosts a game by itself: tools listed, the first tool call starts a server,
// the game page is served, a player can join and the agent then sees the battle.
//   node scripts/smoke-mcp.mjs [dist-mcp/proxy-war-mcp.mjs] [--play]   (--play: Claude's side plays the match to the end)
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { WebSocket } from 'ws';

const file = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'dist-mcp/proxy-war-mcp.mjs';
const port = 8796;
const fail = (msg) => {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
};
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [file],
  env: { ...process.env, PROXY_WAR_PORT: String(port), PROXY_WAR_WINDOW: process.argv.includes('--play') ? '0' : '5', PROXY_WAR_OPEN: 'false' },
  stderr: 'pipe',
});
let log = '';
transport.stderr?.on('data', (d) => (log += d));
const client = new Client({ name: 'smoke', version: '1' });
await client.connect(transport);
const tools = (await client.listTools()).tools.map((t) => t.name);
for (const t of ['get_rules', 'get_situation', 'wait_for_event']) if (!tools.includes(t)) fail(`tool ${t} missing (${tools.join(', ')})`);

// First tool call: the bridge starts its own server and takes the agent seat.
const text = (r) => r.content.map((c) => c.text ?? '').join('\n');
const rules = await client.callTool({ name: 'get_rules', arguments: {} });
if (rules.isError) fail(`get_rules: ${text(rules)}\n${log}`);
const page = await (await fetch(`http://127.0.0.1:${port}/`)).text();
if (!page.includes('<canvas')) fail('game page not served');
const info = await (await fetch(`http://127.0.0.1:${port}/api/info`)).json();
const main = info.rooms.find((r) => r.code === info.mainRoom);
if (!main || main.seats[0].kind !== 'human' || main.seats[1].kind !== 'agent' || !main.seats[1].taken) fail(`room: ${JSON.stringify(main)}`);

// The player joins; the game starts and the agent sees it.
const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
await new Promise((ok, no) => {
  ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', role: 'human' })));
  ws.on('message', (d) => JSON.parse(String(d)).t === 'welcome' && ok());
  ws.on('error', no);
});
const sit = await client.callTool({ name: 'get_situation', arguments: {} });
if (sit.isError || !/localhost:8796/.test(text(sit))) fail(`situation should name the game page:\n${text(sit)}`);
console.log(`OK ${file}: ${tools.length} tools, game page at :${port}, window ${main.window}s, player joined`);

// --play: Claude's side plays the match to the end with nothing but tool calls (the player sits still, at 8× speed).
if (process.argv.includes('--play')) {
  ws.send(JSON.stringify({ t: 'control', action: 'speed', value: 8 }));
  const diag = text(await client.callTool({ name: 'diagnose', arguments: {} }));
  if (!/"joined": "joined"/.test(diag)) fail(`diagnose should say the bridge joined:\n${diag}`);
  let s = text(sit);
  const t0 = Date.now();
  for (let turn = 0; !/GAME OVER/.test(s); turn++) {
    if (Date.now() - t0 > 240_000) fail(`no winner after 4 minutes:\n${s.slice(0, 1500)}`);
    const hq = /hq#(\d+) at .*produces/.exec(s)?.[1];
    if (hq && !/queue: /.test(s)) await client.callTool({ name: 'produce', arguments: { building_id: Number(hq), unit_type: 'rifleman', count: 2 } });
    const target = /Known enemy buildings:\n\s+hq#\d+ at \(([\d.]+),([\d.]+)\)/.exec(s) ?? /enemy start position: \(([\d.]+),([\d.]+)\)/.exec(s);
    if (target) await client.callTool({ name: 'attack_move', arguments: { units: ['all'], x: Number(target[1]) + 1, y: Number(target[2]) + 1 } });
    s = text(await client.callTool({ name: 'wait_for_event', arguments: { max_seconds: 15 } }));
  }
  if (!/GAME OVER.*(you won|winner: you|YOU WON)/is.test(s)) console.log(`(game over text: ${/GAME OVER[^\n]*/.exec(s)?.[0]})`);
  console.log(`OK played to the end in ${((Date.now() - t0) / 1000).toFixed(0)} s: ${/GAME OVER[^\n]*/.exec(s)?.[0]}`);
}
ws.close();
await client.close();
process.exit(0);
