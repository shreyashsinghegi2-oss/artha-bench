import assert from 'node:assert/strict';
import test from 'node:test';
import { UNIT_SUFFIX, unitMultiplier } from '../src/engine/amounts';

// Same shape the callers build: digits followed by the optional unit groups, case-insensitive.
const NUMBER_WITH_UNIT = new RegExp(String.raw`^(\d[\d,]*(?:\.\d+)?)${UNIT_SUFFIX}$`, 'i');

const parse = (text: string): number | null => {
  const m = text.match(NUMBER_WITH_UNIT);
  if (!m) return null;
  return Number(m[1].replace(/,/g, '')) * unitMultiplier(m[2] ?? m[3]);
};

test('unitMultiplier maps Indian and international units to their size', () => {
  const cases: Array<[string, number]> = [
    ['k', 1e3], ['thousand', 1e3], ['hazaar', 1e3], ['hazar', 1e3],
    ['lakh', 1e5], ['lakhs', 1e5], ['lac', 1e5], ['lacs', 1e5], ['l', 1e5],
    ['crore', 1e7], ['crores', 1e7], ['cr', 1e7],
    ['million', 1e6], ['mn', 1e6], ['billion', 1e9], ['bn', 1e9],
  ];
  for (const [unit, expected] of cases) assert.equal(unitMultiplier(unit), expected, unit);
});

test('unitMultiplier is case-insensitive and defaults to 1 when no unit is given', () => {
  assert.equal(unitMultiplier('Lakh'), 1e5);
  assert.equal(unitMultiplier('CR'), 1e7);
  assert.equal(unitMultiplier(undefined), 1);
  assert.equal(unitMultiplier(''), 1);
});

test('UNIT_SUFFIX reads spaced and attached shorthand', () => {
  assert.equal(parse('10 lakh'), 1_000_000);
  assert.equal(parse('1.5 Cr'), 15_000_000);
  assert.equal(parse('50k'), 50_000);
  assert.equal(parse('5L'), 500_000);
  assert.equal(parse('2 crores'), 20_000_000);
  assert.equal(parse('3 million'), 3_000_000);
  assert.equal(parse('1,25,000'), 125_000);
});

test('UNIT_SUFFIX leaves a bare number alone', () => {
  assert.equal(parse('4500'), 4500);
  assert.equal(parse('7.25'), 7.25);
});

test('UNIT_SUFFIX does not treat a longer word as a unit', () => {
  // "k" and "cr" must end at a word boundary, so these are not amounts with a unit.
  assert.equal(parse('50 kilos'), null);
  assert.equal(parse('10 crew'), null);
});
