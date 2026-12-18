import Decimal from 'decimal.js';
import { FinanceMathEngine } from '../src/engine/financeMath.js';
import { CurrencyCode, TutorCalculation, TutorCalculationInputs } from '../src/types.js';

const emptyInputs = (): TutorCalculationInputs => ({
  principal: null,
  annualRatePercent: null,
  years: null,
  paymentsPerYear: null,
  payment: null,
  income: null,
  debt: null,
  expenses: null,
});

const unusedCalculation = (): TutorCalculation => ({
  used: false,
  formulaName: '',
  inputs: emptyInputs(),
  result: null,
  formattedResult: '',
  verified: false,
  formula: '',
  substitution: '',
  interpretation: '',
  limitations: '',
});

// Indian and international shorthand written after a number: "10 lakh", "1.5 Cr", "50k", "5L".
const UNIT_MULTIPLIERS: Record<string, number> = {
  k: 1e3, thousand: 1e3, hazar: 1e3, hazaar: 1e3,
  l: 1e5, lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5,
  cr: 1e7, crore: 1e7, crores: 1e7,
  mn: 1e6, million: 1e6, bn: 1e9, billion: 1e9,
};

// Groups: currency marker, digits, spaced unit word, attached "L".
const AMOUNT_PATTERN = /(?:([$₹£€]|\bRs\.?|\bINR)\s*)?(\d[\d,]*(?:\.\d+)?)(?:\s*(thousand|hazaar|hazar|lakhs?|lacs?|crores?|cr|million|mn|billion|bn|k)\b|(L)\b)?/gi;

// A bare number followed by one of these is a rate or a duration, not money.
const RATE_OR_DURATION = /^\s*(?:%|percent\b|per cent\b|-?\s*(?:years?|yrs?|months?|days?)\b)/i;

// These phrases contain input labels ("savings", "debt", "income") or numbers that are not inputs.
const FORMULA_NAMES = /savings[\s-]+rate|debt[\s-]+to[\s-]+income|50[/-]30[/-]20/gi;

interface Amount {
  value: number;
  digitsAt: number;
  end: number;
  /** Written with a currency marker or a unit, so it is clearly money. */
  isMoney: boolean;
}

function findAmounts(text: string): Amount[] {
  const amounts: Amount[] = [];
  for (const match of text.matchAll(AMOUNT_PATTERN)) {
    const [whole, currency, digits, unitWord, attachedUnit] = match;
    const unit = unitWord ?? attachedUnit;
    const end = match.index + whole.length;
    const isMoney = Boolean(currency || unit);
    if (!isMoney && RATE_OR_DURATION.test(text.slice(end))) continue;
    const value = new Decimal(digits.replace(/,/g, ''))
      .times(unit ? UNIT_MULTIPLIERS[unit.toLowerCase()] : 1)
      .toNumber();
    amounts.push({ value, digitsAt: match.index + whole.indexOf(digits), end, isMoney });
  }
  return amounts;
}

function amountReader(message: string) {
  const text = message.replace(FORMULA_NAMES, (name) => ' '.repeat(name.length));
  const amounts = findAmounts(text);

  return {
    /** The first amount that closely follows one of the labels. `taken` is already used by another input. */
    after(labels: string[], taken?: Amount | null): Amount | null {
      for (const label of text.matchAll(new RegExp(labels.join('|'), 'gi'))) {
        const labelEnd = label.index + label[0].length;
        const gap = text.slice(labelEnd).search(/\d/);
        if (gap < 0 || gap > 27) continue;
        const amount = amounts.find((candidate) => candidate.digitsAt === labelEnd + gap);
        if (amount && amount !== taken) return amount;
      }
      return null;
    },
    /** The first amount that is closely followed by one of the labels. */
    before(labels: string[], taken?: Amount | null): Amount | null {
      const follows = new RegExp(`^[^0-9]{0,35}(?:${labels.join('|')})`, 'i');
      return amounts.find((amount) => amount !== taken && follows.test(text.slice(amount.end))) ?? null;
    },
    firstMoney(): Amount | null {
      return amounts.find((amount) => amount.isMoney) ?? null;
    },
  };
}

function percent(message: string) {
  const raw = message.match(/([0-9]+(?:\.[0-9]+)?)\s*%/)?.[1];
  return raw ? Number.parseFloat(raw) : null;
}

function years(message: string) {
  const raw = message.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:years?|yrs?)/i)?.[1];
  return raw ? Number.parseFloat(raw) : null;
}

function currencyFormatter(currency: CurrencyCode) {
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  });
}

function verified(input: Omit<TutorCalculation, 'used' | 'verified'>): TutorCalculation {
  return { ...input, used: true, verified: true };
}

export function detectTutorCalculation(message: string, currency: CurrencyCode): TutorCalculation {
  const lower = message.toLowerCase();
  const money = currencyFormatter(currency);
  const ratePercent = percent(message);
  const timeYears = years(message);
  const amounts = amountReader(message);

  if (lower.includes('50/30/20') || lower.includes('50-30-20')) {
    const incomeAmount = amounts.after(['earn', 'income', 'salary', 'take-home', 'take home']);
    if (incomeAmount !== null) {
      const income = incomeAmount.value;
      const debt = (amounts.after(['debt', 'owe', 'balance'], incomeAmount)
        ?? amounts.before(['debt', 'credit card balance'], incomeAmount))?.value ?? null;
      const [needs, wants, savings] = FinanceMathEngine.calculateBudgetAllocation(income, [50, 30, 20]);
      const shortfall = debt !== null && debt > savings ? new Decimal(debt).minus(savings).toNumber() : 0;
      return verified({
        formulaName: '50/30/20 Budget Allocation',
        inputs: { ...emptyInputs(), income, debt },
        result: income,
        formattedResult: `Needs ${money.format(needs)} · Wants ${money.format(wants)} · Savings/debt goals ${money.format(savings)}`,
        formula: 'Allocation = monthly net income × category percentage',
        substitution: `${money.format(income)} × 50% = ${money.format(needs)}; × 30% = ${money.format(wants)}; × 20% = ${money.format(savings)}`,
        interpretation: shortfall > 0
          ? `The debt is ${money.format(shortfall)} more than one month’s 20% allocation, so it cannot be fully covered from that category in one month.`
          : 'The three category amounts total the stated monthly net income.',
        limitations: '50/30/20 is an educational starting framework, not a rule that fits every household or debt situation.',
      });
    }
  }

  if ((lower.includes('compound') || lower.includes('future value')) && ratePercent !== null && timeYears !== null) {
    const principal = (amounts.after(['principal', 'amount', 'invest', 'invested', 'deposit', 'of'])
      ?? amounts.firstMoney())?.value ?? null;
    if (principal !== null) {
      const result = FinanceMathEngine.calculateCompoundFV(principal, ratePercent / 100, 1, timeYears);
      return verified({
        formulaName: 'Compound Future Value (annual compounding)',
        inputs: { ...emptyInputs(), principal, annualRatePercent: ratePercent, years: timeYears, paymentsPerYear: 1 },
        result,
        formattedResult: money.format(result),
        formula: 'FV = P × (1 + r/n)^(n×t)',
        substitution: `${money.format(principal)} × (1 + ${ratePercent / 100}/1)^(1×${timeYears}) = ${money.format(result)}`,
        interpretation: `The calculated future value after ${timeYears} years is ${money.format(result)} before tax, fees and inflation.`,
        limitations: 'Assumes the stated annual rate stays constant and interest compounds annually.',
      });
    }
  }

  if ((lower.includes('simple interest') || lower.includes('simple-interest')) && ratePercent !== null && timeYears !== null) {
    const principal = (amounts.after(['principal', 'amount', 'loan', 'deposit', 'of'])
      ?? amounts.firstMoney())?.value ?? null;
    if (principal !== null) {
      const result = FinanceMathEngine.calculateSimpleInterest(principal, ratePercent / 100, timeYears);
      return verified({
        formulaName: 'Simple Interest',
        inputs: { ...emptyInputs(), principal, annualRatePercent: ratePercent, years: timeYears },
        result: result.interest,
        formattedResult: `${money.format(result.interest)} interest; ${money.format(result.totalAmount)} total`,
        formula: 'I = P × r × t',
        substitution: `${money.format(principal)} × ${ratePercent / 100} × ${timeYears} = ${money.format(result.interest)}`,
        interpretation: `Simple interest is ${money.format(result.interest)} and the total is ${money.format(result.totalAmount)}.`,
        limitations: 'Assumes no compounding, fees, taxes or changing rate.',
      });
    }
  }

  if ((lower.includes('emi') || lower.includes('loan payment') || lower.includes('mortgage')) && ratePercent !== null) {
    const principal = (amounts.after(['loan', 'principal', 'borrowed', 'amount', 'of'])
      ?? amounts.firstMoney())?.value ?? null;
    const monthMatch = message.match(/([0-9]+(?:\.[0-9]+)?)\s*months?/i)?.[1];
    const months = monthMatch ? Number.parseFloat(monthMatch) : timeYears !== null ? timeYears * 12 : null;
    if (principal !== null && months !== null && months > 0) {
      const result = FinanceMathEngine.calculateLoanEMI(principal, ratePercent / 100, months, 12);
      const monthlyRate = ratePercent / 1200;
      return verified({
        formulaName: 'Reducing-balance Loan EMI',
        inputs: { ...emptyInputs(), principal, annualRatePercent: ratePercent, years: months / 12, paymentsPerYear: 12 },
        result,
        formattedResult: `${money.format(result)} per month`,
        formula: 'EMI = P × r × (1+r)^n / ((1+r)^n − 1)',
        substitution: `P=${money.format(principal)}, monthly r=${monthlyRate.toFixed(6)}, n=${months}; EMI=${money.format(result)}`,
        interpretation: `The verified monthly payment is approximately ${money.format(result)} for ${months} payments.`,
        limitations: 'Excludes fees, insurance, taxes, prepayments and rate changes; lender rounding may differ.',
      });
    }
  }

  if (lower.includes('cagr') && timeYears !== null && timeYears > 0) {
    const initialAmount = amounts.after(['from', 'initial', 'starting']);
    const initial = initialAmount?.value ?? null;
    const final = amounts.after(['to', 'final', 'ending', 'became'], initialAmount)?.value ?? null;
    // The engine rejects zero values (a growth rate from or to nothing is undefined), so leave those to the tutor.
    if (initial !== null && final !== null && initial > 0 && final > 0) {
      const result = FinanceMathEngine.calculateCAGR(initial, final, timeYears) * 100;
      return verified({
        formulaName: 'Compound Annual Growth Rate (CAGR)',
        inputs: { ...emptyInputs(), principal: initial, years: timeYears },
        result,
        formattedResult: `${result.toFixed(2)}% per year`,
        formula: 'CAGR = (Ending value / Beginning value)^(1/t) − 1',
        substitution: `(${final}/${initial})^(1/${timeYears}) − 1 = ${(result / 100).toFixed(6)}`,
        interpretation: `The smoothed annual growth rate is ${result.toFixed(2)}%.`,
        limitations: 'CAGR hides volatility and cash flows and is not a guaranteed future return.',
      });
    }
  }

  if (lower.includes('savings rate')) {
    const incomeAmount = amounts.after(['income', 'earn', 'salary']);
    const income = incomeAmount?.value ?? null;
    const savings = amounts.after(['save', 'savings'], incomeAmount)?.value ?? null;
    if (savings !== null && income !== null && income > 0) {
      const result = FinanceMathEngine.calculateSavingsRate(savings, income);
      return verified({
        formulaName: 'Savings Rate',
        inputs: { ...emptyInputs(), payment: savings, income },
        result,
        formattedResult: `${result.toFixed(2)}%`,
        formula: 'Savings rate = monthly savings / net monthly income × 100',
        substitution: `${money.format(savings)} / ${money.format(income)} × 100 = ${result.toFixed(2)}%`,
        interpretation: `${result.toFixed(2)}% of the stated net income is being saved.`,
        limitations: 'The definition of savings should be applied consistently and may exclude debt principal payments.',
      });
    }
  }

  if (lower.includes('debt-to-income') || lower.includes('dti')) {
    const incomeAmount = amounts.after(['gross income', 'income', 'earn', 'salary']);
    const income = incomeAmount?.value ?? null;
    const debt = amounts.after(['debt payments', 'debt', 'emi'], incomeAmount)?.value ?? null;
    if (debt !== null && income !== null && income > 0) {
      const result = FinanceMathEngine.calculateDTI(debt, income);
      return verified({
        formulaName: 'Debt-to-Income Ratio',
        inputs: { ...emptyInputs(), debt, income },
        result,
        formattedResult: `${result.toFixed(2)}%`,
        formula: 'DTI = monthly debt payments / gross monthly income × 100',
        substitution: `${money.format(debt)} / ${money.format(income)} × 100 = ${result.toFixed(2)}%`,
        interpretation: `${result.toFixed(2)}% of the stated gross monthly income goes to debt payments.`,
        limitations: 'Lenders may define included debts and income differently.',
      });
    }
  }

  if (lower.includes('emergency fund') && lower.includes('month')) {
    const expensesAmount = amounts.after(['expenses', 'essential spending', 'monthly cost']);
    const expenses = expensesAmount?.value ?? null;
    const principal = amounts.after(['fund', 'savings', 'saved'], expensesAmount)?.value ?? null;
    if (principal !== null && expenses !== null && expenses > 0) {
      const result = FinanceMathEngine.calculateEmergencyFundCoverage(principal, expenses);
      return verified({
        formulaName: 'Emergency-fund Coverage',
        inputs: { ...emptyInputs(), principal, expenses },
        result,
        formattedResult: `${result.toFixed(2)} months`,
        formula: 'Coverage months = liquid emergency savings / essential monthly expenses',
        substitution: `${money.format(principal)} / ${money.format(expenses)} = ${result.toFixed(2)} months`,
        interpretation: `The stated liquid savings cover about ${result.toFixed(2)} months of essential expenses.`,
        limitations: 'Actual needs depend on income stability, dependants, insurance and expense volatility.',
      });
    }
  }

  return unusedCalculation();
}
