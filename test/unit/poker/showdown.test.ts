import { describe, expect, it } from 'vitest';
import { totalChipsInPlay, totalRecordedBuyIns } from '@/lib/poker/invariants';
import { act, makeLobbyState, startGame } from '@/test/fixtures/poker-scenarios';

describe('showdown settlement', () => {
  it('runs a two-player all-in through all streets and records committed awards', () => {
    let state = startGame(makeLobbyState(2));
    state = act(state, 'all_in');
    state = act(state, 'call');
    expect(state.phase).toBe('settled');
    expect(state.board).toHaveLength(5);
    expect(state.settlement?.reason).toBe('showdown');
    expect(state.settlement?.awards.reduce((sum, award) => sum + award.amount, 0)).toBe(4_000);
    expect(state.actionHistory.filter((event) => event.type === 'pot_awarded').length).toBeGreaterThan(0);
    expect(totalChipsInPlay(state)).toBe(totalRecordedBuyIns(state));
  });

  it('keeps the settled board and result available for refresh restoration', () => {
    let state = startGame(makeLobbyState(2));
    state = act(state, 'fold');
    const serialized = JSON.parse(JSON.stringify(state));
    expect(serialized.phase).toBe('settled');
    expect(serialized.settlement).toEqual(state.settlement);
    expect(serialized.handHistory).toHaveLength(1);
  });
});
