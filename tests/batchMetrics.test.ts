import test from 'node:test';
import assert from 'node:assert/strict';
import {
  brierScore,
  computeBatchMetrics,
  expectedCalibrationError,
  type BatchItemResult,
} from '../src/engine/batchMetrics';

test('brier score is 0 for perfect forecasts and 1 for perfectly wrong ones', () => {
  assert.equal(brierScore([{ predicted: 1, correct: true }, { predicted: 0, correct: false }]), 0);
  assert.equal(brierScore([{ predicted: 0, correct: true }, { predicted: 1, correct: false }]), 1);
});

test('brier score of a constant 0.5 forecast is 0.25', () => {
  const samples = [true, false, true, false].map((correct) => ({ predicted: 0.5, correct }));
  assert.equal(brierScore(samples), 0.25);
});

test('ece is 0 when confidence matches accuracy inside a bin', () => {
  // Four forecasts of 0.75, three of them correct: confidence 0.75 equals accuracy 0.75.
  const samples = [true, true, true, false].map((correct) => ({ predicted: 0.75, correct }));
  assert.equal(expectedCalibrationError(samples), 0);
});

test('ece measures overconfidence: always 0.9 but only half correct gives 0.4', () => {
  const samples = [true, false].map((correct) => ({ predicted: 0.9, correct }));
  assert.equal(expectedCalibrationError(samples), 0.4);
});

test('ece weights bins by sample count', () => {
  const samples = [
    { predicted: 0.95, correct: true }, // bin 9 gap 0.05, weight 1/4
    { predicted: 0.15, correct: false }, // bin 1 gap 0.15, weight 3/4
    { predicted: 0.15, correct: false },
    { predicted: 0.15, correct: false },
  ];
  assert.equal(expectedCalibrationError(samples), 0.125);
});

test('a forecast of exactly 1 lands in the last bin and out-of-range values are clamped', () => {
  assert.equal(expectedCalibrationError([{ predicted: 1, correct: true }]), 0);
  assert.equal(expectedCalibrationError([{ predicted: 7, correct: true }]), 0);
  assert.equal(brierScore([{ predicted: -3, correct: false }]), 0);
});

test('metrics return null, not invented numbers, when there are no samples', () => {
  assert.equal(brierScore([]), null);
  assert.equal(expectedCalibrationError([]), null);
});

test('ece rejects a non-positive bin count', () => {
  assert.throws(() => expectedCalibrationError([{ predicted: 0.5, correct: true }], 0), RangeError);
});

test('computeBatchMetrics aggregates only completed, checkable items', () => {
  const items: BatchItemResult[] = [
    { status: 'completed', score: 90, predictedCorrect: 0.9, deterministicPassed: true },
    { status: 'completed', score: 50, predictedCorrect: 0.5, deterministicPassed: false },
    { status: 'completed', score: 70 }, // no deterministic verdict
    { status: 'failed' },
    { status: 'pending' },
  ];
  const m = computeBatchMetrics(items);
  assert.equal(m.averageScore, 70);
  assert.equal(m.calibrationSamples, 2);
  assert.equal(m.deterministicPassRate, 0.5);
  assert.equal(m.brierScore, 0.13); // (0.01 + 0.25) / 2
  assert.equal(m.ece, 0.3); // bin 9: |0.9-1|=0.1, bin 5: |0.5-0| =0.5, each weight 1/2
});

test('computeBatchMetrics on an empty or fully failed batch', () => {
  for (const items of [[], [{ status: 'failed' as const }]]) {
    const m = computeBatchMetrics(items);
    assert.deepEqual(m, {
      averageScore: 0,
      calibrationSamples: 0,
      ece: null,
      brierScore: null,
      deterministicPassRate: null,
    });
  }
});
