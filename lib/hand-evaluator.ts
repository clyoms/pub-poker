import { Hand } from 'pokersolver';
import { Card } from '@/types';
import { cardToString } from './deck';

export interface EvaluationResult {
  winnerIds: string[];
  handName: string;
}

export function evaluateHands(
  players: { id: string; holeCards: Card[] }[],
  communityCards: Card[]
): EvaluationResult {
  const community = communityCards.map(cardToString);

  const solved = players.map((p) => ({
    id: p.id,
    hand: Hand.solve([...p.holeCards.map(cardToString), ...community]),
  }));

  const winners = Hand.winners(solved.map((s) => s.hand));

  const winnerIds = solved
    .filter((s) => winners.includes(s.hand))
    .map((s) => s.id);

  const handName = winners[0]?.descr ?? 'Unknown';

  return { winnerIds, handName };
}
