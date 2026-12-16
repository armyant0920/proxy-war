/**
 * Harness for an LLM commander that cannot hold a WebSocket itself (for
 * example an AI working through shell commands). Starts a game server
 * in-process and an MCP bridge for one agent seat, and exposes the bridge's
 * tools over a tiny local HTTP API:
 *   POST /call   {"name":"get_situation","args":{}}  or an array of calls → tool texts
 *   GET  /export?file=path                            → writes the replay (with decision log)
 * Usage: npx tsx scripts/llm-match.ts --seed 7 --window 15 --p0 bot:balanced [--port 8799]
 * Same MCP tools, budgets and gateway as Claude Desktop would use.
 */
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { GameLink, createMcpServer } from '../src/mcp/bridge';
import { parseSeat, startServer } from '../src/server/main';

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const seed = Number(arg('seed', '7'));
const window = Number(arg('window', '15'));
const port = Number(arg('port', '8799'));
const srv = await startServer({
  port: 0,
  seats: [parseSeat(arg('p0', 'bot:balanced')!), { kind: 'agent' }],
  seed,
  tickMs: 0,
  window,
  windowTimeoutMs: 6 * 60 * 60 * 1000,
});
const link = new GameLink(`ws://localhost:${srv.port}/ws`, 1, 'llm');
const mcp = createMcpServer(link);
const [a, b] = InMemoryTransport.createLinkedPair();
const client = new Client({ name: 'llm-match', version: '1' });
await Promise.all([mcp.connect(a), client.connect(b)]);

const call = async (c: { name: string; args?: Record<string, unknown> }) => {
  const r = await client.callTool({ name: c.name, arguments: c.args ?? {} });
  const t = (r.content as { text: string }[]).map((x) => x.text).join('\n');
  return `── ${c.name} ${r.isError ? '(ERROR) ' : ''}──\n${t}`;
};

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/export') {
      const file = url.searchParams.get('file') ?? 'replay.json';
      writeFileSync(file, JSON.stringify(srv.room.exportReplay(1)));
      res.end(`wrote ${file} (tick ${srv.room.state.tick}, over=${srv.room.state.over}, winner=${srv.room.state.winner})\n`);
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    const j = JSON.parse(body || '{}');
    const calls = Array.isArray(j) ? j : [j];
    const out: string[] = [];
    for (const c of calls) out.push(await call(c));
    res.end(out.join('\n\n') + '\n');
  } catch (e) {
    res.statusCode = 500;
    res.end(String(e) + '\n');
  }
}).listen(port, () => console.log(`llm-match: seed ${seed}, window ${window}s, P0 ${arg('p0', 'bot:balanced')}, you are P1 (red). POST http://localhost:${port}/call`));
