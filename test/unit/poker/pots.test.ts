import { describe, expect, it } from 'vitest';
import { asChipAmount } from '@/lib/poker/money';
import { buildPots, settlePots, splitPot } from '@/lib/poker/pots';
import type { Card, HandPlayer } from '@/lib/poker/types';

function player(id: string, seat: number, contribution: number, overrides: Partial<HandPlayer> = {}): HandPlayer {
  return {
    id,
    name: id,
    seat,
    stack: asChipAmount(0),
    buyIns: 1,
    totalBuyIn: asChipAmount(100),
    status: 'all_in',
    ready: true,
    connected: true,
    lastSeenAt: null,
    holeCards: [{ rank: '2', suit: 's' }, { rank: '3', suit: 's' }],
    streetContribution: asChipAmount(0),
    handContribution: asChipAmount(contribution),
    lastActedBet: null,
    ...overrides,
  };
}

describe('pot construction and settlement', () => {
  it('builds the 20/50/50 main and side pots independently', () => {
    const pots = buildPots([player('short', 0, 20), player('second', 1, 50), player('third', 2, 50)]);
    expect(pots).toEqual([
      expect.objectContaining({ label: 'Main pot', amount: 60, contributionCap: 20 }),
      expect.objectContaining({ label: 'Side pot 1', amount: 60, contributionCap: 50 }),
    ]);
  });

  it('keeps folded contributions while excluding the folded player from winning', () => {
    const pots = buildPots([
      player('folded', 0, 50, { status: 'folded' }),
      player('live', 1, 50),
      player('short', 2, 20),
    ]);
    expect(pots[0]).toMatchObject({ amount: 60, contributorIds: ['folded', 'live', 'short'] });
    expect(pots[0].eligiblePlayerIds).not.toContain('folded');
    expect(pots[1]).toMatchObject({ amount: 60, contributorIds: ['folded', 'live'] });
    expect(pots[1].eligiblePlayerIds).toEqual(['live']);
  });

  it('awards odd cents clockwise beginning left of the button', () => {
    const players = [player('seat0', 0, 67), player('seat2', 2, 67), player('seat4', 4, 67)];
    const [pot] = buildPots(players);
    const award = splitPot(pot, players.map(({ id }) => id), players, 0);
    expect(award.amount).toBe(201);
    expect(award.shares).toEqual({ seat2: 67, seat4: 67, seat0: 67 });

    const twoWay = splitPot({ ...pot, amount: asChipAmount(201) }, ['seat0', 'seat2'], players, 0);
    expect(twoWay.shares).toEqual({ seat2: 101, seat0: 100 });
    expect(twoWay.oddChipRecipientIds).toEqual(['seat2']);
  });

  it('settles a short-stack main winner and a different side-pot winner', () => {
    const board: Card[] = [
      { rank: '2', suit: 'c' }, { rank: '3', suit: 'd' }, { rank: '7', suit: 'h' },
      { rank: '8', suit: 's' }, { rank: '9', suit: 'c' },
    ];
    const players = [
      player('short', 0, 20, { holeCards: [{ rank: 'A', suit: 's' }, { rank: 'A', suit: 'd' }] }),
      player('second', 1, 50, { holeCards: [{ rank: 'K', suit: 's' }, { rank: 'K', suit: 'd' }] }),
      player('third', 2, 50, { holeCards: [{ rank: 'Q', suit: 's' }, { rank: 'Q', suit: 'd' }] }),
    ];
    const awards = settlePots(buildPots(players), players, board, 2);
    expect(awards).toHaveLength(2);
    expect(awards[0]).toMatchObject({ amount: 60, winnerIds: ['short'], shares: { short: 60 } });
    expect(awards[1]).toMatchObject({ amount: 60, winnerIds: ['second'], shares: { second: 60 } });
  });
});
