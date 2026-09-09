'use client';

import { useEffect, useRef, useState } from 'react';
import { formatMoney } from '@/lib/poker/money';
import type { GameState } from '@/lib/poker/types';
import PotAwardSequence from '@/components/PotAwardSequence';

interface Props {
  state: GameState;
  /** Seconds before the panel closes itself. Null keeps it up until dismissed. */
  countdownSeconds?: number | null;
  onDismiss?: () => void;
}

/**
 * The result of the hand, held on screen until it is dismissed.
 *
 * It reads the committed settlement, so a refresh mid-celebration restores the
 * same winners, the same shares and the same odd cent. The old version cleared
 * itself from local state and the most important moment of the game vanished
 * with it.
 */
export default function WinnerAnnouncement({ state, countdownSeconds = 12, onDismiss }: Props) {
  const settlement = state.settlement;
  const [remaining, setRemaining] = useState<number | null>(countdownSeconds);
  const dismissed = useRef(false);

  // No reset effect lives here on purpose. Callers pass the settlement time as
  // the React key, so a new hand mounts a fresh panel with a fresh countdown
  // rather than one that has to notice the props underneath it changed.
  useEffect(() => {
    if (remaining === null) return;
    if (remaining <= 0) {
      if (!dismissed.current) {
        dismissed.current = true;
        onDismiss?.();
      }
      return;
    }
    const timer = window.setTimeout(() => setRemaining((value) => (value === null ? null : value - 1)), 1_000);
    return () => window.clearTimeout(timer);
  }, [onDismiss, remaining]);

  if (!settlement) return null;

  const nameOf = (id: string) => state.players.find((player) => player.id === id)?.name ?? id;
  const winners = settlement.winnerIds;
  const heading = settlement.reason === 'fold'
    ? `${winners.map(nameOf).join(', ')} wins, everybody else folded`
    : winners.length > 1
      ? `Split pot: ${winners.map(nameOf).join(' and ')}`
      : `${winners.map(nameOf).join('')} wins the hand`;

  return (
    <section
      aria-label="Hand result"
      aria-live="polite"
      data-settlement={settlement.settledAt}
      className="flex flex-col gap-3 rounded-2xl border border-green-700 bg-gray-900 p-4"
    >
      <p className="text-center text-base font-bold text-green-200">{heading}</p>

      <PotAwardSequence state={state} settlement={settlement} />

      <div>
        <p className="mb-1 text-[10px] uppercase tracking-widest text-gray-400">Stacks after the hand</p>
        <ul className="flex flex-col gap-0.5 text-xs text-gray-300">
          {[...state.players].sort((left, right) => left.seat - right.seat).map((player) => (
            <li key={player.id} data-final-stack={player.id} className="flex justify-between gap-2">
              <span className="truncate">{player.name}</span>
              <span className="font-mono text-green-300">{formatMoney(player.stack)}</span>
            </li>
          ))}
        </ul>
      </div>

      <button
        type="button"
        onClick={() => {
          dismissed.current = true;
          setRemaining(null);
          onDismiss?.();
        }}
        className="rounded-xl bg-gray-700 py-2 text-sm font-semibold text-gray-100"
      >
        {remaining === null ? 'Dismiss' : `Dismiss (${remaining})`}
      </button>
    </section>
  );
}
