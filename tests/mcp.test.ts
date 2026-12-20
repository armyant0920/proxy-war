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
      [
        'assign_units', 'attack', 'attack_move', 'build', 'capture', 'choose_talent', 'create_detachment', 'diagnose', 'disband_detachment', 'get_map', 'get_rules', 'pick_hero', 'use_skill',
        'get_situation', 'guard', 'move', 'produce', 'report', 'set_rally', 'set_stance', 'stop', 'update_detachment', 'wait_for_event',
      ].sort(),
    );
    expect(client.getInstructions()).toMatch(/wait_for_event/);
    // Heroes can have more than two skills: the tool must not cap the slot at 2 (patrol #64).
    const useSkill = (await client.listTools()).tools.find((t) => t.name === 'use_skill')!;
    const skill = (useSkill.inputSchema.properties as Record<string, { maximum?: number; minimum?: number }>).skill!;
    expect(skill.maximum ?? Infinity).toBeGreaterThan(4);
    expect(skill.minimum).toBe(1);
    expect(useSkill.description).toMatch(/direction skills/);
  });

  it('reports a missing room instead of hanging until the client times out', async () => {
    // Regression: a NO_ROOM reply used to leave the tool call waiting forever.
    const srv = await startServer({ port: 0, tickMs: 5, seats: [{ kind: 'agent' }, { kind: 'agent' }] });
    cleanup = () => srv.close();
    const link = new GameLink(`ws://localhost:${srv.port}/ws?room=ZZZZ`, 0, 'test');
    const outcome = await Promise.race([
      link.ensure().then(() => 'joined', (e: Error) => e.message),
      new Promise((r) => setTimeout(() => r('hung'), 3000)),
    ]);
    expect(outcome).toMatch(/no room ZZZZ/);
  });

  it('diagnose tells what is wrong in a form the player can pass on', async () => {
    const srv = await startServer({ port: 0, tickMs: 5, seats: [{ kind: 'agent' }, { kind: 'agent' }] });
    cleanup = () => srv.close();
    const link = new GameLink(`ws://localhost:${srv.port}/ws?room=GONE`, 0, 'claude');
    const mcp = createMcpServer(link);
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '1' });
    await Promise.all([mcp.connect(a), client.connect(b)]);
    const r = await client.callTool({ name: 'diagnose', arguments: {} });
    const t = (r.content as { text: string }[])[0]!.text;
    expect(t).toMatch(/could not join: no room GONE/);
    expect(t).toMatch(/問題回報/);
    expect(t).toMatch(/```json proxy-war-report/);
  });

  it('diagnose says when the game is paused waiting for this AI', async () => {
    const { call } = await setup({ window: 2 });
    await call('get_situation');
    const t = await call('diagnose');
    expect(t).toMatch(/ADVICE: The game is PAUSED WAITING FOR YOU/);
    expect(t).toMatch(/遊戲暫停中，正在等 Claude 下令/);
  });

  it('before the player opens the game, wait_for_event comes back and says so (no endless wait)', async () => {
    const { call } = await setup({ seats: [{ kind: 'human' }, { kind: 'agent' }] });
    const t0 = Date.now();
    const t = await call('wait_for_event', { max_seconds: 2 });
    expect(Date.now() - t0).toBeLessThan(6000);
    expect(t).toMatch(/has not started yet/);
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
    let fortified = false;
    expect(text).toMatch(/HERO: not picked yet/);
    expect(await call('pick_hero', { hero: 'commander' })).toMatch(/^ok/);
    let rallied = 0;
    for (let i = 0; i < 600 && !/GAME OVER/.test(text); i++) {
      if (/1\. rally \(self\) READY/.test(text) && (await call('use_skill', { skill: 1 })).startsWith('ok')) rallied++;
      if (/TALENT CHOICE waiting/.test(text)) expect(await call('choose_talent', { option: 1 })).toMatch(/^ok|ACTION_BUDGET/);
      const hq = /hq#(\d+) at .*produces/.exec(text)?.[1];
      if (hq && !/queue: /.test(text)) await call('produce', { building_id: Number(hq), unit_type: 'rifleman', count: 2 });
      if (!captured) {
        expect(await call('capture', { units: ['G1'], point: 'A' })).toMatch(/^ok: \d+ units capturing A/);
        captured = true;
      } else if (!fortified && /A \([\d.]+,[\d.]+\) OURS \| EMPTY ZONE/.test(text)) {
        const r = await call('build', { type: 'collector', point: 'A' });
        if (r.startsWith('ok')) fortified = true;
      } else {
        const target = /Known enemy buildings:\n\s+hq#\d+ at \(([\d.]+),([\d.]+)\)/.exec(text) ?? /enemy start position: \(([\d.]+),([\d.]+)\)/.exec(text);
        if (target) await call('attack_move', { units: ['all'], x: Number(target[1]) + 1, y: Number(target[2]) + 1 });
      }
      text = await call('wait_for_event', { max_seconds: 15 });
    }
    expect(text).toMatch(/GAME OVER/);
    expect(srv.room.state.over).toBe(true);
    expect(fortified).toBe(true);
    expect(rallied).toBeGreaterThan(0);
  }, 180_000);

  it('reports bad references and refused orders clearly', async () => {
    const { call } = await setup({});
    await call('get_situation');
    await expect(call('move', { units: ['G9'], x: 5, y: 5 })).rejects.toThrow(/unknown unit reference "G9"/);
    expect(await call('build', { type: 'barracks', x: 0, y: 0 })).toMatch(/refused: (BLOCKED|OUT_OF_RANGE|NOT_ENOUGH_RESOURCES|UNEXPLORED)/);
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

  it('accepts a single unit reference, and produce inside a window says the units were ordered', async () => {
    const { call, srv } = await setup({ window: 2, tickMs: 0 });
    const sit = await call('get_situation');
    expect(await call('capture', { units: 'all', point: 'A' })).not.toMatch(/error/i);
    expect(await call('stop', { units: 'G1' })).not.toMatch(/error/i);
    expect(await call('stop', { units: 'G1, all' })).toMatch(/units stopped/);
    const hq = Number(/hq#(\d+) at/.exec(sit)?.[1]);
    const r = await call('produce', { building_id: hq, unit_type: 'rifleman', count: 2 });
    expect(r).toMatch(/^2\/2 rifleman ordered/);
    // An order the HQ cannot carry out is only refused once the game advances; the refusal says which order it was.
    expect(await call('produce', { building_id: hq, unit_type: 'heavy' })).toMatch(/ordered/);
    const next = await call('wait_for_event');
    expect(next).toMatch(/refused \(produce heavy at #\d+\): CANNOT_PRODUCE/);
    expect(srv.room.exportReplay().commands.filter(([, p, c]) => p === 0 && c.type === 'produce' && c.unitType === 'rifleman')).toHaveLength(2);
  }, 30_000);

  it('lead creates a detachment over MCP; a second MCP bridge commands it as a sub-agent', async () => {
    const { call, srv } = await setup({ tickMs: 20 });
    await call('get_situation');
    // No detachment yet: a sub-agent bridge explains what is missing.
    const early = await connectSub(srv.port, 'north');
    await expect(early.call('get_situation')).rejects.toThrow(/does not exist yet/);
    await early.close();

    expect(await call('create_detachment', { name: 'north', units: ['all'], share: 40, mission: 'Take point A and hold it.' })).toMatch(/^ok: detachment "north" with 3 units and 40%/);
    const lead = await call('get_situation');
    expect(lead).toMatch(/keep 60% of the side's order budget/);
    expect(lead).toMatch(/"north" #\d+: 40% budget, 3 units, mission: Take point A/);

    const sub = await connectSub(srv.port, 'north');
    const names = (await sub.client.listTools()).tools.map((t) => t.name);
    expect(names).toContain('capture');
    expect(names).toContain('set_stance');
    expect(names).not.toContain('produce');
    expect(names).not.toContain('create_detachment');
    const view = await sub.call('get_situation');
    expect(view).toMatch(/sub-agent commanding detachment "north".*40%.*Mission: Take point A and hold it\./);
    expect(view).toMatch(/Your units \(3\) — only these obey you/);
    expect(await sub.call('capture', { units: ['all'], point: 'A' })).toMatch(/^ok: 3 units capturing A/);
    expect(await sub.call('set_stance', { units: ['G1'], stance: 'hold' })).toMatch(/^ok: 3 units now hold/);

    // Take one unit back to the lead: the sub-agent may no longer command it.
    const id = Number(/ids (\d+)/.exec(view)![1]);
    expect(await call('assign_units', { units: [id], detachment: 'lead' })).toMatch(/^ok: 1 units moved to your own command/);
    await new Promise((r) => setTimeout(r, 200));
    expect(await sub.call('stop', { units: [id] })).toMatch(/refused: NOT_YOUR_UNITS/);
    await sub.close();
  }, 60_000);

  it('orders carry a why and reports land in the side\'s decision log', async () => {
    const { call, srv } = await setup({ tickMs: 20 });
    await call('get_situation');
    expect(await call('capture', { units: ['G1'], point: 'A', why: 'A is closest and undefended' })).toMatch(/^ok/);
    expect(await call('report', { summary: 'Opening: taking A, then B. Enemy not seen yet.' })).toBe('noted');
    await new Promise((r) => setTimeout(r, 300));
    const mine = srv.room.gateway.notesFor(0, 0).entries;
    expect(mine).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'order', text: 'A is closest and undefended', order: expect.stringMatching(/佔領據點 A/) }),
        expect.objectContaining({ kind: 'report', text: 'Opening: taking A, then B. Enemy not seen yet.' }),
      ]),
    );
  }, 30_000);
});

async function connectSub(port: number, detachment: string) {
  const link = new GameLink(`ws://localhost:${port}/ws`, 0, 'sub', detachment);
  const mcp = createMcpServer(link);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'sub', version: '1' });
  await Promise.all([mcp.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    const t = (r.content as { type: string; text: string }[]).map((c) => c.text).join('\n');
    if (r.isError) throw new Error(t);
    return t;
  };
  return {
    client,
    call,
    close: async () => {
      await client.close();
      link.close();
    },
  };
}
