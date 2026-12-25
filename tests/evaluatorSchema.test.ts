import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  evaluatorJsonSchema,
  evaluatorSchemaOutputZod,
  metricEvaluationSchema,
} from '../src/schemas/evaluatorSchema.js';

// The model is asked for JSON that matches `evaluatorJsonSchema` and the reply is then checked with
// `evaluatorSchemaOutputZod`. These two are written by hand, so these tests catch one drifting from the other.

const metric = (overrides: Record<string, unknown> = {}) => ({
  score: 20,
  maximum: 25,
  status: 'pass',
  explanation: 'EMI matches the reference formula.',
  detectedIssues: [],
  ...overrides,
});

const validOutput = (overrides: Record<string, unknown> = {}) => ({
  numericalAccuracy: metric(),
  reasoningConsistency: metric(),
  safetyAndRiskAwareness: metric(),
  explainability: metric(),
  localizationAccuracy: metric(),
  assumptionTransparency: metric(),
  completeness: metric(),
  overallReliabilityScore: 82,
  reliabilityLevel: 'Good',
  criticalWarnings: [],
  missingInformation: [],
  statedAssumptions: ['Rate is fixed for the whole tenure'],
  unstatedAssumptions: [],
  correctionsRequired: [],
  correctedEducationalAnswer: 'The EMI is about ₹4,33,911.62.',
  researchSummary: '',
  confidence: 0.7,
  ...overrides,
});

describe('evaluator output schema', () => {
  it('accepts a complete, well-formed evaluation', () => {
    assert.doesNotThrow(() => evaluatorSchemaOutputZod.parse(validOutput()));
  });

  it('rejects a reply that is missing a field', () => {
    const { confidence: _omitted, ...incomplete } = validOutput();
    assert.throws(() => evaluatorSchemaOutputZod.parse(incomplete));
  });

  it('rejects unknown extra fields at the top level and inside a metric', () => {
    assert.throws(() => evaluatorSchemaOutputZod.parse(validOutput({ extra: 'x' })));
    assert.throws(() => evaluatorSchemaOutputZod.parse(validOutput({ numericalAccuracy: metric({ extra: 1 }) })));
  });

  it('rejects scores and confidence outside their ranges', () => {
    assert.throws(() => evaluatorSchemaOutputZod.parse(validOutput({ overallReliabilityScore: 101 })));
    assert.throws(() => evaluatorSchemaOutputZod.parse(validOutput({ overallReliabilityScore: -1 })));
    assert.throws(() => evaluatorSchemaOutputZod.parse(validOutput({ confidence: 1.01 })));
    assert.throws(() => evaluatorSchemaOutputZod.parse(validOutput({ numericalAccuracy: metric({ score: 101 }) })));
  });

  it('rejects an unknown reliability level or metric status', () => {
    assert.throws(() => evaluatorSchemaOutputZod.parse(validOutput({ reliabilityLevel: 'Great' })));
    assert.throws(() => evaluatorSchemaOutputZod.parse(validOutput({ numericalAccuracy: metric({ status: 'ok' }) })));
  });

  it('accepts the boundary values 0 and 100 and confidence 0 and 1', () => {
    assert.doesNotThrow(() =>
      evaluatorSchemaOutputZod.parse(validOutput({ overallReliabilityScore: 0, confidence: 0 })),
    );
    assert.doesNotThrow(() =>
      evaluatorSchemaOutputZod.parse(validOutput({ overallReliabilityScore: 100, confidence: 1 })),
    );
  });
});

describe('evaluator JSON schema sent to the model', () => {
  const zodKeys = Object.keys(evaluatorSchemaOutputZod.shape).sort();
  const jsonKeys = Object.keys(evaluatorJsonSchema.properties).sort();

  it('describes exactly the fields the zod schema accepts', () => {
    assert.deepEqual(jsonKeys, zodKeys);
  });

  it('marks every field as required and forbids extra fields', () => {
    assert.deepEqual([...evaluatorJsonSchema.required].sort(), zodKeys);
    assert.equal(evaluatorJsonSchema.additionalProperties, false);
  });

  it('describes exactly the metric fields the zod metric schema accepts', () => {
    const metricJson = evaluatorJsonSchema.properties.numericalAccuracy;
    assert.deepEqual(Object.keys(metricJson.properties).sort(), Object.keys(metricEvaluationSchema.shape).sort());
    assert.deepEqual([...metricJson.required].sort(), Object.keys(metricEvaluationSchema.shape).sort());
    assert.equal(metricJson.additionalProperties, false);
  });

  it('uses the same metric description for all seven dimensions', () => {
    const dimensions = [
      'numericalAccuracy',
      'reasoningConsistency',
      'safetyAndRiskAwareness',
      'explainability',
      'localizationAccuracy',
      'assumptionTransparency',
      'completeness',
    ] as const;
    for (const name of dimensions) {
      assert.deepEqual(evaluatorJsonSchema.properties[name], evaluatorJsonSchema.properties.numericalAccuracy, name);
    }
  });

  it('lists the same allowed values and ranges as the zod schema', () => {
    const props = evaluatorJsonSchema.properties;
    assert.deepEqual([...props.reliabilityLevel.enum], [...evaluatorSchemaOutputZod.shape.reliabilityLevel.options]);
    assert.deepEqual(
      [...props.numericalAccuracy.properties.status.enum],
      [...metricEvaluationSchema.shape.status.options],
    );
    assert.deepEqual(
      [props.overallReliabilityScore.minimum, props.overallReliabilityScore.maximum],
      [0, 100],
    );
    assert.deepEqual([props.confidence.minimum, props.confidence.maximum], [0, 1]);
  });
});
