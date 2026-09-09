'use client';

import { useEffect, useState } from 'react';
import { PRESENCE_GRACE_MS } from '@/lib/session/presence';
import type { GameState, HandPlayer } from '@/lib/poker/types';

interface Props {
  state: GameState;
  /** The viewer's own player, or null when their seat is gone. */
  me: HandPlayer | null;
  onRejoin?: () => void;
}

function secondsLeft(lastSeenAt: string | null, nowMs: number): number | null {
  if (!lastSeenAt) return null;
  const remaining = PRESENCE_GRACE_MS - (nowMs - Date.parse(lastSeenAt));
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

/**
 * Says what happens next when somebody drops.
 *
 * A disconnected player keeps their seat and their chips for the grace window.
 * Nothing is deleted, so this reports a countdown rather than a loss. The old
 * page tried a destructive delete on tab close instead.
 */
export default function ReconnectState({ state, me, onRejoin }: Props) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  if (!me) {
    return (
      <div role="status" className="mb-3 rounded-2xl border border-amber-800 bg-amber-950/60 p-4 text-center">
        <p className="text-sm font-semibold text-amber-200">Your seat is no longer at this table</p>
        <p className="mt-1 text-xs text-amber-100/80">Nothing was lost. You can take a free seat if registration is open.</p>
        {onRejoin && (
          <button
            type="button"
            onClick={onRejoin}
            className="mt-3 rounded-xl bg-amber-800 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700"
          >
            Rejoin the game
          </button>
        )}
      </div>
    );
  }

  const actor = state.currentActorId
    ? state.players.find((player) => player.id === state.currentActorId) ?? null
    : null;
  if (!actor || actor.connected || actor.id === me.id) return null;

  const left = secondsLeft(actor.lastSeenAt, now);
  if (left === null) return null;

  return (
    <div role="status" aria-live="polite" className="mb-3 rounded-xl border border-gray-700 bg-gray-800 px-3 py-2 text-center text-xs text-gray-300">
      {left > 0
        ? `${actor.name} dropped out. The table waits ${left}s, then acts for them.`
        : `${actor.name} ran out of time. The table is acting for them now.`}
    </div>
  );
}
