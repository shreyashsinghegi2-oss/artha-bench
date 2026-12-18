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

test('lakh, crore and thousand shorthand is scaled, not read as a bare number', () => {
  const cases: Array<[string, number]> = [
    ['What is the EMI for a ₹10 lakh loan at 9% for 5 years?', 1_000_000],
    ['Home loan of 25 lakhs at 8.5% for 20 years, what is the EMI?', 2_500_000],
    ['EMI for a loan of Rs. 1.5 Cr at 9% for 15 years', 15_000_000],
    ['loan 5L at 10% 24 months emi', 500_000],
    ['EMI for 50k loan at 12% for 12 months', 50_000],
    ['EMI on a loan of INR 2 lac at 11% for 3 years', 200_000],
  ];
  for (const [question, principal] of cases) {
    const lesson = detectTutorCalculation(question, 'INR');
    assert.equal(lesson.used, true, question);
    assert.equal(lesson.inputs.principal, principal, question);
  }
  // Standard reducing-balance figure for 10,00,000 at 9% over 60 months.
  close(detectTutorCalculation(cases[0][0], 'INR').result, 20758.36);
});

test('an interest rate or a term is never used as the principal', () => {
  for (const question of [
    'What is the EMI for ₹500000 loan at 9% for 5 years?',
    'What is the EMI for a loan at 9% of ₹500000 for 5 years?',
  ]) {
    assert.equal(detectTutorCalculation(question, 'INR').inputs.principal, 500000, question);
  }
  assert.equal(detectTutorCalculation('EMI for a loan at 9% for 5 years?', 'INR').used, false);
});

test('mixed units in one question keep their own scale', () => {
  const cagr = detectTutorCalculation('CAGR from ₹50,000 to ₹1 lakh over 5 years', 'INR');
  close(cagr.result, 14.87);

  const cover = detectTutorCalculation(
    'My emergency fund is 1.2 lakh and expenses are 30k. How many months does it cover?',
    'INR',
  );
  assert.equal(cover.result, 4);
});

test('a formula name or another input is not picked up as a second value', () => {
  const savings = detectTutorCalculation('What is my savings rate if my income is ₹60,000 and I save ₹15,000?', 'INR');
  assert.equal(savings.result, 25);

  const dti = detectTutorCalculation('Debt-to-income: my debt is ₹20,000 and my income is ₹80,000.', 'INR');
  assert.equal(dti.result, 25);

  const budget = detectTutorCalculation('Apply 50/30/20, I earn ₹50,000 and have some debt.', 'INR');
  assert.equal(budget.inputs.income, 50000);
  assert.equal(budget.inputs.debt, null);
});

test('a zero denominator is left to the tutor instead of throwing or printing infinity', () => {
  // Each of these used to throw (surfacing as an HTTP 500) or return "₹∞ per month".
  for (const question of [
    'What is my savings rate if my income is ₹0 and I save ₹5,000?',
    'Debt-to-income: my debt is ₹20,000 and my income is ₹0.',
    'CAGR from ₹0 to ₹5,000 over 5 years',
    'CAGR from ₹1,000 to ₹2,000 over 0 years',
    'My emergency fund is ₹60,000 and expenses are ₹0. How many months does it cover?',
    'What is the EMI on a loan of ₹10,00,000 at 9% for 0 years?',
    'What is the EMI on a loan of ₹10,00,000 at 9% for 0 months?',
  ]) {
    const lesson = detectTutorCalculation(question, 'INR');
    assert.equal(lesson.used, false, question);
    assert.equal(lesson.verified, false, question);
    assert.equal(lesson.result, null, question);
  }
});

test('a zero interest rate loan still gets a verified EMI', () => {
  const lesson = detectTutorCalculation('What is the EMI on a loan of ₹6,00,000 at 0% for 5 years?', 'INR');
  assert.equal(lesson.used, true);
  assert.equal(lesson.result, 10000);
});
