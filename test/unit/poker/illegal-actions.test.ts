import { describe, expect, it } from 'vitest';
import { applyCommand } from '@/lib/poker/engine';
import { makeLobbyState, startGame } from '@/test/fixtures/poker-scenarios';

function expectRejectedWithoutMutation(
  state: ReturnType<typeof startGame>,
  command: Parameters<typeof applyCommand>[1],
  code: string,
) {
  const snapshot = structuredClone(state);
  const result = applyCommand(state, command, { nowIso: '2026-09-04T13:00:00.000Z' });
  expect(result).toMatchObject({ ok: false, error: { code } });
  expect(result.state).toBe(state);
  expect(state).toEqual(snapshot);
}

describe('invalid command rejection', () => {
  it('rejects stale revisions and stale hand numbers', () => {
    const state = startGame(makeLobbyState(3));
    expectRejectedWithoutMutation(state, {
      type: 'PLAYER_ACTION', commandId: 'stale-version', expectedVersion: 0,
      handNumber: state.handNumber, playerId: state.currentActorId!, action: 'call',
    }, 'REVISION_CONFLICT');
    expectRejectedWithoutMutation(state, {
      type: 'PLAYER_ACTION', commandId: 'stale-hand', expectedVersion: state.stateVersion,
      handNumber: 0, playerId: state.currentActorId!, action: 'call',
    }, 'STALE_HAND');
  });

  it('rejects duplicate command IDs', () => {
    const state = startGame(makeLobbyState(2), 'duplicate');
    expectRejectedWithoutMutation(state, {
      type: 'PLAYER_ACTION', commandId: 'duplicate', expectedVersion: state.stateVersion,
      handNumber: state.handNumber, playerId: state.currentActorId!, action: 'call',
    }, 'DUPLICATE_COMMAND');
  });

  it('rejects out-of-turn players', () => {
    const state = startGame(makeLobbyState(3));
    const other = state.players.find((player) => player.id !== state.currentActorId)!;
    expectRejectedWithoutMutation(state, {
      type: 'PLAYER_ACTION', commandId: 'out-of-turn', expectedVersion: state.stateVersion,
      handNumber: state.handNumber, playerId: other.id, action: 'fold',
    }, 'NOT_CURRENT_ACTOR');
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1, 1.5])('rejects invalid raise amount %s', (amount) => {
    const state = startGame(makeLobbyState(3));
    expectRejectedWithoutMutation(state, {
      type: 'PLAYER_ACTION', commandId: `bad-${String(amount)}`, expectedVersion: state.stateVersion,
      handNumber: state.handNumber, playerId: state.currentActorId!, action: 'raise', amount,
    }, 'INVALID_AMOUNT');
  });

  it('rejects a check while facing a bet and an out-of-range raise', () => {
    const state = startGame(makeLobbyState(3));
    expectRejectedWithoutMutation(state, {
      type: 'PLAYER_ACTION', commandId: 'illegal-check', expectedVersion: state.stateVersion,
      handNumber: state.handNumber, playerId: state.currentActorId!, action: 'check',
    }, 'ACTION_NOT_LEGAL');
    expectRejectedWithoutMutation(state, {
      type: 'PLAYER_ACTION', commandId: 'tiny-raise', expectedVersion: state.stateVersion,
      handNumber: state.handNumber, playerId: state.currentActorId!, action: 'raise', amount: 51,
    }, 'INVALID_AMOUNT');
  });
});
