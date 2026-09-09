'use client';

import { isContender } from '@/lib/poker/rules';
import type { GameState, HandPlayer } from '@/lib/poker/types';
import CommunityCards from '@/components/CommunityCards';
import HoleCards from '@/components/HoleCards';

interface Props {
  state: GameState;
}

/**
 * Who shows, and in what order.
 *
 * At an all-in showdown every contender's cards are exposed automatically, so
 * nobody has to tap anything and nobody can stall the table. The order is the
 * one the engine recorded at settlement: the last aggressor first, otherwise
 * clockwise from the first contender left of the button.
 */
export function revealOrderFor(state: GameState): HandPlayer[] {
  const byId = new Map(state.players.map((player) => [player.id, player]));
  // A settled hand has already decided this. An empty order means the hand
  // ended on a fold, and nothing is exposed then, so the fallback below must
  // not quietly start showing cards.
  if (state.settlement) {
    return state.settlement.revealOrder
      .map((id) => byId.get(id))
      .filter((player): player is HandPlayer => Boolean(player));
  }
  const contenders = state.players.filter(isContender);
  const aggressor = state.finalStreetAggressorId
    ? contenders.find((player) => player.id === state.finalStreetAggressorId)
    : undefined;
  const from = aggressor ? (aggressor.seat + 5) % 6 : state.buttonSeat ?? 0;
  const distance = (seat: number) => (seat - from + 6) % 6 || 6;
  return [...contenders].sort((left, right) => distance(left.seat) - distance(right.seat));
}

export default function ShowdownReveal({ state }: Props) {
  const order = revealOrderFor(state);
  if (order.length === 0) return null;

  return (
    <section aria-label="Showdown" className="flex flex-col gap-3 rounded-2xl border border-yellow-700 bg-gray-900 p-4">
      <p className="text-center text-sm font-bold text-yellow-300">Showdown</p>
      <CommunityCards cards={state.board} phase="showdown" />
      <ol aria-label="Reveal order" className="flex flex-col gap-2">
        {order.map((player, index) => (
          <li
            key={player.id}
            data-reveal-position={index}
            data-player={player.id}
            className="flex items-center justify-between gap-3 rounded-xl bg-gray-800 px-3 py-2"
          >
            <span className="min-w-0 flex-1 truncate text-sm text-gray-100">
              <span className="mr-2 text-xs text-gray-400">{index + 1}</span>
              {player.name}
            </span>
            <HoleCards cards={player.holeCards} revealed size="sm" label={player.name} />
          </li>
        ))}
      </ol>
    </section>
  );
}
