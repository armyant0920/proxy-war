/**
 * Stdio entry point for MCP clients.
 *   node dist-mcp/proxy-war-mcp.mjs [--port 8787] [--window 15] [--no-open]
 *       Local game (what the Claude Desktop extension runs): on the first tool call, join the newest
 *       room waiting for an AI agent on a host at localhost:<port>, or start a game server here
 *       (player vs this agent) and open it in the browser. See src/mcp/local.ts.
 *   node dist-mcp/proxy-war-mcp.mjs --url ws://host:8787/ws [--seat 1] [--detachment north]
 *       A given server (with --detachment: a sub-agent bound to that detachment of the seat; its lead must create it first).
 * (or during development: npx tsx src/mcp/main.ts …)
 * Settings also come from the environment (the extension's settings): PROXY_WAR_PORT, PROXY_WAR_WINDOW, PROXY_WAR_OPEN=0.
 * Never write to stdout here: it carries the MCP protocol. Logs go to stderr.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { WebSocket } from 'ws';
import { GameLink, createMcpServer } from './bridge';
import { localGameConnector } from './local';

/** The browser client, built in by scripts/build-mcp.ts (absent when run with tsx: then the bridge only joins a running host). */
declare const __CLIENT_HTML__: string | undefined;

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
/** An extension setting left empty arrives as an empty string (or an unexpanded template). */
const env = (name: string) => {
  const v = process.env[name]?.trim();
  return v && !v.startsWith('${') ? v : undefined;
};

const url = arg('url');
const seat = arg('seat') ? Number(arg('seat')) : undefined;
const det = arg('detachment');
const detachment = det === undefined ? undefined : /^\d+$/.test(det) ? Number(det) : det;
let link: GameLink;
let where: string;
if (url) {
  link = new GameLink(url, seat, arg('name', 'claude'), detachment);
  where = `game server ${url}`;
} else {
  const port = Number(arg('port') ?? env('PROXY_WAR_PORT') ?? 8787);
  const window = Math.max(0, Math.min(60, Number(arg('window') ?? env('PROXY_WAR_WINDOW') ?? 15) || 0));
  const open = !process.argv.includes('--no-open') && env('PROXY_WAR_OPEN') !== '0' && env('PROXY_WAR_OPEN') !== 'false';
  const connector = localGameConnector({
    port,
    window,
    open,
    clientHtml: typeof __CLIENT_HTML__ === 'string' ? __CLIENT_HTML__ : undefined,
    log: (m) => console.error(`proxy-war: ${m}`),
    onPage: (page, started) =>
      link.events.push({
        major: true,
        text: started
          ? `The game is at ${page} (opened in the player's browser; if it did not open, tell the player to open that address). The player is blue, you are red.`
          : `Joined a room on the player's host at ${page}.`,
      }),
    WebSocket,
  });
  link = new GameLink(connector, seat, arg('name', 'claude'), detachment);
  where = `local game on port ${port}${window ? `, decision windows every ${window}s` : ', real time'}`;
}
const server = createMcpServer(link);
await server.connect(new StdioServerTransport());
console.error(`proxy-war MCP bridge ready (${where}${seat !== undefined ? `, seat ${seat}` : ''}${det ? `, detachment ${det}` : ''}); connects on first tool call`);
