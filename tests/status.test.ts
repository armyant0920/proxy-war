// What the top bar says about each side: plain words, and the one thing to do when a side needs the player.
import { describe, expect, it } from 'vitest';
import { DECIDING_WARN_MS, IDLE_WARN_MS, pageAiStatus, seatStatus } from '../src/client/status';
import { Room } from '../src/server/room';

const base = { mine: false, sinceMs: 0, windowMode: false, over: false };

describe('side status', () => {
  it('an AI in the page that stopped on an error says why and offers a retry', () => {
    const s = pageAiStatus({ status: 'error', lastError: '已經用到 Claude 訂閱的用量上限，等額度恢復後再開一局。', windowMode: false });
    expect(s).toMatchObject({ who: 'Claude', level: 'bad', retry: true });
    expect(s.action).toContain('用量上限');
  });

  it('a Claude seat nobody has taken tells the player what to say in Claude Desktop', () => {
    const s = seatStatus({ kind: 'agent', connected: false }, base);
    expect(s.state).toBe('還沒接上');
    expect(s.action).toContain('我們來打一局 proxy-war');
  });

  it('a connected Claude that has gone quiet is flagged with what to do', () => {
    expect(seatStatus({ kind: 'agent', connected: true, name: 'claude', idleMs: 5_000 }, base)).toMatchObject({ who: 'Claude', state: '指揮中', level: 'ok' });
    const quiet = seatStatus({ kind: 'agent', connected: true, name: 'claude', idleMs: IDLE_WARN_MS - 1000 }, { ...base, sinceMs: 2000 });
    expect(quiet.level).toBe('warn');
    expect(quiet.action).toContain('「繼續」');
    const deciding = seatStatus({ kind: 'agent', connected: true, name: 'claude', idleMs: DECIDING_WARN_MS, deciding: true }, base);
    expect(deciding.action).toContain('遊戲在等');
  });

  it('humans and the computer need no explanation', () => {
    expect(seatStatus({ kind: 'human', connected: true }, { ...base, mine: true }).who).toBe('你');
    expect(seatStatus({ kind: 'bot', connected: true }, base).who).toBe('電腦');
    expect(seatStatus({ kind: 'human', connected: false }, base).action).toContain('等朋友');
  });
});

describe('room seat states', () => {
  it('reports who is in each seat and how long an agent has been silent', () => {
    const room = new Room({ seats: [{ kind: 'human' }, { kind: 'agent' }], seed: 1, tickMs: 0 });
    const sent: unknown[] = [];
    const human = { send: (m: unknown) => sent.push(m) };
    const agent = { send: () => undefined };
    room.connect(human);
    room.handle(human, { t: 'hello', role: 'human' });
    expect(room.seatStates()[1]).toMatchObject({ kind: 'agent', connected: false });
    room.connect(agent);
    room.handle(agent, { t: 'hello', role: 'agent', name: 'claude' });
    const later = room.seatStates(Date.now() + 120_000)[1]!;
    expect(later).toMatchObject({ connected: true, name: 'claude' });
    expect(later.idleMs).toBeGreaterThanOrEqual(119_000);
    expect(sent.some((m) => (m as { t: string }).t === 'seats')).toBe(true);
    room.stop();
  });
});

describe('AI log in plain words', () => {
  it('says what an order does, and why a refused one did not go through from the AI\'s own side', async () => {
    const { toolText, refusalText } = await import('../src/llm/plain');
    const { reasonText } = await import('../src/client/text');
    expect(toolText('attack_move', { units: ['all'], x: 40, y: 30 })).toBe('全軍攻擊前進到 (40, 30)');
    expect(toolText('capture', { units: ['G1'], point: 'c' })).toBe('G1 隊去占領 C 點');
    const why = refusalText('3 units capturing A → refused: ALREADY_OWNED', reasonText);
    expect(why).toBe('這個據點已經是自己的');
    expect(why).not.toContain('你');
  });
});
