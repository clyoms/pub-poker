'use client';

import { formatMoney } from '@/lib/poker/money';
import type { GameState, Settlement } from '@/lib/poker/types';

interface Props {
  state: GameState;
  settlement: Settlement;
}

/**
 * Each pot, in the order the engine committed it.
 *
 * The award list is read, never recalculated. A second payout worked out in
 * the browser is exactly the bug this replaces, so this component has no
 * arithmetic in it beyond adding up what it was given.
 */
export default function PotAwardSequence({ state, settlement }: Props) {
  const nameOf = (id: string) => state.players.find((player) => player.id === id)?.name ?? id;

  return (
    <ol aria-label="Pot awards" className="flex flex-col gap-2">
      {settlement.awards.map((award) => {
        const winners = award.winnerIds;
        const split = winners.length > 1;
        return (
          <li
            key={award.potId}
            data-award={award.potId}
            className="rounded-xl border border-green-800 bg-green-950/40 px-3 py-2 text-sm"
          >
            <p className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold text-green-200">{award.label}</span>
              <span data-award-amount className="font-mono text-green-100">{formatMoney(award.amount)}</span>
            </p>
            <p className="mt-1 text-xs text-green-100/80">
              {split ? 'Split between ' : 'Won by '}
              {winners.map(nameOf).join(', ')}
            </p>
            <ul className="mt-1 flex flex-col gap-0.5 text-[11px] text-green-100/70">
              {winners.map((winner) => (
                <li key={winner} data-share={winner}>
                  {nameOf(winner)}: <span className="font-mono">{formatMoney(award.shares[winner] ?? 0)}</span>
                  {settlement.reason === 'showdown' && award.handDescriptions[winner]
                    ? ` — ${award.handDescriptions[winner]}`
                    : ''}
                </li>
              ))}
            </ul>
            {award.oddChipRecipientIds.length > 0 && (
              <p data-odd-chip className="mt-1 text-[11px] text-yellow-200">
                Odd cent to {award.oddChipRecipientIds.map(nameOf).join(', ')}, first winner clockwise from the button.
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
