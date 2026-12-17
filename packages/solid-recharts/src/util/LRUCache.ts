// Ported from recharts 3.11.3 src/util/LRUCache.ts.
// Pure data structure — no framework surface — so behavior is byte-identical to recharts.
// Deviations from the reference are limited to satisfying this repo's type
// discipline (no `as` / no non-null `!`); `as const` is retained where applicable.

/**
 * Simple LRU (Least Recently Used) cache implementation
 */
export class LRUCache<K, V> {
  // Each value is boxed: `undefined` is a storable value, and reading it as a miss
  // would leave that entry's recency unchanged.
  private cache = new Map<K, { value: V }>();

  private maxSize: number;

  constructor(maxSize: number) {
    this.maxSize = maxSize;
  }

  get(key: K): V | undefined {
    const entry = this.cache.get(key);
    if (entry === undefined) {
      return undefined;
    }
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }

  set(key: K, value: V): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxSize) {
      // Ask the iterator whether it produced a key, instead of testing the key itself:
      // `null` and `undefined` are valid Map keys, so a nullish check would skip the
      // eviction and let the cache grow past `maxSize`.
      const oldest = this.cache.keys().next();
      if (!oldest.done) {
        this.cache.delete(oldest.value);
      }
    }
    this.cache.set(key, { value });
  }

  clear(): void {
    this.cache.clear();
  }

  size(): number {
    return this.cache.size;
  }
}
