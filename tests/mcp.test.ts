import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { GameLink, createMcpServer } from '../src/mcp/bridge';
import { startServer, type ServerOptions } from '../src/server/main';

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function setup(opts: Partial<ServerOptions>) {
  const srv = await startServer({ port: 0, seats: [{ kind: 'agent' }, { kind: 'bot', style: 'rush' }], seed: 3, tickMs: 5, ...opts });
  const link = new GameLink(`ws://localhost:${srv.port}/ws`, 0, 'test');
  const mcp = createMcpServer(link);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1' });
  await Promise.all([mcp.connect(a), client.connect(b)]);
  cleanup = async () => {
    await client.close();
    link.close();
    await srv.close();
  };
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    const t = (r.content as { type: string; text: string }[]).map((c) => c.text).join('\n');
    if (r.isError) throw new Error(t);
    return t;
  };
  return { srv, client, call, link };
}

describe('MCP bridge', () => {
  it('exposes the commander tools with instructions', async () => {
    const { client } = await setup({});
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(
      ['attack', 'attack_move', 'build', 'capture', 'get_map', 'get_rules', 'get_situation', 'move', 'produce', 'set_rally', 'stop', 'wait_for_event'].sort(),
    );
    expect(client.getInstructions()).toMatch(/wait_for_event/);
  });

  it('a commander using only MCP tools plays a full match to the end', async () => {
    const { call, srv } = await setup({});
    expect(await call('get_rules')).toMatch(/WIN: destroy the enemy hq/);
    expect(await call('get_map')).toMatch(/Legend/);
    let text = await call('get_situation');
    expect(text).toMatch(/G1 at/);
    // A simple, scripted "commander": keep producing, take point A with the
    // first group, throw everything else at the enemy base.
    let captured = false;
    for (let i = 0; i < 150 && !/GAME OVER/.test(text); i++) {
      const hq = /hq#(\d+) at .*produces/.exec(text)?.[1];
      if (hq && !/queue: /.test(text)) await call('produce', { building_id: Number(hq), unit_type: 'rifleman', count: 2 });
      if (!captured) {
        expect(await call('capture', { units: ['G1'], point: 'A' })).toMatch(/^ok: \d+ units capturing A/);
        captured = true;
      } else {
        const target = /Known enemy buildings:\n\s+hq#\d+ at \(([\d.]+),([\d.]+)\)/.exec(text) ?? /enemy start position: \(([\d.]+),([\d.]+)\)/.exec(text);
        if (target) await call('attack_move', { units: ['all'], x: Number(target[1]) + 1, y: Number(target[2]) + 1 });
      }
      text = await call('wait_for_event', { max_seconds: 15 });
    }
    expect(text).toMatch(/GAME OVER/);
    expect(srv.room.state.over).toBe(true);
  }, 120_000);

  it('reports bad references and refused orders clearly', async () => {
    const { call } = await setup({});
    await call('get_situation');
    await expect(call('move', { units: ['G9'], x: 5, y: 5 })).rejects.toThrow(/unknown unit reference "G9"/);
    expect(await call('build', { x: 0, y: 0 })).toMatch(/refused: (BLOCKED|OUT_OF_RANGE|NOT_ENOUGH_RESOURCES|UNEXPLORED)/);
  }, 30_000);

  it('in decision-window mode, wait_for_event ends the turn and returns at the next window', async () => {
    const { call, srv } = await setup({ window: 2, tickMs: 0 });
    const first = await call('get_situation');
    expect(first).toMatch(/Decision windows/);
    expect(srv.room.state.tick).toBe(0);
    await call('attack_move', { units: ['all'], x: 30, y: 22 });
    const next = await call('wait_for_event');
    expect(next).toMatch(/time 0:02 \(tick 40\)/);
    expect(srv.room.state.tick).toBe(40);
  }, 30_000);
});
