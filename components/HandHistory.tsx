'use client';

import { formatMoney } from '@/lib/poker/money';
import type { GameState } from '@/lib/poker/types';
import { CardFace } from '@/components/CommunityCards';

interface Props {
  state: GameState;
}

/**
 * Every hand already played, newest first.
 *
 * Each row is the stored summary, not a replay, so the board, the pots and the
 * winners are the same ones the table committed at the time.
 */
export default function HandHistory({ state }: Props) {
  const nameOf = (id: string) => state.players.find((player) => player.id === id)?.name ?? id;
  const hands = [...state.handHistory].reverse();

  if (hands.length === 0) {
    return <p className="text-sm text-gray-400">No hands have finished yet.</p>;
  }

  return (
    <ul aria-label="Hand history" data-hand-list className="flex flex-col gap-2">
      {hands.map((hand) => (
        <li key={hand.handNumber} data-hand-summary={hand.handNumber} className="rounded-xl border border-gray-700 bg-gray-800/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-gray-200">Hand {hand.handNumber}</p>
            <p className="text-[11px] text-gray-400">
              {hand.settlement.reason === 'fold' ? 'Won without a showdown' : 'Showdown'}
            </p>
          </div>

          {hand.board.length > 0 && (
            <div className="mt-2 flex gap-1">
              {hand.board.map((card, index) => <CardFace key={index} card={card} size="sm" />)}
            </div>
          )}

          <ul className="mt-2 flex flex-col gap-0.5 text-[11px] text-gray-300">
            {hand.settlement.awards.map((award) => (
              <li key={award.potId}>
                {award.label} <span className="font-mono text-yellow-200">{formatMoney(award.amount)}</span>
                {' to '}
                {award.winnerIds.map(nameOf).join(', ')}
                {award.oddChipRecipientIds.length > 0
                  ? ` (odd cent to ${award.oddChipRecipientIds.map(nameOf).join(', ')})`
                  : ''}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
