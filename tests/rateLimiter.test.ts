import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FixedWindowCounter } from '../server/rateLimiter.js';

describe('FixedWindowCounter', () => {
  it('counts requests inside one window', () => {
    const limiter = new FixedWindowCounter(1000);
    assert.equal(limiter.hit('a', 0).count, 1);
    assert.equal(limiter.hit('a', 10).count, 2);
    assert.equal(limiter.hit('a', 999).count, 3);
  });

  it('keeps separate counts per key', () => {
    const limiter = new FixedWindowCounter(1000);
    limiter.hit('a', 0);
    limiter.hit('a', 1);
    assert.equal(limiter.hit('b', 2).count, 1);
  });

  it('starts a new window after resetAt passes', () => {
    const limiter = new FixedWindowCounter(1000);
    limiter.hit('a', 0);
    limiter.hit('a', 500);
    const next = limiter.hit('a', 1001);
    assert.equal(next.count, 1);
    assert.equal(next.resetAt, 2001);
  });

  it('sweeps expired keys so memory does not grow without bound', () => {
    const limiter = new FixedWindowCounter(1000);
    for (let i = 0; i < 500; i += 1) limiter.hit(`client-${i}`, 0);
    assert.equal(limiter.size, 500);
    // One request long after every earlier window expired triggers a sweep.
    limiter.hit('late', 5000);
    assert.equal(limiter.size, 1);
  });

  it('evicts the oldest keys when a burst exceeds maxKeys', () => {
    const limiter = new FixedWindowCounter(60_000, 3);
    for (const key of ['a', 'b', 'c', 'd']) limiter.hit(key, 0);
    assert.equal(limiter.size, 3);
    // "a" was evicted, so it starts again at 1 instead of continuing at 2.
    assert.equal(limiter.hit('a', 1).count, 1);
  });

  it('keeps counting an existing key when the map is at capacity', () => {
    const limiter = new FixedWindowCounter(60_000, 3);
    limiter.hit('busy', 0);
    limiter.hit('busy', 1);
    limiter.hit('x', 2);
    limiter.hit('y', 3);
    assert.equal(limiter.hit('busy', 4).count, 3);
  });

  it('rejects invalid configuration', () => {
    assert.throws(() => new FixedWindowCounter(0), RangeError);
    assert.throws(() => new FixedWindowCounter(Number.NaN), RangeError);
    assert.throws(() => new FixedWindowCounter(1000, 0), RangeError);
    assert.throws(() => new FixedWindowCounter(1000, 1.5), RangeError);
  });
});
