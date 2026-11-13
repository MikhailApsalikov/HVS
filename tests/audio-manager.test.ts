import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../src/infrastructure/audio/AudioManager.js';
import { MusicTrack, SoundEffect } from '../src/infrastructure/audio/catalog.js';

const readBlob = globalThis.fetch;
const audioResponse = (file: string) =>
  new Response(file, { headers: { 'Content-Type': 'audio/mpeg' } });

class AudioDouble {
  static instances: AudioDouble[] = [];
  preload = '';
  loop = false;
  volume = 1;
  currentTime = 0;
  play = vi.fn(() => Promise.resolve());
  pause = vi.fn();
  constructor(public src = '') {
    AudioDouble.instances.push(this);
  }
  cloneNode(): AudioDouble {
    return new AudioDouble(this.src);
  }
}

beforeEach(() => {
  AudioDouble.instances = [];
  vi.stubGlobal('Audio', AudioDouble);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => audioResponse(url)),
  );
  vi.spyOn(performance, 'now').mockReturnValue(0);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('selected audio assets without a browser', () => {
  it.each([
    [SoundEffect.ADRENALINE_ACTIVATE, 'bloodlust_player_cast_head.ogg'],
    [SoundEffect.EAGLE_EYE_ACTIVATE, 'InnerFireC.ogg'],
    [SoundEffect.LIGHTNING_ARROWS_ACTIVATE, 'SPELL_LightningBolt_Impact_04.ogg'],
    [SoundEffect.LIGHTNING_SHIELD_ACTIVATE, 'LightningShieldImpact.ogg'],
    [SoundEffect.AIMED_FIRE_ACTIVATE, 'BowPullback.ogg'],
    [SoundEffect.VICTORY, 'greed_main.mp3'],
    [SoundEffect.FULL_BLOCK, 'WoodenShieldBlock1.ogg'],
    [SoundEffect.PARTIAL_BLOCK, 'WoodenShieldBlock2.ogg'],
    [SoundEffect.LAST_HOPE_ACTIVATE, 'ShieldWallTarget.ogg'],
    [SoundEffect.KILL_GOLDEN_SPIDER, 'LootCoinSmall.ogg'],
    [SoundEffect.TANK_DAMAGE, 'Takedmg.mp3'],
    [SoundEffect.PIERCING_DAMAGE, 'Takedmg.mp3'],
    [SoundEffect.PARTIAL_DEFENSE_DAMAGE, 'Takedmg.mp3'],
  ] as const)('loads and plays %s using %s', async (effect, filename) => {
    const audio = new AudioManager();
    await vi.waitFor(() =>
      expect(AudioDouble.instances.every((instance) => instance.src)).toBe(true),
    );
    const preloaded = AudioDouble.instances.length;
    audio.playSfx(effect);
    expect(AudioDouble.instances).toHaveLength(preloaded + 1);
    const played = AudioDouble.instances.at(-1)!;
    expect(await (await readBlob(played.src)).text()).toContain(filename);
    expect(played.play).toHaveBeenCalledOnce();
    expect(played.volume).toBe(0.5);
    audio.dispose();
  });

  it('sounds every rapid button press while still limiting repeated combat effects', async () => {
    const audio = new AudioManager();
    await vi.waitFor(() =>
      expect(AudioDouble.instances.every((instance) => instance.src)).toBe(true),
    );
    const preloaded = AudioDouble.instances.length;
    audio.playSfx(SoundEffect.MENU_SELECT);
    audio.playSfx(SoundEffect.MENU_SELECT);
    audio.playSfx(SoundEffect.MENU_BACK);
    audio.playSfx(SoundEffect.MENU_BACK);
    audio.playSfx(SoundEffect.SHOOT);
    audio.playSfx(SoundEffect.SHOOT);
    expect(AudioDouble.instances).toHaveLength(preloaded + 5);
    audio.dispose();
  });

  it('skips events while files are unavailable and starts only the current music after download', async () => {
    const audio = new AudioManager();
    const preloaded = AudioDouble.instances.length;
    audio.playSfx(SoundEffect.SHOOT);
    audio.playMusic(MusicTrack.MAIN_MENU);
    audio.playMusic(MusicTrack.GAMEPLAY);

    await vi.waitFor(() =>
      expect(AudioDouble.instances.every((instance) => instance.src)).toBe(true),
    );
    expect(AudioDouble.instances).toHaveLength(preloaded);
    const played = AudioDouble.instances.filter((instance) => instance.play.mock.calls.length);
    expect(played).toHaveLength(1);
    expect(decodeURI(await (await readBlob(played[0].src)).text())).toContain('24 Jungle1.mp3');

    audio.playSfx(SoundEffect.SHOOT);
    expect(AudioDouble.instances.at(-1)!.play).toHaveBeenCalledOnce();
    audio.dispose();
  });
});
