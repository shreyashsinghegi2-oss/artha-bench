/**
 * Insertion-ordered key/value store that never holds more than `maxEntries` items.
 *
 * Reports and batch jobs live in server memory. Without a cap, a client posting
 * reports (each up to the 2 MB body limit) could grow the process until it is
 * killed. When a new key would exceed the cap, the oldest entries are dropped
 * first. Writing to an existing key refreshes its position, so recently used
 * items are the last to go.
 */
export class BoundedStore<V> {
  private readonly entries = new Map<string, V>();

  constructor(private readonly maxEntries: number) {
    if (!Number.isInteger(maxEntries) || maxEntries <= 0) {
      throw new RangeError('maxEntries must be a positive integer');
    }
  }

  get(key: string): V | undefined {
    return this.entries.get(key);
  }

  set(key: string, value: V): void {
    // Delete first so an overwrite moves to the newest position.
    this.entries.delete(key);
    this.entries.set(key, value);
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next();
      if (oldest.done) return;
      this.entries.delete(oldest.value);
    }
  }

  delete(key: string): boolean {
    return this.entries.delete(key);
  }

  get size(): number {
    return this.entries.size;
  }
}
