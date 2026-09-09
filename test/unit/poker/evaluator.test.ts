import { describe, expect, it } from 'vitest';
import { evaluateShowdown } from '@/lib/poker/evaluator';
import type { Card } from '@/lib/poker/types';

const board: Card[] = [
  { rank: '2', suit: 'c' }, { rank: '3', suit: 'd' }, { rank: '7', suit: 'h' },
  { rank: '8', suit: 's' }, { rank: '9', suit: 'c' },
];

describe('pokersolver adapter', () => {
  it('selects the best five-card result from seven cards', () => {
    const winners = evaluateShowdown([
      { id: 'aces', holeCards: [{ rank: 'A', suit: 's' }, { rank: 'A', suit: 'd' }] },
      { id: 'kings', holeCards: [{ rank: 'K', suit: 's' }, { rank: 'K', suit: 'd' }] },
    ], board);
    expect(winners.map((winner) => winner.playerId)).toEqual(['aces']);
    expect(winners[0].description).toMatch(/A/);
  });

  it('returns every tied winner when the board plays', () => {
    const straightBoard: Card[] = [
      { rank: '2', suit: 'c' }, { rank: '3', suit: 'd' }, { rank: '4', suit: 'h' },
      { rank: '5', suit: 's' }, { rank: '6', suit: 'c' },
    ];
    const winners = evaluateShowdown([
      { id: 'one', holeCards: [{ rank: 'A', suit: 's' }, { rank: 'K', suit: 's' }] },
      { id: 'two', holeCards: [{ rank: 'A', suit: 'h' }, { rank: 'K', suit: 'h' }] },
    ], straightBoard);
    expect(winners.map((winner) => winner.playerId)).toEqual(['one', 'two']);
  });

  it('rejects duplicate or malformed showdown cards', () => {
    expect(() => evaluateShowdown([
      { id: 'one', holeCards: [board[0], { rank: 'A', suit: 's' }] },
    ], board)).toThrow(/duplicate/i);
    expect(() => evaluateShowdown([], board)).toThrow();
    expect(() => evaluateShowdown([{ id: 'one', holeCards: [] }], board)).toThrow();
  });
});
