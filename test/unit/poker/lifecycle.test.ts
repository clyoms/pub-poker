import { describe, expect, it } from 'vitest';
import { createDeck } from '@/lib/poker/deck';
import { applyCommand } from '@/lib/poker/engine';
import { assertGameState, totalChipsInPlay, totalRecordedBuyIns } from '@/lib/poker/invariants';
import { asChipAmount } from '@/lib/poker/money';
import { act, makeHandPlayer, makeLobbyState, startGame } from '@/test/fixtures/poker-scenarios';

describe('hand lifecycle', () => {
  it('automatically runs out when no further betting is possible', () => {
    const state = makeLobbyState(2, { stacks: [25, 2_000] });
    const started = startGame(state);
    expect(started.phase).toBe('settled');
    expect(started.board).toHaveLength(5);
    expect(started.burnedCards).toHaveLength(3);
    expect(started.currentActorId).toBeNull();
    expect(totalChipsInPlay(started)).toBe(totalRecordedBuyIns(started));
  });

  it('awards every contribution to the final contender after folds', () => {
    let state = startGame(makeLobbyState(3));
    state = act(state, 'fold');
    state = act(state, 'fold');
    expect(state.phase).toBe('settled');
    expect(state.settlement).toMatchObject({ reason: 'fold', winnerIds: ['p2'] });
    expect(totalChipsInPlay(state)).toBe(totalRecordedBuyIns(state));
  });

  it('admits a waiting player only on the next hand', () => {
    let state = startGame(makeLobbyState(2));
    const waiting = makeHandPlayer('late', 2, 2_000, { status: 'waiting_next_hand' });
    state.players.push(waiting);
    state = act(state, 'fold');
    const result = applyCommand(state, {
      type: 'NEXT_HAND', commandId: 'next', expectedVersion: state.stateVersion,
    }, { nowIso: '2026-09-04T14:00:00.000Z', shuffledDeck: createDeck().reverse() });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.state.players.find((player) => player.id === waiting.id)?.status).not.toBe('waiting_next_hand');
  });

  it('allows rebuys between hands but never during a hand', () => {
    const lobby = makeLobbyState(2);
    const lobbyResult = applyCommand(lobby, {
      type: 'REBUY', commandId: 'rebuy-lobby', expectedVersion: 0, playerId: 'p0',
    }, { nowIso: '2026-09-04T14:10:00.000Z' });
    expect(lobbyResult.ok).toBe(true);
    if (lobbyResult.ok) {
      expect(lobbyResult.state.players.find((player) => player.id === 'p0')).toMatchObject({
        stack: 4_000,
        totalBuyIn: 4_000,
        buyIns: 2,
      });
    }

    const active = startGame(makeLobbyState(2));
    const snapshot = structuredClone(active);
    const activeResult = applyCommand(active, {
      type: 'REBUY', commandId: 'rebuy-active', expectedVersion: active.stateVersion, playerId: 'p0',
    }, { nowIso: '2026-09-04T14:10:00.000Z' });
    expect(activeResult).toMatchObject({ ok: false, error: { code: 'REBUY_NOT_ALLOWED' } });
    expect(activeResult.state).toBe(active);
    expect(active).toEqual(snapshot);
  });

  it('preserves integer chips and invariants after every accepted command', () => {
    let state = startGame(makeLobbyState(6));
    while (state.phase !== 'settled') {
      state = act(state, state.currentActorId === 'p3' ? 'fold' : state.currentBet > (state.players.find((p) => p.id === state.currentActorId)?.streetContribution ?? 0) ? 'call' : 'check');
      expect(() => assertGameState(state)).not.toThrow();
      for (const player of state.players) {
        expect(Number.isInteger(player.stack)).toBe(true);
        expect(player.stack).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('pauses when fewer than two funded eligible players remain', () => {
    const state = makeLobbyState(2);
    state.players[1].stack = asChipAmount(0);
    state.players[1].totalBuyIn = asChipAmount(0);
    const result = applyCommand(state, {
      type: 'START_HAND', commandId: 'cannot-start', expectedVersion: 0,
    }, { nowIso: '2026-09-04T14:20:00.000Z', shuffledDeck: createDeck() });
    expect(result).toMatchObject({ ok: false, error: { code: 'INSUFFICIENT_PLAYERS' } });
    expect(result.state).toBe(state);
  });
});
