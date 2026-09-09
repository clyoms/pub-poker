import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  asChipAmount,
  formatMoney,
  MAX_BUY_IN,
  MIN_BUY_IN,
  parseMoney,
  validateBuyIn,
} from '@/lib/poker/money';

describe('integer-cent money', () => {
  it.each([
    ['0', 0],
    ['1', 100],
    ['1.2', 120],
    ['1.23', 123],
    ['10000.00', 1_000_000],
  ])('parses %s as %d cents', (input, expected) => {
    expect(parseMoney(input)).toBe(expected);
  });

  it.each(['-1', '1.234', 'NaN', 'Infinity', '1e2', '', '€1.00'])('rejects invalid input %s', (input) => {
    expect(() => parseMoney(input)).toThrow();
  });

  it('rejects unsafe, negative, and fractional cent values', () => {
    expect(() => asChipAmount(-1)).toThrow();
    expect(() => asChipAmount(1.5)).toThrow();
    expect(() => parseMoney(Number.NaN)).toThrow();
    expect(() => parseMoney(Number.POSITIVE_INFINITY)).toThrow();
    expect(() => parseMoney(1.234)).toThrow();
  });

  it('formats cents without floating-point loss', () => {
    expect(formatMoney(123)).toBe('€1.23');
    expect(formatMoney(201)).toBe('€2.01');
  });

  it('enforces the buy-in range', () => {
    expect(validateBuyIn(MIN_BUY_IN)).toBe(100);
    expect(validateBuyIn(MAX_BUY_IN)).toBe(1_000_000);
    expect(() => validateBuyIn(99)).toThrow();
    expect(() => validateBuyIn(1_000_001)).toThrow();
  });

  it('round-trips at least 10,000 generated cent values', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000 }), (cents) => {
        expect(parseMoney((cents / 100).toFixed(2))).toBe(cents);
        expect(formatMoney(cents)).toBe(`€${(cents / 100).toFixed(2)}`);
      }),
      { numRuns: 10_000 },
    );
  });
});
