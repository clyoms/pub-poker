import { describe, expect, it } from 'vitest';
import { getLegalActions } from '@/lib/poker/rules';
import { act, makeLobbyState, startGame } from '@/test/fixtures/poker-scenarios';

describe('button, blinds, and action order', () => {
  it('uses the button as small blind heads-up and acts button first preflop', () => {
    const state = startGame(makeLobbyState(2));
    expect(state).toMatchObject({
      buttonSeat: 0,
      smallBlindSeat: 0,
      bigBlindSeat: 1,
      currentActorId: 'p0',
    });
  });

  it('uses left-of-button blinds and left-of-big-blind action at 3–6 players', () => {
    for (const count of [3, 4, 5, 6]) {
      const state = startGame(makeLobbyState(count), `start-${count}`);
      expect(state.buttonSeat).toBe(0);
      expect(state.smallBlindSeat).toBe(1);
      expect(state.bigBlindSeat).toBe(2);
      expect(state.currentActorId).toBe(count === 3 ? 'p0' : 'p3');
    }
  });

  it('handles sparse seats and rotates the button clockwise', () => {
    const first = startGame(makeLobbyState(3, { seats: [0, 3, 5] }));
    expect(first).toMatchObject({ buttonSeat: 0, smallBlindSeat: 3, bigBlindSeat: 5, currentActorId: 'p0' });
    let completed = first;
    while (completed.phase !== 'settled') {
      const legal = getLegalActions(completed, completed.currentActorId!);
      completed = act(completed, legal.call.enabled ? 'call' : 'check');
    }
    const next = startGame(completed, 'next-hand');
    expect(next.buttonSeat).toBe(3);
  });

  it('retains the big blind check/raise option after all callers match', () => {
    let state = startGame(makeLobbyState(2));
    state = act(state, 'call');
    expect(state.currentActorId).toBe('p1');
    const legal = getLegalActions(state, 'p1');
    expect(legal.check.enabled).toBe(true);
    expect(legal.raise.enabled).toBe(true);
  });

  it.each([2, 3, 4, 5, 6])('requires exactly 4N actions for a %i-player checkdown', (count) => {
    let state = startGame(makeLobbyState(count), `checkdown-${count}`);
    let actionCount = 0;
    while (state.phase !== 'settled') {
      expect(state.currentActorId).not.toBeNull();
      const legal = getLegalActions(state, state.currentActorId!);
      state = act(state, legal.call.enabled ? 'call' : 'check');
      actionCount += 1;
      expect(actionCount).toBeLessThanOrEqual(4 * count);
    }
    expect(actionCount).toBe(4 * count);
  });
});
