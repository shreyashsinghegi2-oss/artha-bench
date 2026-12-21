/**
 * Amounts written with Indian or international shorthand: "10 lakh", "1.5 Cr", "50k", "5L".
 * Shared by the deterministic checks and the tutor calculator so both read the same figures.
 */
const UNIT_MULTIPLIERS: Record<string, number> = {
  k: 1e3, thousand: 1e3, hazar: 1e3, hazaar: 1e3,
  l: 1e5, lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5,
  cr: 1e7, crore: 1e7, crores: 1e7,
  mn: 1e6, million: 1e6, bn: 1e9, billion: 1e9,
};

/** Optional unit after a number. Capture groups: spaced unit word, attached "L". */
export const UNIT_SUFFIX = String.raw`(?:\s*(thousand|hazaar|hazar|lakhs?|lacs?|crores?|cr|million|mn|billion|bn|k)\b|(L)\b)?`;

export const unitMultiplier = (unit?: string): number => (unit ? UNIT_MULTIPLIERS[unit.toLowerCase()] : 1);
