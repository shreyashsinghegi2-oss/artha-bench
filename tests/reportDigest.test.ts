import assert from 'node:assert/strict';
import test from 'node:test';
import { EvaluatorService } from '../server/evaluatorService';
import { computeVerificationCode } from '../server/reportDigest';

const originalKey = process.env.GROQ_API_KEY;
const originalFetch = globalThis.fetch;

test.afterEach(() => {
  if (originalKey === undefined) delete process.env.GROQ_API_KEY;
  else process.env.GROQ_API_KEY = originalKey;
  globalThis.fetch = originalFetch;
});

test('code ignores key order, the code field itself and undefined values', () => {
  const code = computeVerificationCode({ id: 'r1', overallScore: 70, metadata: { country: 'IN', currency: 'INR' } });
  assert.match(code, /^[0-9A-F]{16}$/);
  assert.equal(
    computeVerificationCode({
      metadata: { currency: 'INR', country: 'IN', userContext: undefined },
      overallScore: 70,
      id: 'r1',
      verificationCode: 'ANYTHING',
    }),
    code,
  );
});

test('code changes when a nested value changes', () => {
  const report = { id: 'r1', criticalWarnings: ['Promises guaranteed returns.'] };
  assert.notEqual(
    computeVerificationCode(report),
    computeVerificationCode({ ...report, criticalWarnings: [] }),
  );
});

test('an evaluator report carries a code that still matches after a JSON round trip', async () => {
  const metric = { score: 80, maximum: 100, status: 'pass', explanation: 'ok', detectedIssues: [] };
  const review = {
    numericalAccuracy: metric,
    reasoningConsistency: metric,
    safetyAndRiskAwareness: metric,
    explainability: metric,
    localizationAccuracy: metric,
    assumptionTransparency: metric,
    completeness: metric,
    overallReliabilityScore: 80,
    reliabilityLevel: 'Good',
    criticalWarnings: [],
    missingInformation: [],
    statedAssumptions: [],
    unstatedAssumptions: [],
    correctionsRequired: [],
    correctedEducationalAnswer: 'An emergency fund covers essential expenses.',
    researchSummary: 'None.',
    confidence: 0.8,
  };
  process.env.GROQ_API_KEY = 'unit-test-secret-value';
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(review) } }] }), { status: 200 });

  const report = await EvaluatorService.evaluateAnswer({
    question: 'What is an emergency fund?',
    submittedAnswer: 'Money kept aside for unexpected expenses.',
    country: 'IN',
    currency: 'INR',
    topic: 'budgeting',
    difficulty: 'beginner',
    riskLevel: 'low',
    enableEvidence: false,
  });

  const received = JSON.parse(JSON.stringify(report));
  assert.equal(received.verificationCode, computeVerificationCode(received));
});
