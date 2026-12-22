import assert from 'node:assert/strict';
import test from 'node:test';
import { FinanceMathEngine as F } from '../src/engine/financeMath';

// Reference values were computed independently (Python floats) from the textbook formulas,
// so these tests check the engine against the maths and not against itself.
const close = (actual: number, expected: number, tol = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tol, `expected ${expected}, got ${actual}`);

test('simple interest returns interest and total amount', () => {
  assert.deepEqual(F.calculateSimpleInterest(10000, 0.05, 3), { interest: 1500, totalAmount: 11500 });
});

test('compound future value and present value are inverses', () => {
  const fv = F.calculateCompoundFV(100000, 0.08, 1, 5);
  close(fv, 146932.80768, 1e-4);
  close(F.calculatePresentValue(fv, 0.08, 1, 5), 100000, 1e-6);
});

test('CAGR matches the closed form and rejects non-positive inputs', () => {
  close(F.calculateCAGR(100000, 200000, 5), 0.1486983549970351, 1e-9);
  assert.throws(() => F.calculateCAGR(0, 100, 5));
  assert.throws(() => F.calculateCAGR(100, -1, 5));
  assert.throws(() => F.calculateCAGR(100, 200, 0));
});

test('effective annual rate and real return', () => {
  close(F.calculateEAR(0.12, 12), 0.12682503013196977, 1e-9);
  close(F.calculateRealReturn(0.10, 0.06), 0.037735849056603765, 1e-9);
  close(F.calculateInflationAdjustedCost(50000, 0.06, 10), 89542.38482714273, 1e-4);
});

test('loan EMI and remaining balance for a 50 lakh, 9%, 20 year loan', () => {
  close(F.calculateLoanEMI(5000000, 0.09, 240), 44986.29779250852, 1e-4);
  close(F.calculateRemainingLoanBalance(5000000, 0.09, 240, 60), 4435352.450232448, 1e-2);
  // After all payments the balance is zero (clamped, never negative).
  close(F.calculateRemainingLoanBalance(5000000, 0.09, 240, 240), 0, 1e-2);
});

test('zero-rate loan and annuity fall back to straight-line arithmetic', () => {
  assert.equal(F.calculateLoanEMI(120000, 0, 12), 10000);
  assert.equal(F.calculateRemainingLoanBalance(120000, 0, 12, 3), 90000);
  assert.equal(F.calculateAnnuityFV(1000, 0, 12), 12000);
});

test('annuity future value, ordinary and due', () => {
  close(F.calculateAnnuityFV(1000, 0.01, 12), 12682.503013196976, 1e-6);
  close(F.calculateAnnuityFV(1000, 0.01, 12, true), 12809.328043328946, 1e-6);
});

test('personal-finance ratios', () => {
  assert.equal(F.calculateDTI(15000, 60000), 25);
  assert.equal(F.calculateSavingsRate(20000, 100000), 20);
  assert.equal(F.calculateEmergencyFundCoverage(300000, 50000), 6);
  assert.equal(F.calculateDebtToEquity(50, 100), 0.5);
  assert.throws(() => F.calculateDTI(1, 0));
  assert.throws(() => F.calculateSavingsRate(1, -5));
  assert.throws(() => F.calculateEmergencyFundCoverage(1, 0));
  assert.throws(() => F.calculateDebtToEquity(1, 0));
});

test('WACC, portfolio return, variance and Sharpe ratio', () => {
  close(F.calculateWACC(600, 400, 0.12, 0.08, 0.30), 0.0944, 1e-12);
  assert.throws(() => F.calculateWACC(0, 0, 0.1, 0.1, 0.3));
  close(F.calculatePortfolioExpectedReturn([0.6, 0.4], [0.10, 0.05]), 0.08, 1e-12);
  assert.throws(() => F.calculatePortfolioExpectedReturn([0.5, 0.4], [0.1, 0.05]), /sum to 1/);
  assert.throws(() => F.calculatePortfolioExpectedReturn([1], [0.1, 0.05]), /equal lengths/);
  close(F.calculatePortfolioVariance2Asset(0.6, 0.4, 0.04, 0.09, 0.01), 0.0336, 1e-12);
  close(F.calculateSharpeRatio(0.12, 0.04, 0.15), 0.5333333333333333, 1e-12);
  assert.throws(() => F.calculateSharpeRatio(0.1, 0.04, 0));
});

test('break-even units and budget allocation validate their inputs', () => {
  assert.equal(F.calculateBreakEvenUnits(50000, 150, 100), 1000);
  assert.throws(() => F.calculateBreakEvenUnits(1000, 100, 100));
  assert.deepEqual(F.calculateBudgetAllocation(100000, [50, 30, 20]), [50000, 30000, 20000]);
  assert.throws(() => F.calculateBudgetAllocation(100000, [50, 30, 30]), /total 100/);
});

test('numeric extraction handles currency symbols, thousands separators and percentages', () => {
  const values = F.extractNumericalCandidates('Pay $12,345.67 now, a 8.25% rate and 5 years.').map((c) => c.value);
  assert.deepEqual(values, [12345.67, 8.25, 5]);
  assert.deepEqual(F.extractNumericalCandidates('no digits here'), []);
});

test('numeric extraction keeps plain digit runs and Indian lakh/crore grouping whole', () => {
  const values = (t: string) => F.extractNumericalCandidates(t).map((c) => c.value);
  assert.deepEqual(values('The EMI is 433911.62 and FV is $14693.28.'), [433911.62, 14693.28]);
  assert.deepEqual(values('Save 500000 this year.'), [500000]);
  assert.deepEqual(values('₹2,40,000 now, ₹1,00,000 later and ₹50,00,00,000 in total.'), [240000, 100000, 500000000]);
  assert.deepEqual(values('$1,234,567.89'), [1234567.89]);
});

test('verifyMatch passes a correct value written without thousands separators', () => {
  const r = F.verifyMatch(14693.280768, 'The balance is $14693.28.', { formulaName: 'FV', absoluteTolerance: 1 });
  assert.equal(r.passed, true);
  assert.equal(r.extractedValue, 14693.28);
});

test('verifyMatch passes within tolerance and fails outside it', () => {
  const clean = F.verifyMatch(146932.81, 'It grows to 146,932.81.', { formulaName: 'FV', absoluteTolerance: 0.01 });
  assert.equal(clean.passed, true);

  const bad = F.verifyMatch(146932.81, 'It grows to 150,000.', { formulaName: 'FV', absoluteTolerance: 1, relativeTolerance: 0.001 });
  assert.equal(bad.passed, false);
  assert.ok((bad.relativeError ?? 0) > 0.02);

  const none = F.verifyMatch(10, 'no numbers', { formulaName: 'X' });
  assert.equal(none.passed, false);
  assert.equal(none.extractedValue, 'None detected');
});

test('verifyMatch accepts a percentage written as 14.87 for an expected 0.1487', () => {
  const r = F.verifyMatch(0.1487, 'The CAGR is 14.87%.', { formulaName: 'CAGR', isPercentage: true, absoluteTolerance: 0.001, relativeTolerance: 0.005 });
  assert.equal(r.passed, true);
});

test('autoRunChecks flags a wrong EMI and passes a correct one', () => {
  const q = 'What is the EMI on a loan of 5,000,000 at 9% for 20 years?';
  assert.equal(F.autoRunChecks(q, 'The EMI is about 44,986 per month.').status, 'passed');
  assert.equal(F.autoRunChecks(q, 'The EMI is about 30,000 per month.').status, 'failed');
});

test('autoRunChecks reads the EMI term in months even when the question also says "year"', () => {
  const q = 'A home loan of 500000 at 9% for 36 months, repaid over a 3 year plan. What is the EMI?';
  assert.equal(F.autoRunChecks(q, 'The EMI is about 15,900 per month.').status, 'passed');
  assert.equal(F.autoRunChecks(q, 'The EMI is about 3,905 per month.').status, 'failed');
});

test('autoRunChecks treats "yrs" as years, not months, for the EMI term', () => {
  const q = 'What is the EMI on a loan of 5,000,000 at 9% for 20 yrs?';
  assert.equal(F.autoRunChecks(q, 'The EMI is about 44,986 per month.').status, 'passed');
});

test('autoRunChecks skips questions with no recognised formula', () => {
  const report = F.autoRunChecks('Is gold a good hedge?', 'Maybe.');
  assert.equal(report.status, 'skipped');
  assert.equal(report.checksPerformed.length, 0);
});

test('numeric extraction scales lakh, crore and k shorthand to the full figure', () => {
  const values = (t: string) => F.extractNumericalCandidates(t).map((c) => c.value);
  assert.deepEqual(values('₹4.34 lakh, 1.5 Cr, ₹43.4k, 5L and $2 million.'), [434000, 15000000, 43400, 500000, 2000000]);
  // Words that only start like a unit are left alone.
  assert.deepEqual(values('Drive 5 km, then wait 3 months at 8% in a 401(k).'), [5, 3, 8, 401]);
});

test('autoRunChecks reads lakh and k amounts in the question and the answer', () => {
  const status = (q: string, a: string) => F.autoRunChecks(q, a).status;

  const emi = 'What is the EMI on a home loan of ₹50 lakh at 8.5% for 20 years?';
  assert.equal(status(emi, 'The EMI is ₹43,391 per month.'), 'passed');
  assert.equal(status(emi, 'The EMI is about ₹43.4k per month.'), 'passed');
  assert.equal(status(emi, 'The EMI is ₹4.34 lakh per month.'), 'failed');

  const fv = 'What is the future value of an amount of ₹1 lakh at 8% compound interest for 5 years?';
  assert.equal(status(fv, 'You get ₹1,46,933.'), 'passed');
  assert.equal(status(fv, 'You get ₹1.47 lakh.'), 'passed');

  const budget = 'I earn ₹1.5 lakh per month. Split it with 50/30/20.';
  assert.equal(status(budget, 'Needs ₹75,000, wants ₹45k, savings ₹30k.'), 'passed');
  assert.equal(status(budget, 'Needs ₹75, wants ₹45, savings ₹30.'), 'failed');

  const fund = 'My expenses are ₹50k a month and I have ₹3 lakh in savings. How big is my emergency fund?';
  assert.equal(status(fund, 'It covers 6 months.'), 'passed');
  assert.equal(status(fund, 'It covers 9 months.'), 'failed');
});

test('autoRunChecks does not read "rate of 8.5%" as the loan amount', () => {
  const q = 'Find the EMI at an interest rate of 8.5% on a loan of ₹50,00,000 for 20 years';
  assert.equal(F.autoRunChecks(q, 'The EMI is about ₹43,391 per month.').status, 'passed');
  assert.equal(F.autoRunChecks(q, 'The EMI is about ₹4,339 per month.').status, 'failed');
});

test('autoRunChecks does not read "rate of 8%" as the principal for compound interest', () => {
  const q = 'Calculate the future value at an interest rate of 8% on a deposit of ₹10,000 for 5 years';
  assert.equal(F.autoRunChecks(q, 'The future value is ₹14,693.28.').status, 'passed');
  assert.equal(F.autoRunChecks(q, 'The future value is ₹11,000.').status, 'failed');
});

test('autoRunChecks skips, rather than misreads, a question whose only "of" amount is a percentage', () => {
  const report = F.autoRunChecks('What is the compound interest of 8% per year for 5 years?', 'It is 14,693.28.');
  assert.equal(report.status, 'skipped');
});
