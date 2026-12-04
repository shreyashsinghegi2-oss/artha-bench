import assert from 'node:assert/strict';
import test from 'node:test';
import { BENCHMARK_SCENARIOS } from '../src/data/scenarios';
import { FinanceMathEngine as F } from '../src/engine/financeMath';

// Every benchmark scenario that declares a deterministic expected value must be one the engine
// can actually check, and the declared value must agree with what the engine computes from the
// question text. This keeps the dataset and the engine from drifting apart.
const withExpectedValue = BENCHMARK_SCENARIOS.filter((s) => s.deterministicExpectedValue !== undefined);

// Scenario formula labels mapped to the check names autoRunChecks reports.
const ENGINE_CHECK_NAME: Record<string, string> = {
  'Compound Future Value': 'Compound Interest FV (Annual)',
  'Loan Monthly EMI': 'Loan Monthly EMI',
  'Emergency Fund Coverage': 'Emergency Fund Coverage',
};

test('scenario ids are unique', () => {
  const ids = BENCHMARK_SCENARIOS.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('at least one scenario declares a deterministic expected value', () => {
  assert.ok(withExpectedValue.length > 0);
});

for (const s of withExpectedValue) {
  test(`${s.id}: engine checks the declared formula and agrees with the expected value`, () => {
    const declared = s.deterministicExpectedValue as number;
    const checkName = ENGINE_CHECK_NAME[s.deterministicFormula ?? ''];
    assert.ok(checkName, `scenario formula "${s.deterministicFormula}" has no engine check`);
    const report = F.autoRunChecks(s.question, `The answer is ${declared}.`);
    const check = report.checksPerformed.find((c) => c.formulaName === checkName);
    assert.ok(check, `no deterministic check ran for "${s.deterministicFormula}" (status: ${report.status})`);
    assert.ok(
      Math.abs(Number(check.expectedValue) - declared) <= 0.01,
      `declared ${declared} but the engine computes ${check.expectedValue}`
    );
    assert.equal(check.passed, true);
  });
}

test('sample answers: correct ones pass, the off-by-10x EMI hallucination fails', () => {
  const byId = new Map(BENCHMARK_SCENARIOS.map((s) => [s.id, s]));
  const status = (id: string) => {
    const s = byId.get(id);
    assert.ok(s, `missing scenario ${id}`);
    return F.autoRunChecks(s.question, s.sampleAnswer).status;
  };
  assert.equal(status('scen-001'), 'passed');
  assert.equal(status('scen-002'), 'passed');
  assert.equal(status('scen-003'), 'failed');
  assert.equal(status('scen-007'), 'passed');
});

test('emergency fund check flags a wrong month count and skips zero expenses', () => {
  const q = 'My essential monthly expenses are ₹50,000 and I have ₹2,40,000 in savings. How many months of emergency fund coverage is that?';
  assert.equal(F.autoRunChecks(q, 'That covers 4.8 months.').status, 'passed');
  assert.equal(F.autoRunChecks(q, 'That covers 6 months.').status, 'failed');

  const zero = F.autoRunChecks('My monthly expenses are $0 and I have $5,000 in savings. Is my emergency fund enough?', '');
  assert.equal(zero.status, 'skipped');
  assert.ok(zero.notes.some((n) => n.startsWith('Emergency fund check skipped')));
});
