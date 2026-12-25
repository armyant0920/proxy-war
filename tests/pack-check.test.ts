import { describe, expect, it } from 'vitest';
import { checkDelivery, checkPack, jsonIn, unwrap } from '../scripts/pack-check';
import { HIVE_LEVEL } from '../src/content/squad';
import { DEFAULT_SONGS } from '../src/audio/songs';
import LINES from '../content/lines.json';

describe('checking what comes back from outsourced work (v0.47.3)', () => {
  it('takes the JSON out of a whole AI reply', () => {
    expect(jsonIn('Claude 3, 2026-12-22\n```json\n{"a":1}\n```\n說明')).toEqual({ a: 1 });
    expect(jsonIn('here you go: {"b":2} thanks')).toEqual({ b: 2 });
  });

  it('levels: the first level passes; broken ones say what is wrong in plain words', () => {
    expect(checkPack('level', HIVE_LEVEL)).toEqual([]);
    const noBomb = { ...HIVE_LEVEL, layout: HIVE_LEVEL.layout.map((r) => r.replace('B', '.')) };
    expect(checkPack('level', noBomb).join('|')).toContain('炸彈點 B 要剛好一個');
    const ragged = { ...HIVE_LEVEL, layout: [...HIVE_LEVEL.layout.slice(0, -1), HIVE_LEVEL.layout.at(-1)!.slice(1)] };
    expect(checkPack('level', ragged).join('|')).toContain('每一行要一樣長');
    // Wall the way out in: unreachable.
    const ex = HIVE_LEVEL.layout.findIndex((r) => r.includes('X'));
    const x = HIVE_LEVEL.layout[ex]!.indexOf('X');
    const walled = HIVE_LEVEL.layout.map((r, y) => [...r].map((c, i) => (Math.abs(y - ex) <= 1 && Math.abs(i - x) <= 1 && c !== 'X') || (Math.abs(y - ex) === 2 && Math.abs(i - x) <= 2) || (Math.abs(i - x) === 2 && Math.abs(y - ex) <= 2) ? '#' : c).join(''));
    expect(checkPack('level', { ...HIVE_LEVEL, layout: walled }).join('|')).toContain('撤離點');
    expect(checkPack('level', { ...HIVE_LEVEL, creatures: { ...HIVE_LEVEL.creatures, q: 'dragon' } }).join('|')).toContain('沒有這種蟲');
  });

  it('lines, music and grounds', () => {
    expect(checkPack('lines', LINES)).toEqual([]);
    expect(checkPack('lines', { foe: { 老鷹: ['這句話實在是太長了放不進對話泡泡裡面'] } }).join('|')).toMatch(/不認得的隊員「老鷹」.*1～16 個字/);
    expect(checkPack('music', DEFAULT_SONGS)).toEqual([]);
    expect(checkPack('music', { battle: DEFAULT_SONGS.combat }).join('|')).toContain('不認得的用途「battle」');
    expect(checkPack('grounds', { mud: { name: '泥地', base: '#5a4a3a', marks: [{ kind: 'puddle', color: '#333333', density: 1 }] } }).join('|')).toContain('grounds.mud.marks[0].kind');
  });

  it('every delivery is signed inside the JSON (who made it travels with it); music tracks must line up', () => {
    const songs = { win: DEFAULT_SONGS.win };
    expect(checkDelivery('music', songs)[0]).toContain('沒有署名');
    expect(checkDelivery('music', { by: ' ', date: '2026-12-22', songs })[0]).toContain('署名 "by" 是空的');
    expect(checkDelivery('music', { by: 'Claude Opus 5.5', date: '2026-12-22', songs })).toEqual([]);
    expect(unwrap('music', { by: 'Claude Opus 5.5', date: '2026-12-22', songs })).toEqual({ by: 'Claude Opus 5.5', date: '2026-12-22', body: songs });
    const short = structuredClone(DEFAULT_SONGS.win!);
    short.tracks[0]!.notes = short.tracks[0]!.notes.split(' ').slice(2).join(' ');
    expect(checkPack('music', { win: short }).join('|')).toMatch(/對不齊/);
  });
  it("the campaign's story (v0.60): nine chapters in the game's order, short enough for the briefing; signed like the rest", async () => {
    const { SQUAD_CAMPAIGN } = await import('../src/content/squad');
    const own = SQUAD_CAMPAIGN.chapters.map((c) => ({ level: c.level, title: c.title, before: c.before, after: c.after }));
    expect(checkPack('story', own)).toEqual([]);
    expect(checkDelivery('story', { by: 'Some AI 1.0', date: '2026-12-25', story: '…', chapters: own })).toEqual([]);
    expect(checkDelivery('story', { chapters: own }).join('|')).toContain('署名');
    const swapped = [own[1], own[0], ...own.slice(2)];
    expect(checkPack('story', swapped).join('|')).toContain('順序不能改');
    expect(checkPack('story', own.slice(1)).join('|')).toContain('要剛好 9 關');
    expect(checkPack('story', [{ ...own[0], before: ['只有一句。'], after: '長'.repeat(41), title: '一' }, ...own.slice(1)]).join('|')).toMatch(/title 要 2～5 個字.*before 要 2～3 句.*after 要一句/);
  });
});
