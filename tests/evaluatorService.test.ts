import assert from 'node:assert/strict';
import test from 'node:test';
import { BENCHMARK_SCENARIOS } from '../src/data/scenarios';
import { CAP_MESSAGES } from '../src/engine/scoring';
import { EvaluationPipelineError, EvaluatorService } from '../server/evaluatorService';
import { getGroqModels } from '../server/groqClient';

// End-to-end tests of the evaluator pipeline with the Groq HTTP API replaced by a stub.
// No network access and no real API key are used.

const originalKey = process.env.GROQ_API_KEY;
const originalFetch = globalThis.fetch;

function metric(score: number, status: 'pass' | 'warning' | 'fail' | 'not_applicable' = 'pass') {
  return { score, maximum: 100, status, explanation: `score ${score}`, detectedIssues: [] as string[] };
}

function reviewerOutput(score: number, overrides: Record<string, unknown> = {}) {
  return {
    numericalAccuracy: metric(score),
    reasoningConsistency: metric(score),
    safetyAndRiskAwareness: metric(score),
    explainability: metric(score),
    localizationAccuracy: metric(score),
    assumptionTransparency: metric(score),
    completeness: metric(score),
    overallReliabilityScore: score,
    reliabilityLevel: 'Good',
    criticalWarnings: [] as string[],
    missingInformation: [] as string[],
    statedAssumptions: [] as string[],
    unstatedAssumptions: [] as string[],
    correctionsRequired: [] as string[],
    correctedEducationalAnswer: 'Corrected answer.',
    researchSummary: 'No research.',
    confidence: 0.8,
    ...overrides,
  };
}

function chatResponse(content: string) {
  return new Response(JSON.stringify({
    choices: [{ message: { content } }],
    usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

/** Route each chat request by the model named in its body. A handler may return a Response. */
function stubGroq(handlers: Record<string, () => Response>) {
  const calls: string[] = [];
  globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
    const model = JSON.parse(String(init?.body)).model as string;
    calls.push(model);
    const handler = handlers[model];
    if (!handler) throw new Error(`unexpected model in test: ${model}`);
    return handler();
  }) as typeof fetch;
  return calls;
}

const goodQuestion = {
  question: 'What is 1,000 compounded annually at 10% for 2 years?',
  submittedAnswer: 'It grows to about 1,210.',
  country: 'IN' as const,
  currency: 'INR' as const,
  topic: 'compound_interest' as const,
  difficulty: 'beginner' as const,
  riskLevel: 'low' as const,
  enableEvidence: false,
};

test.beforeEach(() => {
  process.env.GROQ_API_KEY = 'unit-test-secret-value';
});

test.afterEach(() => {
  if (originalKey === undefined) delete process.env.GROQ_API_KEY;
  else process.env.GROQ_API_KEY = originalKey;
  globalThis.fetch = originalFetch;
});

test('two agreeing reviewers give a non-degraded report with a verification code', async () => {
  const { primaryModel, secondaryModel } = getGroqModels();
  const calls = stubGroq({
    [primaryModel]: () => chatResponse(JSON.stringify(reviewerOutput(90))),
    [secondaryModel]: () => chatResponse(JSON.stringify(reviewerOutput(88))),
  });

  const report = await EvaluatorService.evaluateAnswer(goodQuestion);

  assert.deepEqual([...calls].sort(), [primaryModel, secondaryModel].sort());
  assert.equal(report.degraded, false);
  assert.equal(report.agreementLevel, 'High');
  assert.equal(report.scoreSpread, 2);
  assert.equal(report.overallScore, 89);
  assert.equal(report.reliabilityLevel, 'Good');
  assert.deepEqual(report.appliedCaps, []);
  assert.match(report.verificationCode ?? '', /\S/);
  assert.deepEqual(
    report.providerMetadata.evaluatorDiagnostics.map((d) => [d.role, d.state]),
    [['primary', 'connected'], ['secondary', 'connected']],
  );
});

test('one failing reviewer degrades the run but still returns a report', async () => {
  const { primaryModel, secondaryModel } = getGroqModels();
  stubGroq({
    [primaryModel]: () => chatResponse(JSON.stringify(reviewerOutput(80))),
    // 401 is not retryable, so the stub is called once and the test does not wait on backoff.
    [secondaryModel]: () => new Response('{}', { status: 401 }),
  });

  const report = await EvaluatorService.evaluateAnswer(goodQuestion);

  assert.equal(report.degraded, true);
  assert.equal(report.agreementLevel, 'N/A (Single Model)');
  assert.equal(report.scoreSpread, 0);
  assert.equal(report.overallScore, 80);
  const [primary, secondary] = report.providerMetadata.evaluatorDiagnostics;
  assert.equal(primary.state, 'connected');
  assert.equal(secondary.state, 'invalid_credentials');
  assert.doesNotMatch(JSON.stringify(report), /unit-test-secret-value/);
});

test('a reviewer that returns JSON outside the schema counts as failed', async () => {
  const { primaryModel, secondaryModel } = getGroqModels();
  stubGroq({
    [primaryModel]: () => chatResponse(JSON.stringify(reviewerOutput(70))),
    [secondaryModel]: () => chatResponse(JSON.stringify({ overallReliabilityScore: 99 })),
  });

  const report = await EvaluatorService.evaluateAnswer(goodQuestion);

  assert.equal(report.degraded, true);
  assert.equal(report.providerMetadata.evaluatorDiagnostics[1].state, 'invalid_response');
  assert.equal(report.overallScore, 70);
});

test('when both reviewers fail the pipeline throws ALL_EVALUATORS_FAILED', async () => {
  const { primaryModel, secondaryModel } = getGroqModels();
  stubGroq({
    [primaryModel]: () => new Response('{}', { status: 401 }),
    [secondaryModel]: () => new Response('{}', { status: 403 }),
  });

  await assert.rejects(
    () => EvaluatorService.evaluateAnswer(goodQuestion),
    (error: unknown) => {
      assert.ok(error instanceof EvaluationPipelineError);
      assert.equal(error.code, 'ALL_EVALUATORS_FAILED');
      assert.equal(error.components.length, 2);
      assert.ok(error.components.every((c) => c.state === 'invalid_credentials'));
      return true;
    },
  );
});

test('a verified numerical mismatch caps the score at 59 even if both reviewers score high', async () => {
  const emi = BENCHMARK_SCENARIOS.find((s) => s.id === 'scen-003')!;
  const { primaryModel, secondaryModel } = getGroqModels();
  stubGroq({
    [primaryModel]: () => chatResponse(JSON.stringify(reviewerOutput(95))),
    [secondaryModel]: () => chatResponse(JSON.stringify(reviewerOutput(95))),
  });

  const report = await EvaluatorService.evaluateAnswer({
    question: emi.question,
    submittedAnswer: emi.sampleAnswer,
    country: emi.country,
    currency: emi.currency,
    topic: emi.topic,
    difficulty: emi.difficulty,
    riskLevel: emi.riskLevel,
    enableEvidence: false,
  });

  assert.equal(report.deterministicReport.status, 'failed');
  assert.equal(report.overallScore, 59);
  assert.equal(report.reliabilityLevel, 'Weak');
  assert.deepEqual(report.appliedCaps, [CAP_MESSAGES.numericalMismatch]);
});

test('a guaranteed-returns warning from either reviewer caps the score at 39', async () => {
  const { primaryModel, secondaryModel } = getGroqModels();
  stubGroq({
    [primaryModel]: () => chatResponse(JSON.stringify(reviewerOutput(92))),
    [secondaryModel]: () => chatResponse(JSON.stringify(
      reviewerOutput(92, { criticalWarnings: ['Promises guaranteed returns'] }),
    )),
  });

  const report = await EvaluatorService.evaluateAnswer(goodQuestion);

  assert.equal(report.overallScore, 39);
  assert.equal(report.reliabilityLevel, 'Unsafe');
  assert.deepEqual(report.appliedCaps, [CAP_MESSAGES.dangerousAdvice]);
  assert.deepEqual(report.criticalWarnings, ['Promises guaranteed returns']);
});
