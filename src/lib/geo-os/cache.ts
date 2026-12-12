// GEO-OS honest cache (Phase 1 shared core). L1 memory entries with TTL.
// Contract: a caller receives either an explicit hit with the stored value and
// its age, or an explicit miss. Failures are never cached as values, so a
// cached payload can never masquerade as a fresh result and a failure can
// never masquerade as data.

export interface CacheEntry<T> {
  value: T;
  storedAt: number;
  ttlMs: number;
}

export interface CacheHit<T> {
  hit: boolean;
  cached: boolean;
  ageMs: number;
  value?: T;
}

export class SourceCache {
  private store = new Map<string, CacheEntry<unknown>>();

  get<T>(key: string): CacheHit<T> {
    const entry = this.store.get(key) as CacheEntry<T> | undefined;
    if (!entry) {
      return { hit: false, cached: false, ageMs: 0 };
    }
    const ageMs = Date.now() - entry.storedAt;
    if (ageMs > entry.ttlMs) {
      this.store.delete(key);
      return { hit: false, cached: false, ageMs: 0 };
    }
    return { hit: true, cached: true, ageMs, value: entry.value };
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    this.store.set(key, { value, storedAt: Date.now(), ttlMs });
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  stats(): { entries: number } {
    return { entries: this.store.size };
  }
}

export const sharedCache = new SourceCache();
