const CACHE_NAME = 'hvs-audio';

/** Stores complete files under their content-hashed build URLs. */
export class AudioFileCache {
  private readonly requests = new Map<string, Promise<string | null>>();
  private readonly objectUrls = new Set<string>();
  private readonly abort = new AbortController();
  private cache?: Promise<Cache | undefined>;

  constructor(private readonly persistent: boolean) {}

  load(url: string, priority: RequestPriority): Promise<string | null> {
    const existing = this.requests.get(url);
    if (existing) return existing;

    const request = this.read(url, priority).catch(() => {
      this.requests.delete(url);
      return null;
    });
    this.requests.set(url, request);
    return request;
  }

  dispose(): void {
    this.abort.abort();
    for (const url of this.objectUrls) URL.revokeObjectURL(url);
    this.objectUrls.clear();
    this.requests.clear();
  }

  private async open(): Promise<Cache | undefined> {
    if (!this.persistent) return undefined;
    try {
      return await globalThis.caches?.open(CACHE_NAME);
    } catch {
      return undefined;
    }
  }

  private async read(url: string, priority: RequestPriority): Promise<string> {
    const cache = await (this.cache ??= this.open());
    const cached = await cache?.match(url).catch(() => undefined);
    const signal = this.abort.signal;
    signal.throwIfAborted();

    const response =
      cached ??
      (await fetch(url, { signal, priority, cache: this.persistent ? 'force-cache' : 'default' }));
    if (response.status !== 200 || response.headers.get('Content-Type')?.startsWith('text/html')) {
      throw new Error(`Expected a complete audio file at ${url}`);
    }

    const blob = await response.blob();
    signal.throwIfAborted();
    if (blob.size === 0) throw new Error(`Empty audio file at ${url}`);
    if (!cached && cache) {
      const copy = new Response(blob, { headers: { 'Content-Type': blob.type } });
      await cache.put(url, copy).catch(() => {});
    }

    signal.throwIfAborted();
    const objectUrl = URL.createObjectURL(blob);
    this.objectUrls.add(objectUrl);
    return objectUrl;
  }
}
