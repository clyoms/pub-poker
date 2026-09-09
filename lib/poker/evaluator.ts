import { Hand } from 'pokersolver';
import { assertUniqueCards, cardKey } from './deck';
import type { Card, EvaluatedWinner } from './types';

export interface ShowdownPlayer {
  id: string;
  holeCards: Card[];
}

export function evaluateShowdown(players: readonly ShowdownPlayer[], board: readonly Card[]): EvaluatedWinner[] {
  if (players.length === 0) throw new Error('Showdown requires at least one player');
  if (board.length !== 5) throw new Error('Showdown requires five board cards');
  if (players.some((player) => player.holeCards.length !== 2)) throw new Error('Every player must have two hole cards');
  assertUniqueCards([...board, ...players.flatMap((player) => player.holeCards)], 'showdown');

  const solved = players.map((player) => ({
    playerId: player.id,
    hand: Hand.solve([...player.holeCards, ...board].map(cardKey)),
  }));
  const winners = Hand.winners(solved.map(({ hand }) => hand));
  return solved
    .filter(({ hand }) => winners.includes(hand))
    .map(({ playerId, hand }) => ({ playerId, description: hand.descr }));
}
