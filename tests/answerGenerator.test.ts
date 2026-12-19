import assert from 'node:assert/strict';
import test from 'node:test';
import { AnswerGenerator } from '../server/answerGenerator';

const originalKey = process.env.GROQ_API_KEY;
const originalModel = process.env.GROQ_TUTOR_MODEL;
const originalFetch = globalThis.fetch;

const input = {
  question: 'What is an emergency fund?',
  country: 'IN',
  currency: 'INR',
  topic: 'budgeting',
  difficulty: 'beginner',
  riskLevel: 'low',
} as const;

function mockGroq(content: string) {
  const requests: any[] = [];
  globalThis.fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
  };
  return requests;
}

test.beforeEach(() => {
  process.env.GROQ_API_KEY = 'unit-test-secret-value';
  delete process.env.GROQ_TUTOR_MODEL;
});

test.afterEach(() => {
  if (originalKey === undefined) delete process.env.GROQ_API_KEY;
  else process.env.GROQ_API_KEY = originalKey;
  if (originalModel === undefined) delete process.env.GROQ_TUTOR_MODEL;
  else process.env.GROQ_TUTOR_MODEL = originalModel;
  globalThis.fetch = originalFetch;
});

test('a well-formed model reply is passed through with provider and model', async () => {
  process.env.GROQ_TUTOR_MODEL = 'test-tutor-model';
  const reply = {
    summary: 'An emergency fund covers essential expenses.',
    calculationOrReasoning: '6 months x INR 40,000 = INR 2,40,000',
    assumptions: ['Expenses stay flat'],
    risks: ['Inflation'],
    missingInformation: ['Number of dependants'],
    limitations: 'Illustration only.',
    finalEducationalConclusion: 'Keep it liquid.',
  };
  const requests = mockGroq(JSON.stringify(reply));

  const answer = await AnswerGenerator.generateEducationalAnswer(input);

  assert.deepEqual({ ...answer, provider: undefined, model: undefined }, { ...reply, provider: undefined, model: undefined });
  assert.equal(answer.provider, 'Groq');
  assert.equal(answer.model, 'test-tutor-model');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].model, 'test-tutor-model');
  assert.equal(requests[0].response_format.json_schema.name, 'artha_bench_educational_test_answer');
});

test('the prompt carries the question and only includes user context when given', async () => {
  const requests = mockGroq('{}');
  await AnswerGenerator.generateEducationalAnswer(input);
  await AnswerGenerator.generateEducationalAnswer({ ...input, userContext: 'Salaried, age 30' });

  const without = requests[0].messages[1].content as string;
  const withContext = requests[1].messages[1].content as string;
  assert.match(without, /What is an emergency fund\?/);
  assert.doesNotMatch(without, /User Context/);
  assert.match(withContext, /User Context: Salaried, age 30/);
});

test('missing or wrongly typed fields fall back to safe defaults', async () => {
  mockGroq(JSON.stringify({ summary: 'Only a summary', assumptions: 'not an array', risks: null }));

  const answer = await AnswerGenerator.generateEducationalAnswer(input);

  assert.equal(answer.summary, 'Only a summary');
  assert.deepEqual(answer.assumptions, ['Standard market rates']);
  assert.deepEqual(answer.risks, ['Market fluctuations']);
  assert.deepEqual(answer.missingInformation, ['Personal tax status']);
  assert.ok(answer.limitations.length > 0);
  assert.ok(answer.finalEducationalConclusion.length > 0);
});

test('a reply that is not JSON becomes the summary', async () => {
  mockGroq('Here is a plain-text answer.');
  const answer = await AnswerGenerator.generateEducationalAnswer(input);
  assert.equal(answer.summary, 'Here is a plain-text answer.');
  assert.ok(answer.assumptions.length > 0);
});

for (const [label, content] of [['null', 'null'], ['a number', '42'], ['a string', '"text"'], ['an array', '[1, 2]']] as const) {
  test(`valid JSON that is ${label} instead of an object does not crash`, async () => {
    mockGroq(content);
    const answer = await AnswerGenerator.generateEducationalAnswer(input);
    assert.equal(answer.provider, 'Groq');
    assert.ok(answer.summary.length > 0);
    assert.ok(Array.isArray(answer.assumptions));
  });
}
