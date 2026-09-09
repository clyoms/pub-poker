import { describe, expect, it } from 'vitest';
import { asChipAmount } from '@/lib/poker/money';
import {
  defaultTableSettings,
  settingsForBlindLevel,
  validateTableSettings,
} from '@/lib/poker/settings';

describe('table settings', () => {
  it('provides a valid exact €20 default stack', () => {
    const settings = defaultTableSettings();
    expect(settings.buyIn).toBe(2_000);
    expect(validateTableSettings(settings)).toEqual({ valid: true, errors: {} });
  });

  it('rejects invalid blinds, timer, and buy-in', () => {
    const settings = {
      ...defaultTableSettings(),
      buyIn: asChipAmount(99),
      smallBlind: asChipAmount(200),
      bigBlind: asChipAmount(100),
      turnTimerSeconds: 5,
    };
    const result = validateTableSettings(settings);
    expect(result.valid).toBe(false);
    expect(result.errors).toMatchObject({
      buyIn: expect.any(String),
      bigBlind: expect.any(String),
      turnTimerSeconds: expect.any(String),
    });
  });

  it('applies a blind level only when explicitly advanced between hands', () => {
    const settings = {
      ...defaultTableSettings(),
      blindSchedule: [{
        smallBlind: asChipAmount(50),
        bigBlind: asChipAmount(100),
        ante: asChipAmount(10),
        durationMinutes: 20,
      }],
    };
    expect(settingsForBlindLevel(settings, 9)).toBe(settings);
    expect(settingsForBlindLevel(settings, 0)).toMatchObject({
      smallBlind: 50,
      bigBlind: 100,
      ante: 10,
    });
  });
});
