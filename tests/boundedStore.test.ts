import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BoundedStore } from '../server/boundedStore.js';

describe('BoundedStore', () => {
  it('stores, reads and deletes items', () => {
    const store = new BoundedStore<number>(3);
    store.set('a', 1);
    assert.equal(store.get('a'), 1);
    assert.equal(store.delete('a'), true);
    assert.equal(store.delete('a'), false);
    assert.equal(store.get('a'), undefined);
    assert.equal(store.size, 0);
  });

  it('drops the oldest entries once the cap is exceeded', () => {
    const store = new BoundedStore<number>(3);
    for (const [i, key] of ['a', 'b', 'c', 'd', 'e'].entries()) store.set(key, i);
    assert.equal(store.size, 3);
    assert.equal(store.get('a'), undefined);
    assert.equal(store.get('b'), undefined);
    assert.equal(store.get('c'), 2);
    assert.equal(store.get('e'), 4);
  });

  it('keeps a rewritten key and evicts an older one instead', () => {
    const store = new BoundedStore<number>(2);
    store.set('a', 1);
    store.set('b', 2);
    store.set('a', 10); // refreshes a, so b is now the oldest
    store.set('c', 3);
    assert.equal(store.get('a'), 10);
    assert.equal(store.get('b'), undefined);
    assert.equal(store.get('c'), 3);
    assert.equal(store.size, 2);
  });

  it('does not grow when the same key is written repeatedly', () => {
    const store = new BoundedStore<number>(2);
    for (let i = 0; i < 100; i += 1) store.set('same', i);
    assert.equal(store.size, 1);
    assert.equal(store.get('same'), 99);
  });

  it('rejects a cap that is not a positive integer', () => {
    for (const bad of [0, -1, 1.5, Number.NaN]) {
      assert.throws(() => new BoundedStore(bad), RangeError, String(bad));
    }
  });
});
