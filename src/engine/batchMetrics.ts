/**
 * Aggregate metrics for a batch benchmark run.
 *
 * Everything here is computed from observed per-item results. Nothing is
 * hard-coded. Metrics that need ground truth the benchmark does not have
 * return `null` instead of a made-up number.
 */

/** One forecast/outcome pair: predicted probability of being correct vs. what happened. */
export interface CalibrationSample {
  /** Predicted probability that the answer is numerically correct, in [0, 1]. */
  predicted: number;
  /** Whether the deterministic engine confirmed the answer. */
  correct: boolean;
}

export interface BatchItemResult {
  status: 'pending' | 'running' | 'completed' | 'failed';
  score?: number;
  /** Predicted probability of numerical correctness in [0, 1], when available. */
  predictedCorrect?: number;
  /** Deterministic verdict, only when the engine could check the answer. */
  deterministicPassed?: boolean;
}

export interface ComputedBatchMetrics {
  /** Mean overall reliability score (0-100) over completed items, 0 when none completed. */
  averageScore: number;
  /** Items that had both a prediction and a deterministic verdict. */
  calibrationSamples: number;
  /** Expected Calibration Error, or null when there are no calibration samples. */
  ece: number | null;
  /** Brier score, or null when there are no calibration samples. */
  brierScore: number | null;
  /** Share of deterministically checkable items that passed, or null when none were checkable. */
  deterministicPassRate: number | null;
}

const round = (value: number, digits = 4): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Mean squared difference between forecast and 0/1 outcome. Lower is better. */
export function brierScore(samples: CalibrationSample[]): number | null {
  if (samples.length === 0) return null;
  const total = samples.reduce((sum, s) => {
    const p = clamp01(s.predicted);
    const o = s.correct ? 1 : 0;
    return sum + (p - o) ** 2;
  }, 0);
  return round(total / samples.length);
}

/**
 * Expected Calibration Error with equal-width bins on [0, 1].
 * ECE = sum over bins of (n_bin / N) * |mean_confidence - accuracy|.
 * A forecast of exactly 1 falls in the last bin.
 */
export function expectedCalibrationError(samples: CalibrationSample[], bins = 10): number | null {
  if (samples.length === 0) return null;
  if (!Number.isInteger(bins) || bins < 1) throw new RangeError('bins must be a positive integer');

  const sumConfidence = new Array<number>(bins).fill(0);
  const sumCorrect = new Array<number>(bins).fill(0);
  const count = new Array<number>(bins).fill(0);

  for (const s of samples) {
    const p = clamp01(s.predicted);
    const index = Math.min(bins - 1, Math.floor(p * bins));
    sumConfidence[index] += p;
    sumCorrect[index] += s.correct ? 1 : 0;
    count[index] += 1;
  }

  let ece = 0;
  for (let i = 0; i < bins; i++) {
    if (count[i] === 0) continue;
    const meanConfidence = sumConfidence[i] / count[i];
    const accuracy = sumCorrect[i] / count[i];
    ece += (count[i] / samples.length) * Math.abs(meanConfidence - accuracy);
  }
  return round(ece);
}

export function computeBatchMetrics(items: BatchItemResult[]): ComputedBatchMetrics {
  const completed = items.filter((i) => i.status === 'completed' && typeof i.score === 'number');
  const averageScore =
    completed.length > 0
      ? Math.round(completed.reduce((sum, i) => sum + (i.score as number), 0) / completed.length)
      : 0;

  const checkable = items.filter(
    (i) => i.status === 'completed' && typeof i.deterministicPassed === 'boolean'
  );
  const samples: CalibrationSample[] = checkable
    .filter((i) => typeof i.predictedCorrect === 'number')
    .map((i) => ({ predicted: i.predictedCorrect as number, correct: i.deterministicPassed as boolean }));

  return {
    averageScore,
    calibrationSamples: samples.length,
    ece: expectedCalibrationError(samples),
    brierScore: brierScore(samples),
    deterministicPassRate:
      checkable.length > 0
        ? round(checkable.filter((i) => i.deterministicPassed).length / checkable.length)
        : null,
  };
}
