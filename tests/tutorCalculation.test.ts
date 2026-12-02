import assert from 'node:assert/strict';
import test from 'node:test';
import { detectTutorCalculation } from '../server/tutorCalculation';

// Expected values below are worked out by hand from the textbook formulas,
// not copied from the engine, so these tests check the parser and the maths.

function close(actual: number | null, expected: number, tolerance = 0.01) {
  assert.notEqual(actual, null);
  assert.ok(Math.abs((actual as number) - expected) <= tolerance, `expected ${expected}, got ${actual}`);
}

test('simple interest: 50,000 at 6% for 3 years is 9,000 interest and 59,000 total', () => {
  const lesson = detectTutorCalculation('Work out the simple interest on a principal of ₹50,000 at 6% for 3 years.', 'INR');
  assert.equal(lesson.used, true);
  assert.equal(lesson.verified, true);
  assert.equal(lesson.formulaName, 'Simple Interest');
  assert.equal(lesson.result, 9000);
  assert.match(lesson.formattedResult, /₹9,000/);
  assert.match(lesson.formattedResult, /₹59,000/);
  assert.equal(lesson.inputs.principal, 50000);
  assert.equal(lesson.inputs.annualRatePercent, 6);
  assert.equal(lesson.inputs.years, 3);
});

test('loan EMI: 100,000 at 12% p.a. over 12 months is about 8,884.88 per month', () => {
  const lesson = detectTutorCalculation('What is the EMI on a loan of ₹100000 at 12% for 12 months?', 'INR');
  assert.equal(lesson.used, true);
  assert.equal(lesson.formulaName, 'Reducing-balance Loan EMI');
  close(lesson.result, 8884.88);
  assert.equal(lesson.inputs.paymentsPerYear, 12);
  assert.equal(lesson.inputs.years, 1);
});

test('loan EMI converts a term given in years into months', () => {
  const months = detectTutorCalculation('Monthly EMI on a loan of $120000 at 6% for 10 years?', 'USD');
  const years = detectTutorCalculation('Monthly EMI on a loan of $120000 at 6% for 120 months?', 'USD');
  assert.equal(months.used, true);
  // A 10 year term and a 120 month term must give the same payment.
  assert.equal(months.result, years.result);
  // The standard 100,000 at 6% over 10 years payment is 1,110.21, so 120,000 is about 1,332.25.
  close(months.result, 1332.25);
  assert.match(months.formattedResult, /^\$1,332\.\d{2} per month$/);
});

test('CAGR: 1,000 growing to 1,210 over 2 years is 10% per year', () => {
  const lesson = detectTutorCalculation('Find the CAGR from 1000 to 1210 over 2 years.', 'USD');
  assert.equal(lesson.used, true);
  assert.equal(lesson.formulaName, 'Compound Annual Growth Rate (CAGR)');
  close(lesson.result, 10, 1e-6);
  assert.equal(lesson.formattedResult, '10.00% per year');
});

test('savings rate: saving 15,000 from 60,000 income is 25%', () => {
  const lesson = detectTutorCalculation('What is my savings rate if I save ₹15,000 and my income is ₹60,000?', 'INR');
  assert.equal(lesson.used, true);
  assert.equal(lesson.formulaName, 'Savings Rate');
  assert.equal(lesson.result, 25);
  assert.equal(lesson.formattedResult, '25.00%');
});

test('debt-to-income: 20,000 debt payments on 80,000 gross income is 25%', () => {
  const lesson = detectTutorCalculation(
    'What is my debt-to-income ratio if my debt payments are ₹20,000 and my gross income is ₹80,000?',
    'INR',
  );
  assert.equal(lesson.used, true);
  assert.equal(lesson.formulaName, 'Debt-to-Income Ratio');
  assert.equal(lesson.result, 25);
  assert.equal(lesson.inputs.debt, 20000);
  assert.equal(lesson.inputs.income, 80000);
});

test('emergency fund: 300,000 saved against 50,000 monthly expenses covers 6 months', () => {
  const lesson = detectTutorCalculation(
    'How many months does my emergency fund cover if my fund is ₹300,000 and expenses are ₹50,000?',
    'INR',
  );
  assert.equal(lesson.used, true);
  assert.equal(lesson.formulaName, 'Emergency-fund Coverage');
  assert.equal(lesson.result, 6);
  assert.equal(lesson.formattedResult, '6.00 months');
});

test('currency symbol follows the requested currency code', () => {
  const usd = detectTutorCalculation('Simple interest on a principal of 1,000 at 5% for 2 years.', 'USD');
  const inr = detectTutorCalculation('Simple interest on a principal of 1,000 at 5% for 2 years.', 'INR');
  assert.match(usd.formattedResult, /\$100/);
  assert.match(inr.formattedResult, /₹100/);
  assert.equal(usd.result, 100);
});

test('50/30/20 without a stated income does not produce a calculation', () => {
  assert.equal(detectTutorCalculation('Explain the 50/30/20 rule.', 'INR').used, false);
});

test('questions missing required inputs fall through to an unverified, unused result', () => {
  const missing = [
    'Explain compound interest.',
    'What is the compound future value of ₹5,000?',
    'What is the simple interest at 5%?',
    'What is the EMI at 9%?',
    'What is the CAGR over 5 years?',
    'What is a good savings rate?',
    'What is a healthy DTI?',
    'How big should an emergency fund be in months?',
    '',
  ];
  for (const question of missing) {
    const lesson = detectTutorCalculation(question, 'INR');
    assert.equal(lesson.used, false, question);
    assert.equal(lesson.verified, false, question);
    assert.equal(lesson.result, null, question);
    assert.equal(lesson.formulaName, '', question);
  }
});
