import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function withRuntime(save: (r: { filename: string; data: string }) => Promise<unknown>) {
  vi.stubGlobal('claude', { use: async (name: string) => (name === 'downloads' ? { save } : null) });
  return (await import('../src/client/save-file')).saveFile;
}

describe('saving files inside a Claude artifact (downloads capability)', () => {
  it('hands the file to the runtime and reports it', async () => {
    const got: unknown[] = [];
    const saveFile = await withRuntime(async (r) => {
      got.push(r);
      return { status: 'saved' };
    });
    expect(await saveFile('map.json', '{"a":1}')).toBe('已存檔：map.json');
    expect(got).toEqual([{ filename: 'map.json', data: '{"a":1}' }]);
  });

  it('says what happened when the player declines or the app cannot save', async () => {
    let code = 'declined';
    const saveFile = await withRuntime(async () => {
      throw { code, message: '' };
    });
    expect(await saveFile('x.json', '1')).toBe('已取消存檔');
    code = 'host_unavailable';
    expect(await saveFile('x.json', '1')).toMatch(/不能存檔/);
  });

  it('without the capability (not declared, old app) points to copying instead', async () => {
    vi.stubGlobal('claude', { use: async () => null });
    const { saveFile } = await import('../src/client/save-file');
    expect(await saveFile('x.json', '1')).toMatch(/複製/);
  });
});
