// Start a packaged host, check its lobby works (info, create a room, page served), stop it.
//   node scripts/smoke-host.mjs dist-host/proxy-war-host-<target>[.exe]
import { spawn } from 'node:child_process';

const exe = process.argv[2];
const port = 8795;
const base = `http://127.0.0.1:${port}`;
const p = spawn(exe, ['--port', String(port), '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
p.stdout.on('data', (d) => (out += d));
p.stderr.on('data', (d) => (out += d));
const fail = (msg) => {
  console.error(`FAIL: ${msg}\n--- host output ---\n${out}`);
  p.kill();
  process.exit(1);
};
let info;
for (let i = 0; i < 60 && !info; i++) {
  await new Promise((r) => setTimeout(r, 500));
  try {
    const r = await fetch(`${base}/api/info`);
    if (r.ok) info = await r.json();
  } catch {}
}
if (!info?.server) fail('no /api/info within 30 s');
const room = await (await fetch(`${base}/api/rooms`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seats: ['human', 'bot:rush'] }) })).json();
if (!/^[A-Z2-9]{4}$/.test(room.code ?? '')) fail(`room not created: ${JSON.stringify(room)}`);
const page = await (await fetch(`${base}/`)).text();
if (!page.includes('<canvas')) fail('client page not served');
console.log(`OK ${exe}: build ${info.build}, room ${room.code}, page ${(page.length / 1e3).toFixed(0)} kB`);
p.kill();
process.exit(0);
