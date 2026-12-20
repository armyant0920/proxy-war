import { describe, expect, it } from 'vitest';
import { routeSpoken, voiceTrouble } from '../src/client/voice';

const to = [
  { key: 'det:1', names: ['北', '分隊北', '北分隊'] },
  { key: 'det:2', names: ['分隊2', '分隊分隊2', '分隊2分隊'] },
];

describe('voice orders', () => {
  it('goes to the teammate named first, without the name', () => {
    expect(routeSpoken('北分隊，守住 C 點', to, null)).toMatchObject({ target: { key: 'det:1' }, text: '守住 C 點' });
    expect(routeSpoken('分隊 2 撤退', to, 'det:1')).toMatchObject({ target: { key: 'det:2' }, text: '撤退' });
  });
  it('else to the last one spoken to, else the first', () => {
    expect(routeSpoken('全部往中間推', to, 'det:2')).toMatchObject({ target: { key: 'det:2' }, text: '全部往中間推' });
    expect(routeSpoken('全部往中間推', to, null)).toMatchObject({ target: { key: 'det:1' } });
    expect(routeSpoken('嗨', [], null)).toBeNull();
  });
  it('explains trouble in plain words, and says nothing when the player just stopped', () => {
    expect(voiceTrouble('stopped')).toBe('');
    expect(voiceTrouble('not_granted')).toContain('麥克風');
    expect(voiceTrouble('unavailable')).toContain('打字');
    expect(voiceTrouble('whatever')).toContain('打字');
  });
});
