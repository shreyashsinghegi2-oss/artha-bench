import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { computeVerificationCode } from '../server/reportDigest';

// These tests exercise the real Express app over HTTP without any provider key,
// so they never reach Groq or the network. Env must be set before server.ts loads.
process.env.GROQ_API_KEY = '';
process.env.ARTHA_RATE_LIMIT_MAX = '1000';
process.env.ARTHA_TUTOR_RATE_LIMIT_MAX = '3';
process.env.ARTHA_RATE_LIMIT_SALT = 'api-test-salt';
process.env.ARTHA_MAX_STORED_REPORTS = '5';
process.env.ARTHA_MAX_STORED_BATCHES = '2';

let server: Server;
let base = '';

async function call(path: string, init?: RequestInit) {
  const res = await fetch(`${base}${path}`, init);
  const body = await res.json();
  return { status: res.status, body } as { status: number; body: any };
}

function postJson(path: string, payload: unknown) {
  return call(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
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

describe('GET /api/health', () => {
  it('reports the deterministic engine as ready and Groq as not configured without a key', async () => {
    const { status, body } = await call('/api/health');
    assert.equal(status, 200);
    assert.equal(body.status, 'ok');
    assert.equal(body.deterministicEngine.ready, true);
    assert.equal(body.groq.configured, false);
    assert.equal(body.groq.verified, false);
    assert.equal(body.groq.state, 'not_configured');
  });
});

describe('POST /api/providers/groq/verify', () => {
  it('answers 503 not_configured instead of calling the provider when no key is set', async () => {
    const { status, body } = await postJson('/api/providers/groq/verify', {});
    assert.equal(status, 503);
    assert.equal(body.verified, false);
    assert.equal(body.state, 'not_configured');
  });
});

describe('POST /api/evaluate-answer', () => {
  it('rejects a request with no question or answer', async () => {
    const { status, body } = await postJson('/api/evaluate-answer', { question: 'What is EMI?' });
    assert.equal(status, 400);
    assert.match(body.error, /required/i);
  });
});

describe('POST /api/research-evidence', () => {
  it('rejects a request missing country, topic or question', async () => {
    const { status } = await postJson('/api/research-evidence', { country: 'IN' });
    assert.equal(status, 400);
  });
});

describe('reports store', () => {
  const report = {
    id: 'rep-test-1',
    runId: 'run-1',
    timestamp: '2026-01-01T00:00:00.000Z',
    overallScore: 88,
    reliabilityLevel: 'High',
    providerMetadata: { primaryModel: 'model-a', secondaryModel: 'model-b' },
  };
  const signed = { ...report, verificationCode: computeVerificationCode(report) };

  it('rejects a report without an id', async () => {
    const { status } = await postJson('/api/reports', { overallScore: 50 });
    assert.equal(status, 400);
  });

  it('rejects a report whose id is not a non-empty string', async () => {
    for (const id of [5, { nested: true }, ['x'], '']) {
      const { status } = await postJson('/api/reports', { id, overallScore: 50 });
      assert.equal(status, 400, JSON.stringify(id));
    }
  });

  it('keeps only the newest reports once the configured cap is reached', async () => {
    for (let i = 1; i <= 8; i += 1) {
      assert.equal((await postJson('/api/reports', { id: `rep-cap-${i}`, overallScore: i })).status, 200);
    }
    assert.equal((await call('/api/reports/rep-cap-1')).status, 404);
    assert.equal((await call('/api/reports/rep-cap-3')).status, 404);
    assert.equal((await call('/api/reports/rep-cap-4')).status, 200);
    assert.equal((await call('/api/reports/rep-cap-8')).status, 200);
  });

  it('saves, reads, verifies and deletes a report', async () => {
    const saved = await postJson('/api/reports', signed);
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body, { status: 'saved', id: 'rep-test-1' });

    const fetched = await call('/api/reports/rep-test-1');
    assert.equal(fetched.status, 200);
    assert.equal(fetched.body.overallScore, 88);

    const verified = await call('/api/reports/rep-test-1/verify');
    assert.equal(verified.status, 200);
    assert.equal(verified.body.verified, true);
    assert.equal(verified.body.verificationCode, signed.verificationCode);
    assert.equal(verified.body.primaryModel, 'model-a');

    const removed = await call('/api/reports/rep-test-1', { method: 'DELETE' });
    assert.equal(removed.status, 200);
    assert.equal((await call('/api/reports/rep-test-1')).status, 404);
  });

  it('returns 404 for an unknown report on read and verify', async () => {
    assert.equal((await call('/api/reports/does-not-exist')).status, 404);
    const verify = await call('/api/reports/does-not-exist/verify');
    assert.equal(verify.status, 404);
    assert.equal(verify.body.verified, false);
  });

  it('does not verify a report whose content was edited after the code was issued', async () => {
    await postJson('/api/reports', { ...signed, id: 'rep-edited', overallScore: 99 });
    const verified = await call('/api/reports/rep-edited/verify');
    assert.equal(verified.status, 200);
    assert.equal(verified.body.verified, false);
    assert.match(verified.body.message, /does not match/);
  });

  it('verifies a stored report that has no providerMetadata without crashing', async () => {
    const bare = { id: 'rep-no-meta', overallScore: 40 };
    await postJson('/api/reports', { ...bare, verificationCode: computeVerificationCode(bare) });
    const verified = await call('/api/reports/rep-no-meta/verify');
    assert.equal(verified.status, 200);
    assert.equal(verified.body.verified, true);
    assert.equal(verified.body.primaryModel, undefined);
  });
});

describe('batches', () => {
  it('creates a job, clamps concurrency and retries, and supports cancel', async () => {
    const created = await postJson('/api/batches', {
      scenarioIds: ['scen-003'],
      concurrency: 99,
      retryCount: -5,
    });
    assert.equal(created.status, 200);
    assert.equal(created.body.totalItems, 1);
    assert.equal(created.body.concurrency, 8);
    assert.equal(created.body.retryCount, 0);

    const id = created.body.id as string;
    const cancelled = await postJson(`/api/batches/${id}/cancel`, {});
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.status, 'cancelled');

    const read = await call(`/api/batches/${id}`);
    assert.equal(read.status, 200);
    assert.equal(read.body.id, id);
  });

  it('gives every batch its own id and keeps only the newest jobs', async () => {
    const created = await Promise.all(
      [1, 2, 3].map(() => postJson('/api/batches', { scenarioIds: ['scen-003'] })),
    );
    const ids = created.map((c) => c.body.id as string);
    assert.equal(new Set(ids).size, 3);
    // The cap is 2, so the first of the three jobs has been dropped.
    const reads = await Promise.all(ids.map((id) => call(`/api/batches/${id}`)));
    assert.equal(reads.filter((r) => r.status === 200).length, 2);
    assert.equal(reads.filter((r) => r.status === 404).length, 1);
    for (const id of ids) await postJson(`/api/batches/${id}/cancel`, {});
  });

  it('answers 400 to a malformed body and keeps serving requests', async () => {
    const malformed: unknown[] = [
      { scenarioIds: 5 },
      { scenarioIds: 'scen-003' },
      { scenarioIds: [3] },
      { concurrency: 'fast' },
      { retryCount: {} },
      ['scen-003'],
    ];
    for (const payload of malformed) {
      const { status, body } = await postJson('/api/batches', payload);
      assert.equal(status, 400, JSON.stringify(payload));
      assert.match(body.error, /invalid batch request/i);
    }
    assert.equal((await call('/api/health')).status, 200);
  });

  it('answers 400 when no scenario matches instead of running an empty batch', async () => {
    const { status, body } = await postJson('/api/batches', { scenarioIds: ['scen-does-not-exist'] });
    assert.equal(status, 400);
    assert.match(body.error, /no scenario matches/i);
  });

  it('returns 404 for an unknown batch on read and cancel', async () => {
    assert.equal((await call('/api/batches/nope')).status, 404);
    assert.equal((await postJson('/api/batches/nope/cancel', {})).status, 404);
  });
});

describe('POST /api/tutor/chat', () => {
  // Kept last: it deliberately exhausts the tutor rate limit for this test client.
  it('rejects invalid input, then rate limits after the configured maximum', async () => {
    for (let i = 0; i < 3; i += 1) {
      const { status, body } = await postJson('/api/tutor/chat', {});
      assert.equal(status, 400);
      assert.equal(body.error.code, 'INVALID_TUTOR_INPUT');
    }
    const limited = await postJson('/api/tutor/chat', {});
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error.code, 'TUTOR_RATE_LIMITED');
  });
});
