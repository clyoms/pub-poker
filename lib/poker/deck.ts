import type { Card, Rank, Suit } from './types';

export const RANKS: readonly Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
export const SUITS: readonly Suit[] = ['s', 'h', 'd', 'c'];

export type RandomIntegerSource = (upperExclusive: number) => number;

export function cardKey(card: Card): string {
  return `${card.rank}${card.suit}`;
}

export function createDeck(): Card[] {
  return SUITS.flatMap((suit) => RANKS.map((rank) => ({ rank, suit })));
}

export function assertUniqueCards(cards: readonly Card[], label = 'cards'): void {
  const allowedRanks = new Set<Rank>(RANKS);
  const allowedSuits = new Set<Suit>(SUITS);
  const keys = new Set<string>();
  for (const card of cards) {
    if (!card || !allowedRanks.has(card.rank) || !allowedSuits.has(card.suit)) {
      throw new Error(`${label} contains a malformed card`);
    }
    const key = cardKey(card);
    if (keys.has(key)) throw new Error(`${label} contains duplicate card ${key}`);
    keys.add(key);
  }
}

export function secureRandomInteger(upperExclusive: number): number {
  if (!Number.isSafeInteger(upperExclusive) || upperExclusive <= 0) {
    throw new Error('upperExclusive must be a positive integer');
  }
  const range = 0x1_0000_0000;
  const limit = range - (range % upperExclusive);
  const buffer = new Uint32Array(1);
  let value = range;
  while (value >= limit) {
    crypto.getRandomValues(buffer);
    value = buffer[0];
  }
  return value % upperExclusive;
}

/**
 * A repeatable integer source, for tests only.
 *
 * A 32-bit linear congruential generator: not fit for a real shuffle, which is
 * exactly why it is never reachable in production. It exists so an end-to-end
 * run can replay the same hand three times and compare the results.
 */
export function seededRandomInteger(seed: number): RandomIntegerSource {
  let state = (seed >>> 0) || 1;
  return (upperExclusive: number) => {
    if (!Number.isSafeInteger(upperExclusive) || upperExclusive <= 0) {
      throw new Error('upperExclusive must be a positive integer');
    }
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state % upperExclusive;
  };
}

/**
 * The shuffle the running app uses.
 *
 * Production always takes `crypto.getRandomValues`. A seeded shuffle is
 * possible only when the build sets NEXT_PUBLIC_POKER_TEST_MODE to 1 and the
 * page itself carries a seed, which is how the end-to-end suite replays a
 * hand. Neither condition can be met by a deployed build.
 */
export function shuffledDeckForPlay(): Card[] {
  const seeded = process.env.NEXT_PUBLIC_POKER_TEST_MODE === '1' && typeof window !== 'undefined'
    ? (window as { __pokerSeed?: number }).__pokerSeed
    : undefined;
  return shuffleDeck(
    createDeck(),
    typeof seeded === 'number' ? seededRandomInteger(seeded) : secureRandomInteger,
  );
}

export function shuffleDeck(deck: readonly Card[], randomInteger: RandomIntegerSource): Card[] {
  assertUniqueCards(deck, 'deck');
  const shuffled = deck.map((card) => ({ ...card }));
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInteger(index + 1);
    if (!Number.isSafeInteger(swapIndex) || swapIndex < 0 || swapIndex > index) {
      throw new Error(`Random source returned ${swapIndex} outside [0, ${index}]`);
    }
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

export function dealHoleCards(
  deck: readonly Card[],
  playerIdsInDealOrder: readonly string[],
  startIndex = 0,
): { holeCards: Record<string, Card[]>; nextIndex: number } {
  const required = playerIdsInDealOrder.length * 2;
  if (startIndex < 0 || startIndex + required > deck.length) throw new Error('Deck does not contain enough hole cards');
  const holeCards = Object.fromEntries(playerIdsInDealOrder.map((id) => [id, [] as Card[]]));
  let nextIndex = startIndex;
  for (let round = 0; round < 2; round += 1) {
    for (const id of playerIdsInDealOrder) holeCards[id].push({ ...deck[nextIndex++] });
  }
  assertUniqueCards(Object.values(holeCards).flat(), 'hole cards');
  return { holeCards, nextIndex };
}

export function burnAndDeal(
  deck: readonly Card[],
  startIndex: number,
  count: 1 | 3,
): { burned: Card; dealt: Card[]; nextIndex: number } {
  if (startIndex < 0 || startIndex + count >= deck.length) throw new Error('Deck does not contain enough board cards');
  const burned = { ...deck[startIndex] };
  const dealt = deck.slice(startIndex + 1, startIndex + 1 + count).map((card) => ({ ...card }));
  return { burned, dealt, nextIndex: startIndex + count + 1 };
}
