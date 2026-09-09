import { describe, expect, it } from 'vitest';
import { applyCommand } from '@/lib/poker/engine';
import { asChipAmount } from '@/lib/poker/money';
import { getLegalActions } from '@/lib/poker/rules';
import { act, makeLobbyState, startGame } from '@/test/fixtures/poker-scenarios';

describe('betting legality', () => {
  it('requires a call or fold when chips are owed', () => {
    const state = startGame(makeLobbyState(3));
    const legal = getLegalActions(state, state.currentActorId!);
    expect(legal.amountOwed).toBe(50);
    expect(legal.check.enabled).toBe(false);
    expect(legal.callAmount).toBe(50);
    expect(legal.call.enabled).toBe(true);
  });

  it('publishes exact minimum and maximum raise-to totals', () => {
    const state = startGame(makeLobbyState(3));
    const legal = getLegalActions(state, state.currentActorId!);
    expect(legal.raise).toMatchObject({ enabled: true, minTotal: 100, maxTotal: 2_000 });
  });

  it('supports a stack-limited all-in call', () => {
    let state = startGame(makeLobbyState(3, { stacks: [30, 2_000, 2_000] }));
    expect(state.currentActorId).toBe('p0');
    const legal = getLegalActions(state, 'p0');
    expect(legal.callAmount).toBe(30);
    state = act(state, 'call');
    expect(state.players.find((player) => player.id === 'p0')).toMatchObject({ stack: 0, status: 'all_in' });
  });

  it('does not reopen raising after one short all-in', () => {
    const state = startGame(makeLobbyState(3));
    const actor = state.players.find((player) => player.id === state.currentActorId)!;
    actor.streetContribution = asChipAmount(100);
    actor.handContribution = asChipAmount(100);
    actor.stack = asChipAmount(1_900);
    actor.lastActedBet = asChipAmount(100);
    state.currentBet = asChipAmount(150);
    state.lastFullRaiseSize = asChipAmount(100);
    const legal = getLegalActions(state, actor.id);
    expect(legal.raise.enabled).toBe(false);
    expect(legal.raise.reason).toMatch(/not reopened/i);
  });

  it('reopens raising after cumulative short all-ins reach a full raise', () => {
    const state = startGame(makeLobbyState(3));
    const actor = state.players.find((player) => player.id === state.currentActorId)!;
    actor.streetContribution = asChipAmount(100);
    actor.handContribution = asChipAmount(100);
    actor.stack = asChipAmount(1_900);
    actor.lastActedBet = asChipAmount(100);
    state.currentBet = asChipAmount(200);
    state.lastFullRaiseSize = asChipAmount(100);
    const legal = getLegalActions(state, actor.id);
    expect(legal.raise).toMatchObject({ enabled: true, minTotal: 300 });
  });

  it('accepts an all-in opening bet below the big blind', () => {
    let state = startGame(makeLobbyState(2));
    state = act(state, 'call');
    state = act(state, 'check');
    const actor = state.players.find((player) => player.id === state.currentActorId)!;
    actor.stack = asChipAmount(25);
    actor.totalBuyIn = asChipAmount(actor.handContribution + actor.stack);
    const result = applyCommand(state, {
      type: 'PLAYER_ACTION', commandId: 'short-open', expectedVersion: state.stateVersion,
      handNumber: state.handNumber, playerId: actor.id, action: 'all_in',
    }, { nowIso: '2026-09-04T12:10:00.000Z' });
    expect(result.ok).toBe(true);
  });
});
