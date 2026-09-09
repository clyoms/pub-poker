'use client';

import { useEffect, useState } from 'react';
import type { GameState } from '@/lib/poker/types';

export interface TurnTimer {
  /** Whole seconds left, or null when this table has no turn clock. */
  secondsRemaining: number | null;
  /** The share of the allowance still left, 0 to 1, for the visible bar. */
  fraction: number;
  expired: boolean;
}

/**
 * The countdown to the committed turn deadline.
 *
 * The deadline is in the game state, put there by the engine from the command
 * timestamp, so every device counts to the same instant and a refresh does not
 * hand the current player a fresh minute.
 */
export function useTurnTimer(state: GameState | null, nowFn: () => number = Date.now): TurnTimer {
  const deadline = state?.turnDeadlineAt ?? null;
  const allowance = state?.settings.turnTimerSeconds ?? null;
  const [now, setNow] = useState<number>(() => nowFn());

  useEffect(() => {
    if (!deadline) return;
    const timer = window.setInterval(() => setNow(nowFn()), 1_000);
    return () => window.clearInterval(timer);
  }, [deadline, nowFn]);

  if (!deadline || allowance === null) {
    return { secondsRemaining: null, fraction: 1, expired: false };
  }
  const millisecondsLeft = Date.parse(deadline) - now;
  const secondsRemaining = Math.max(0, Math.ceil(millisecondsLeft / 1_000));
  return {
    secondsRemaining,
    fraction: Math.max(0, Math.min(1, millisecondsLeft / (allowance * 1_000))),
    expired: millisecondsLeft <= 0,
  };
}
