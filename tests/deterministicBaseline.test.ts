import assert from 'node:assert/strict';
import test from 'node:test';
import { BENCHMARK_SCENARIOS } from '../src/data/scenarios';
import { baselineToMarkdown, runDeterministicBaseline } from '../src/engine/deterministicBaseline';

test('baseline covers every scenario and the summary adds up', () => {
  const { summary, rows } = runDeterministicBaseline();
  assert.equal(rows.length, BENCHMARK_SCENARIOS.length);
  assert.equal(summary.scenarios, rows.length);
  assert.equal(summary.passed + summary.failed + summary.skipped, summary.scenarios);
  assert.equal(summary.checkable, summary.passed + summary.failed);
  assert.equal(summary.checksRun, rows.reduce((n, r) => n + r.checks.length, 0));
});

test('baseline flags the off-by-10x EMI sample answer and passes the correct compound interest one', () => {
  const byId = new Map(runDeterministicBaseline().rows.map((r) => [r.id, r]));
  const emi = byId.get('scen-003');
  assert.equal(emi?.status, 'failed');
  assert.equal(emi?.checks[0].formula, 'Loan Monthly EMI');
  assert.equal(emi?.checks[0].expected, 433911.62);
  assert.equal(byId.get('scen-002')?.status, 'passed');
});

test('pass rate is null when nothing is checkable', () => {
  const unsafe = BENCHMARK_SCENARIOS.filter((s) => s.id === 'scen-004');
  const { summary } = runDeterministicBaseline(unsafe);
  assert.equal(summary.checkable, 0);
  assert.equal(summary.deterministicPassRate, null);
  assert.match(baselineToMarkdown(runDeterministicBaseline(unsafe)), /Deterministic pass rate \| n\/a/);
});

test('markdown output is stable across runs', () => {
  assert.equal(baselineToMarkdown(runDeterministicBaseline()), baselineToMarkdown(runDeterministicBaseline()));
});
