import { describe, expect, it } from 'vitest';
import {
  assertUniqueCards,
  burnAndDeal,
  cardKey,
  createDeck,
  dealHoleCards,
  shuffleDeck,
} from '@/lib/poker/deck';

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return (upperExclusive: number) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state % upperExclusive;
  };
}

describe('deck and dealing', () => {
  it('builds all 52 unique rank/suit pairs', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map(cardKey))).toHaveLength(52);
    for (const rank of ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A']) {
      expect(deck.filter((card) => card.rank === rank)).toHaveLength(4);
    }
    for (const suit of ['s', 'h', 'd', 'c']) {
      expect(deck.filter((card) => card.suit === suit)).toHaveLength(13);
    }
    expect(() => assertUniqueCards(deck)).not.toThrow();
  });

  it('can deal every physical card exactly once', () => {
    const playerIds = Array.from({ length: 26 }, (_, index) => `p${index}`);
    const dealt = dealHoleCards(createDeck(), playerIds);
    const dealtCards = Object.values(dealt.holeCards).flat();

    expect(dealtCards).toHaveLength(52);
    expect(new Set(dealtCards.map(cardKey))).toHaveLength(52);
    expect(dealt.nextIndex).toBe(52);
  });

  it('shuffles deterministically with an injected source', () => {
    const first = shuffleDeck(createDeck(), seededRandom(42)).map(cardKey);
    const second = shuffleDeck(createDeck(), seededRandom(42)).map(cardKey);
    expect(first).toEqual(second);
    expect(first).not.toEqual(createDeck().map(cardKey));
  });

  it('deals one card clockwise for two rounds', () => {
    const deck = createDeck();
    const dealt = dealHoleCards(deck, ['left', 'middle', 'right']);
    expect(dealt.holeCards.left.map(cardKey)).toEqual([cardKey(deck[0]), cardKey(deck[3])]);
    expect(dealt.holeCards.middle.map(cardKey)).toEqual([cardKey(deck[1]), cardKey(deck[4])]);
    expect(dealt.holeCards.right.map(cardKey)).toEqual([cardKey(deck[2]), cardKey(deck[5])]);
    expect(dealt.nextIndex).toBe(6);
  });

  it('burns before flop, turn, and river', () => {
    const deck = createDeck();
    const flop = burnAndDeal(deck, 0, 3);
    const turn = burnAndDeal(deck, flop.nextIndex, 1);
    const river = burnAndDeal(deck, turn.nextIndex, 1);
    expect([flop.burned, turn.burned, river.burned].map(cardKey)).toEqual([
      cardKey(deck[0]), cardKey(deck[4]), cardKey(deck[6]),
    ]);
    expect([...flop.dealt, ...turn.dealt, ...river.dealt].map(cardKey)).toEqual([
      cardKey(deck[1]), cardKey(deck[2]), cardKey(deck[3]), cardKey(deck[5]), cardKey(deck[7]),
    ]);
    expect(river.nextIndex).toBe(8);
  });

  it('runs 10,000 seeded shuffle/deal permutations without duplicates', () => {
    const originalKeys = [...createDeck().map(cardKey)].sort();
    for (let seed = 0; seed < 10_000; seed += 1) {
      const shuffled = shuffleDeck(createDeck(), seededRandom(seed));
      expect([...shuffled.map(cardKey)].sort()).toEqual(originalKeys);
      const dealt = dealHoleCards(shuffled, ['a', 'b', 'c', 'd', 'e', 'f']);
      const visible = Object.values(dealt.holeCards).flat();
      expect(() => assertUniqueCards(visible)).not.toThrow();
    }
  });

  it('rejects malformed random output and duplicate cards', () => {
    expect(() => shuffleDeck(createDeck(), () => -1)).toThrow();
    expect(() => assertUniqueCards([createDeck()[0], createDeck()[0]])).toThrow(/duplicate/i);
  });
});
