import { SoundEffect, MusicTrack, SOUND_FILES, SOUND_FALLBACKS, MUSIC_FILES } from './catalog.js';
import { AudioFileCache } from './AudioFileCache.js';

const allAudioModules = import.meta.glob(
  ['../../sprites/Звуки/**/*.{mp3,wav,ogg}', '../../sprites/Музыка/**/*.{mp3,wav,ogg}'],
  { query: '?url&no-inline', eager: true, import: 'default' },
) as Record<string, string>;

function resolveUrl(filename: string): string | null {
  for (const [path, url] of Object.entries(allAudioModules)) {
    if (path.endsWith('/' + filename)) return url;
  }
  return null;
}

const SFX_THROTTLE_MS = 80;

export class AudioManager {
  private readonly _files = new AudioFileCache(import.meta.env.PROD);
  private readonly _sfxCache = new Map<SoundEffect, HTMLAudioElement>();
  private readonly _musicCache = new Map<MusicTrack, HTMLAudioElement>();
  private readonly _lastPlayTime = new Map<SoundEffect, number>();

  private _sfxVolume = 0.5;
  private _musicVolume = 0.3;
  private _currentMusic: MusicTrack | null = null;
  private _musicPaused = false;
  private _muted = false;

  public constructor() {
    this._preload();
  }

  private _preload(): void {
    for (const effect of Object.keys(SOUND_FILES) as SoundEffect[]) {
      const fallback = SOUND_FALLBACKS[effect];
      const filename = SOUND_FILES[effect] ?? (fallback ? SOUND_FILES[fallback] : null);
      const url = filename ? resolveUrl(filename) : null;
      if (url) {
        const audio = new Audio();
        audio.preload = 'auto';
        this._sfxCache.set(effect, audio);
        void this._files.load(url, 'auto').then((src) => {
          if (src) audio.src = src;
        });
      }
    }

    for (const [track, filename] of Object.entries(MUSIC_FILES)) {
      const url = resolveUrl(filename);
      if (url) {
        const id = track as MusicTrack;
        const audio = new Audio();
        audio.preload = 'none';
        audio.loop = true;
        this._musicCache.set(id, audio);
        void this._files.load(url, 'low').then((src) => {
          if (!src) return;
          audio.src = src;
          if (this._currentMusic === id && !this._musicPaused) this._playMusic(audio);
        });
      }
    }
  }

  public playSfx(id: SoundEffect): void {
    if (this._muted) return;
    const source = this._sfxCache.get(id);
    if (!source?.src) return;

    const now = performance.now();
    const last = this._lastPlayTime.get(id);
    const isButton = id === SoundEffect.MENU_SELECT || id === SoundEffect.MENU_BACK;
    if (!isButton && last !== undefined && now - last < SFX_THROTTLE_MS) return;
    this._lastPlayTime.set(id, now);

    const clone = source.cloneNode() as HTMLAudioElement;
    clone.volume = this._sfxVolume;
    clone.play().catch(() => {});
  }

  public playMusic(track: MusicTrack): void {
    if (this._currentMusic === track) return;
    this._stopCurrentMusic();
    this._currentMusic = track;
    this._musicPaused = false;

    const audio = this._musicCache.get(track);
    if (audio?.src) this._playMusic(audio);
  }

  public stopMusic(): void {
    this._stopCurrentMusic();
    this._currentMusic = null;
  }

  public pauseMusic(): void {
    if (this._currentMusic === null) return;
    this._musicPaused = true;
    const audio = this._musicCache.get(this._currentMusic);
    audio?.pause();
  }

  public resumeMusic(): void {
    this._musicPaused = false;
    this.retryMusic();
  }

  public retryMusic(): void {
    if (this._currentMusic === null || this._musicPaused) return;
    const audio = this._musicCache.get(this._currentMusic);
    if (audio?.src && audio.paused) this._playMusic(audio);
  }

  public dispose(): void {
    this.stopMusic();
    this._files.dispose();
  }

  public get sfxVolume(): number {
    return this._sfxVolume;
  }

  public set sfxVolume(value: number) {
    this._sfxVolume = Math.max(0, Math.min(1, value));
  }

  public get musicVolume(): number {
    return this._musicVolume;
  }

  public set musicVolume(value: number) {
    this._musicVolume = Math.max(0, Math.min(1, value));
    if (this._currentMusic !== null) {
      const audio = this._musicCache.get(this._currentMusic);
      if (audio) {
        audio.volume = this._muted ? 0 : this._musicVolume;
      }
    }
  }

  public get muted(): boolean {
    return this._muted;
  }

  public set muted(value: boolean) {
    this._muted = value;
    if (this._currentMusic !== null) {
      const audio = this._musicCache.get(this._currentMusic);
      if (audio) {
        audio.volume = value ? 0 : this._musicVolume;
      }
    }
  }

  private _playMusic(audio: HTMLAudioElement): void {
    audio.volume = this._muted ? 0 : this._musicVolume;
    audio.play().catch(() => {});
  }

  private _stopCurrentMusic(): void {
    if (this._currentMusic === null) return;
    const audio = this._musicCache.get(this._currentMusic);
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
  }
}
