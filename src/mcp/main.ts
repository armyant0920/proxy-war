/**
 * Stdio entry point for MCP clients.
 *   node dist-mcp/proxy-war-mcp.mjs [--url ws://localhost:8787/ws] [--seat 1]
 * (or during development: npx tsx src/mcp/main.ts …)
 * Never write to stdout here: it carries the MCP protocol. Logs go to stderr.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { GameLink, createMcpServer } from './bridge';

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const url = arg('url', 'ws://localhost:8787/ws')!;
const seat = arg('seat') ? Number(arg('seat')) : undefined;
const link = new GameLink(url, seat, arg('name', 'claude'));
const server = createMcpServer(link);
await server.connect(new StdioServerTransport());
console.error(`proxy-war MCP bridge ready (game server ${url}${seat !== undefined ? `, seat ${seat}` : ''}); connects on first tool call`);
