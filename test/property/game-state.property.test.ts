import { describe, expect, it } from 'vitest';
import { createDeck, shuffleDeck } from '@/lib/poker/deck';
import { applyCommand } from '@/lib/poker/engine';
import { assertGameState } from '@/lib/poker/invariants';
import { getLegalActions } from '@/lib/poker/rules';
import { makeLobbyState } from '@/test/fixtures/poker-scenarios';
import { ReferenceCheckdownTable } from '@/test/model/reference-table';

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return (upperExclusive: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return state % upperExclusive;
  };
}

describe('model-based game-state stress', () => {
  it('completes 500 generated checkdown hands at every table size from 2 through 6', () => {
    const completedBySize: Record<number, number> = {};
    for (let playerCount = 2; playerCount <= 6; playerCount += 1) {
      let completed = 0;
      for (let seed = 0; seed < 500; seed += 1) {
        let state = makeLobbyState(playerCount);
        const started = applyCommand(state, {
          type: 'START_HAND', commandId: `start-${playerCount}-${seed}`, expectedVersion: 0,
        }, {
          nowIso: '2026-09-04T15:00:00.000Z',
          shuffledDeck: shuffleDeck(createDeck(), seededRandom(seed * 17 + playerCount)),
        });
        expect(started.ok).toBe(true);
        if (!started.ok) throw new Error(started.error.message);
        state = started.state;
        const reference = new ReferenceCheckdownTable(state.players.map((player) => player.seat), state.buttonSeat!);
        let steps = 0;
        while (state.phase !== 'settled') {
          const actor = state.players.find((player) => player.id === state.currentActorId)!;
          expect(actor.seat).toBe(reference.currentSeat());
          const legal = getLegalActions(state, actor.id);
          const action = legal.call.enabled ? 'call' : 'check';
          const result = applyCommand(state, {
            type: 'PLAYER_ACTION', commandId: `a-${playerCount}-${seed}-${steps}`,
            expectedVersion: state.stateVersion, handNumber: state.handNumber, playerId: actor.id, action,
          }, { nowIso: '2026-09-04T15:00:01.000Z' });
          expect(result.ok).toBe(true);
          if (!result.ok) throw new Error(result.error.message);
          state = result.state;
          reference.act();
          expect(() => assertGameState(state)).not.toThrow();
          steps += 1;
          expect(steps).toBeLessThanOrEqual(playerCount * 4);
        }
        expect(reference.phase).toBe('settled');
        expect(steps).toBe(playerCount * 4);
        completed += 1;
      }
      completedBySize[playerCount] = completed;
    }
    expect(completedBySize).toEqual({ 2: 500, 3: 500, 4: 500, 5: 500, 6: 500 });
  }, 120_000);
});
