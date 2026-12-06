export interface RateLimitResult {
  /** Requests seen for this key in the current window, including this one. */
  count: number;
  /** Epoch milliseconds at which the current window ends. */
  resetAt: number;
}

interface Entry {
  count: number;
  resetAt: number;
}

/**
 * Fixed-window, in-memory request counter keyed by an opaque client id.
 *
 * Expired windows are swept out so the map cannot grow without bound when many
 * distinct clients hit the server over time. If the map still exceeds
 * `maxKeys` after a sweep (a burst of unique clients inside one window), the
 * oldest entries are evicted first.
 */
export class FixedWindowCounter {
  private readonly entries = new Map<string, Entry>();
  private nextSweepAt = 0;

  constructor(
    private readonly windowMs: number,
    private readonly maxKeys = 10_000,
  ) {
    if (!Number.isFinite(windowMs) || windowMs <= 0) {
      throw new RangeError('windowMs must be a positive number');
    }
    if (!Number.isInteger(maxKeys) || maxKeys <= 0) {
      throw new RangeError('maxKeys must be a positive integer');
    }
  }

  /** Record one request for `key` and return the updated counter. */
  hit(key: string, now: number = Date.now()): RateLimitResult {
    this.sweep(now);

    const existing = this.entries.get(key);
    if (!existing || now > existing.resetAt) {
      const fresh: Entry = { count: 1, resetAt: now + this.windowMs };
      // Re-insert so Map iteration order stays oldest-window first.
      this.entries.delete(key);
      this.entries.set(key, fresh);
      this.evictOverflow();
      return { ...fresh };
    }

    existing.count += 1;
    return { ...existing };
  }

  /** Number of keys currently tracked (useful for tests and diagnostics). */
  get size(): number {
    return this.entries.size;
  }

  private sweep(now: number): void {
    if (now < this.nextSweepAt) return;
    this.nextSweepAt = now + this.windowMs;
    for (const [key, entry] of this.entries) {
      if (now > entry.resetAt) this.entries.delete(key);
    }
  }

  private evictOverflow(): void {
    while (this.entries.size > this.maxKeys) {
      const oldest = this.entries.keys().next();
      if (oldest.done) return;
      this.entries.delete(oldest.value);
    }
  }
}
