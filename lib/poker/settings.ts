import { asChipAmount, validateBuyIn } from './money';
import type { BlindLevel, TableSettings } from './types';

export interface SettingsValidation {
  valid: boolean;
  errors: Partial<Record<keyof TableSettings | 'blindSchedule', string>>;
}

export function defaultTableSettings(): TableSettings {
  return {
    buyIn: asChipAmount(2_000),
    smallBlind: asChipAmount(25),
    bigBlind: asChipAmount(50),
    ante: asChipAmount(0),
    rebuyPolicy: 'open',
    registrationOpen: true,
    turnTimerSeconds: 60,
    blindSchedule: [],
  };
}

function validateLevel(level: BlindLevel, index: number, buyIn: number): string | null {
  const values = [level.smallBlind, level.bigBlind, level.ante];
  if (values.some((value) => !Number.isSafeInteger(value) || value < 0)) {
    return `Blind level ${index + 1} contains an invalid chip amount`;
  }
  if (level.smallBlind <= 0 || level.bigBlind < level.smallBlind || level.bigBlind > buyIn) {
    return `Blind level ${index + 1} must have 0 < small blind ≤ big blind ≤ buy-in`;
  }
  if (!Number.isSafeInteger(level.durationMinutes) || level.durationMinutes < 1) {
    return `Blind level ${index + 1} duration must be a positive whole number of minutes`;
  }
  return null;
}

export function validateTableSettings(settings: TableSettings): SettingsValidation {
  const errors: SettingsValidation['errors'] = {};
  try {
    validateBuyIn(settings.buyIn);
  } catch (error) {
    errors.buyIn = error instanceof Error ? error.message : 'Invalid buy-in';
  }

  for (const [key, value] of [
    ['smallBlind', settings.smallBlind],
    ['bigBlind', settings.bigBlind],
    ['ante', settings.ante],
  ] as const) {
    if (!Number.isSafeInteger(value) || value < 0) {
      errors[key] = `${key} must be a non-negative whole number of cents`;
    }
  }

  if (settings.smallBlind <= 0) errors.smallBlind = 'Small blind must be positive';
  if (settings.bigBlind < settings.smallBlind) errors.bigBlind = 'Big blind must be at least the small blind';
  if (settings.bigBlind > settings.buyIn) errors.bigBlind = 'Big blind cannot exceed the buy-in';

  if (
    settings.turnTimerSeconds !== null
    && (!Number.isSafeInteger(settings.turnTimerSeconds) || settings.turnTimerSeconds < 10 || settings.turnTimerSeconds > 300)
  ) {
    errors.turnTimerSeconds = 'Turn timer must be between 10 and 300 seconds, or disabled';
  }

  const levelError = settings.blindSchedule
    .map((level, index) => validateLevel(level, index, settings.buyIn))
    .find(Boolean);
  if (levelError) errors.blindSchedule = levelError;

  return { valid: Object.keys(errors).length === 0, errors };
}

export function settingsForBlindLevel(settings: TableSettings, index: number): TableSettings {
  const level = settings.blindSchedule[index];
  if (!level) return settings;
  return {
    ...settings,
    smallBlind: level.smallBlind,
    bigBlind: level.bigBlind,
    ante: level.ante,
  };
}

/**
 * A suggested physical chip breakdown for one stack.
 *
 * Chips are presentation only. The engine counts whole cents, so the buy-in is
 * always exactly the buy-in whether or not the chosen denominations can build
 * it. `uncovered` is the part no chip represents, and it never changes the
 * stack a player receives. The previous version worked in floating-point euro
 * and made a €20 table suggest €22.00 of chips, which disabled Create Room.
 */
export interface ChipBreakdown {
  denominations: number[];
  counts: number[];
  uncovered: number;
}

const CHIP_TIERS: { upTo: number; denominations: number[] }[] = [
  { upTo: 1_000, denominations: [10, 20, 50, 100, 200] },
  { upTo: 3_000, denominations: [50, 100, 200, 500] },
  { upTo: Number.MAX_SAFE_INTEGER, denominations: [200, 500, 1_000, 2_500] },
];

export function chipDenominationsFor(buyIn: number): number[] {
  const tier = CHIP_TIERS.find((candidate) => buyIn <= candidate.upTo) ?? CHIP_TIERS[CHIP_TIERS.length - 1];
  const usable = tier.denominations.filter((denomination) => denomination <= buyIn);
  return usable.length > 0 ? usable : [tier.denominations[0]];
}

export function breakdownTotal(breakdown: Pick<ChipBreakdown, 'denominations' | 'counts'>): number {
  return breakdown.denominations.reduce(
    (sum, denomination, index) => sum + denomination * (breakdown.counts[index] ?? 0),
    0,
  );
}

export function defaultChipBreakdown(buyIn: number): ChipBreakdown {
  const denominations = chipDenominationsFor(buyIn);
  const share = Math.floor(buyIn / denominations.length);
  const counts = denominations.map((denomination) => Math.floor(share / denomination));

  // Spend what the even share left over, largest denomination first, so the
  // stack is short and countable rather than a pile of the smallest chip.
  let remainder = buyIn - breakdownTotal({ denominations, counts });
  for (let index = denominations.length - 1; index >= 0; index -= 1) {
    const extra = Math.floor(remainder / denominations[index]);
    counts[index] += extra;
    remainder -= extra * denominations[index];
  }

  return { denominations, counts, uncovered: remainder };
}

export function defaultBlindsFor(buyIn: number): { smallBlind: number; bigBlind: number } {
  const smallest = chipDenominationsFor(buyIn)[0];
  const smallBlind = Math.min(smallest, buyIn);
  return { smallBlind, bigBlind: Math.min(smallBlind * 2, buyIn) };
}
