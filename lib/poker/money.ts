import type { ChipAmount } from './types';

export const MIN_BUY_IN = 100 as ChipAmount;
export const MAX_BUY_IN = 1_000_000 as ChipAmount;

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyError';
  }
}

export function assertChipAmount(value: number, label = 'amount'): asserts value is ChipAmount {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new MoneyError(`${label} must be a non-negative integer number of cents`);
  }
}

export function asChipAmount(value: number, label = 'amount'): ChipAmount {
  assertChipAmount(value, label);
  return value;
}

export function parseMoney(input: string | number): ChipAmount {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0 || !Number.isSafeInteger(input * 100)) {
      throw new MoneyError('Enter a non-negative amount with no more than two decimal places');
    }
    return asChipAmount(Math.round(input * 100));
  }

  const normalized = input.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    throw new MoneyError('Enter a non-negative amount with no more than two decimal places');
  }

  const [whole, fraction = ''] = normalized.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return asChipAmount(cents);
}

export function formatMoney(value: number): string {
  assertChipAmount(value);
  return `€${(value / 100).toFixed(2)}`;
}

export function validateBuyIn(value: number): ChipAmount {
  assertChipAmount(value, 'buy-in');
  if (value < MIN_BUY_IN || value > MAX_BUY_IN) {
    throw new MoneyError('Buy-in must be between €1.00 and €10,000.00');
  }
  return value;
}
