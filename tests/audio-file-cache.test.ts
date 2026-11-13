import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioFileCache } from '../src/infrastructure/audio/AudioFileCache.js';

const shot = 'https://game.example/assets/Shoot-A1b2C3d4.mp3';
const newShot = 'https://game.example/assets/Shoot-B2c3D4e5.mp3';
const readBlob = globalThis.fetch;

function audioResponse() {
  return new Response('audio bytes', { headers: { 'Content-Type': 'audio/mpeg' } });
}

afterEach(() => vi.unstubAllGlobals());

describe('audio file cache', () => {
  it('shares a download and reuses complete bytes across sessions until the URL changes', async () => {
    const stored = new Map<string, Response>();
    const cache = {
      match: vi.fn(async (url: string) => stored.get(url)?.clone()),
      put: vi.fn(async (url: string, response: Response) => {
        stored.set(url, response);
      }),
    };
    const open = vi.fn(async () => cache);
    const download = vi.fn(async () => audioResponse());
    vi.stubGlobal('caches', { open });
    vi.stubGlobal('fetch', download);

    const first = new AudioFileCache(true);
    const downloadShot = first.load(shot, 'auto');
    expect(first.load(shot, 'auto')).toBe(downloadShot);
    expect(await (await readBlob((await downloadShot)!)).text()).toBe('audio bytes');
    expect(download).toHaveBeenCalledOnce();
    expect(cache.put).toHaveBeenCalledOnce();
    first.dispose();

    const second = new AudioFileCache(true);
    expect(await (await readBlob((await second.load(shot, 'auto'))!)).text()).toBe('audio bytes');
    expect(download).toHaveBeenCalledOnce();
    expect(open.mock.calls[0]).toEqual(open.mock.calls[1]);
    expect(await second.load(newShot, 'auto')).toMatch(/^blob:/);
    expect(download).toHaveBeenCalledTimes(2);
    second.dispose();
  });

  it('rejects partial files and HTML responses and can retry a failed download', async () => {
    const put = vi.fn(async () => {});
    vi.stubGlobal('caches', { open: async () => ({ match: async () => undefined, put }) });
    const download = vi
      .fn(async () => audioResponse())
      .mockResolvedValueOnce(new Response('partial', { status: 206 }))
      .mockResolvedValueOnce(new Response('<html>', { headers: { 'Content-Type': 'text/html' } }));
    vi.stubGlobal('fetch', download);
    const files = new AudioFileCache(true);

    expect(await files.load(shot, 'auto')).toBeNull();
    expect(await files.load(shot, 'auto')).toBeNull();
    expect(put).not.toHaveBeenCalled();
    expect(await files.load(shot, 'auto')).toMatch(/^blob:/);
    files.dispose();
  });

  it('still returns a playable local URL if cache storage is unavailable', async () => {
    vi.stubGlobal('caches', {
      open: vi.fn().mockRejectedValue(new DOMException('Storage disabled')),
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => audioResponse()),
    );
    const files = new AudioFileCache(true);
    const src = (await files.load(shot, 'auto'))!;
    expect(await (await readBlob(src)).text()).toBe('audio bytes');
    files.dispose();
    await expect(readBlob(src)).rejects.toThrow();
  });
});
