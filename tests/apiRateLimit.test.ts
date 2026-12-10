import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';

// General API rate limit, exercised over HTTP. Lives in its own file because the
// limit is read once when server.ts loads, and node:test gives each file a process.
process.env.GROQ_API_KEY = '';
process.env.ARTHA_RATE_LIMIT_MAX = '3';
process.env.ARTHA_RATE_LIMIT_SALT = 'rate-limit-test-salt';

let server: Server;
let base = '';

async function status(path: string) {
  const res = await fetch(`${base}${path}`);
  await res.arrayBuffer();
  return res.status;
}

before(async () => {
  const { default: app } = await import('../server.js');
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

// The two cases share one counter and run in order.
describe('general API rate limit', () => {
  it('does not spend the API budget on non-API requests such as pages and assets', async () => {
    for (let i = 0; i < 10; i += 1) {
      assert.notEqual(await status(`/assets/chunk-${i}.js`), 429);
    }
    for (let i = 0; i < 3; i += 1) {
      assert.equal(await status('/api/reports/missing'), 404);
    }
    assert.equal(await status('/api/reports/missing'), 429);
  });

  it('cannot be bypassed by changing the letter case of the path', async () => {
    // Express matches routes case-insensitively, so these reach the same handlers.
    assert.equal(await status('/API/reports/missing'), 429);
    assert.equal(await status('/Api/health'), 429);
  });
});
