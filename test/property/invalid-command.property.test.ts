import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyCommand } from '@/lib/poker/engine';
import { makeLobbyState, startGame } from '@/test/fixtures/poker-scenarios';

describe('generated invalid command rejection', () => {
  it('rejects 10,000 invalid action commands without mutation or events', () => {
    const state = startGame(makeLobbyState(3));
    fc.assert(
      fc.property(
        fc.record({
          amount: fc.oneof(
            fc.integer({ min: -1_000_000, max: -1 }),
            fc.double({ min: 0.001, max: 9_999.999, noNaN: true, noDefaultInfinity: true })
              .filter((value) => !Number.isInteger(value)),
          ),
          suffix: fc.string({ minLength: 1, maxLength: 12 }),
        }),
        ({ amount, suffix }) => {
          const before = structuredClone(state);
          const result = applyCommand(state, {
            type: 'PLAYER_ACTION', commandId: `invalid-${suffix}`, expectedVersion: state.stateVersion,
            handNumber: state.handNumber, playerId: state.currentActorId!, action: 'raise', amount,
          }, { nowIso: '2026-09-04T16:00:00.000Z' });
          expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_AMOUNT' } });
          expect(result.state).toBe(state);
          expect(state).toEqual(before);
        },
      ),
      { numRuns: 10_000, seed: 2_026_090_4 },
    );
  }, 120_000);
});
