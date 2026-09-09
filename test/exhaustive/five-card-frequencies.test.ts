import { Hand } from 'pokersolver';
import { describe, expect, it } from 'vitest';
import { cardKey, createDeck } from '@/lib/poker/deck';

describe('exhaustive five-card evaluator frequencies', () => {
  it('matches all 2,598,960 canonical category outcomes', () => {
    const deck = createDeck().map(cardKey);
    const counts: Record<string, number> = {};
    let combinations = 0;
    for (let a = 0; a < 48; a += 1) {
      for (let b = a + 1; b < 49; b += 1) {
        for (let c = b + 1; c < 50; c += 1) {
          for (let d = c + 1; d < 51; d += 1) {
            for (let e = d + 1; e < 52; e += 1) {
              const name = Hand.solve([deck[a], deck[b], deck[c], deck[d], deck[e]]).name;
              counts[name] = (counts[name] ?? 0) + 1;
              combinations += 1;
            }
          }
        }
      }
    }
    expect(combinations).toBe(2_598_960);
    expect(counts).toEqual({
      'Straight Flush': 40,
      'Four of a Kind': 624,
      'Full House': 3_744,
      Flush: 5_108,
      Straight: 10_200,
      'Three of a Kind': 54_912,
      'Two Pair': 123_552,
      Pair: 1_098_240,
      'High Card': 1_302_540,
    });
  }, 600_000);
});
