import { asChipAmount } from './money';
import { evaluateShowdown } from './evaluator';
import type { Card, HandPlayer, Pot, PotAward } from './types';

function clockwiseWinnerOrder(winnerIds: readonly string[], players: readonly HandPlayer[], buttonSeat: number): string[] {
  const winners = players.filter((player) => winnerIds.includes(player.id));
  return [...winners]
    .sort((left, right) => {
      const leftDistance = (left.seat - buttonSeat + 6) % 6 || 6;
      const rightDistance = (right.seat - buttonSeat + 6) % 6 || 6;
      return leftDistance - rightDistance;
    })
    .map((player) => player.id);
}

export function buildPots(players: readonly HandPlayer[]): Pot[] {
  const positive = players.filter((player) => player.handContribution > 0);
  const caps = [...new Set(positive.map((player) => player.handContribution))].sort((a, b) => a - b);
  let previousCap = 0;
  return caps.map((cap, index) => {
    const contributors = positive.filter((player) => player.handContribution >= cap);
    const eligible = contributors.filter((player) => player.status !== 'folded');
    const amount = asChipAmount((cap - previousCap) * contributors.length, `pot ${index + 1}`);
    previousCap = cap;
    return {
      id: `pot-${index}`,
      label: index === 0 ? 'Main pot' : `Side pot ${index}`,
      amount,
      contributionCap: asChipAmount(cap),
      contributorIds: contributors.map((player) => player.id),
      eligiblePlayerIds: eligible.map((player) => player.id),
    };
  });
}

export function splitPot(
  pot: Pot,
  winnerIds: readonly string[],
  players: readonly HandPlayer[],
  buttonSeat: number,
  descriptions: Record<string, string> = {},
): PotAward {
  if (winnerIds.length === 0) throw new Error(`${pot.label} has no winner`);
  const ordered = clockwiseWinnerOrder(winnerIds, players, buttonSeat);
  const baseShare = Math.floor(pot.amount / ordered.length);
  const remainder = pot.amount % ordered.length;
  const shares: Record<string, ReturnType<typeof asChipAmount>> = {};
  const oddChipRecipientIds: string[] = [];
  ordered.forEach((id, index) => {
    const odd = index < remainder ? 1 : 0;
    shares[id] = asChipAmount(baseShare + odd);
    if (odd) oddChipRecipientIds.push(id);
  });
  return {
    potId: pot.id,
    label: pot.label,
    amount: pot.amount,
    winnerIds: ordered,
    shares,
    oddChipRecipientIds,
    handDescriptions: Object.fromEntries(ordered.map((id) => [id, descriptions[id] ?? 'Uncontested'])),
  };
}

export function settlePots(
  pots: readonly Pot[],
  players: readonly HandPlayer[],
  board: readonly Card[],
  buttonSeat: number,
): PotAward[] {
  return pots.map((pot) => {
    const eligible = players.filter((player) => pot.eligiblePlayerIds.includes(player.id));
    if (eligible.length === 0) throw new Error(`${pot.label} has no eligible player`);
    if (eligible.length === 1) return splitPot(pot, [eligible[0].id], players, buttonSeat);
    const winners = evaluateShowdown(
      eligible.map((player) => ({ id: player.id, holeCards: player.holeCards })),
      board,
    );
    return splitPot(
      pot,
      winners.map((winner) => winner.playerId),
      players,
      buttonSeat,
      Object.fromEntries(winners.map((winner) => [winner.playerId, winner.description])),
    );
  });
}
