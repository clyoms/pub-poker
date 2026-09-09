'use client';

import { startBlockers } from '@/lib/poker/rules';
import type { GameState } from '@/lib/poker/types';
import HostControls, { type HostAction } from '@/components/HostControls';
import RoomShare from '@/components/RoomShare';
import RulesSummary from '@/components/RulesSummary';
import SeatMap, { type SeatAction } from '@/components/SeatMap';

interface Props {
  state: GameState;
  myId: string;
  isHost: boolean;
  busy?: boolean;
  onHostAction: (action: HostAction) => void;
  onSeatAction: (action: SeatAction) => void;
  onReady: (ready: boolean) => void;
}

/**
 * The room between hands.
 *
 * It answers three questions without anybody having to ask: who is here and
 * what state are they in, what has this table been set to, and if the game is
 * not starting, exactly what is stopping it. The blockers come from
 * `startBlockers` in lib/poker/rules.ts, the same list the Start button reads,
 * so the reason on screen is always the reason the engine would give.
 */
export default function Lobby({ state, myId, isHost, busy = false, onHostAction, onSeatAction, onReady }: Props) {
  const me = state.players.find((player) => player.id === myId) ?? null;
  const blockers = startBlockers(state);
  const seated = state.players.length;
  const finished = state.status === 'finished';

  return (
    <div className="flex flex-col gap-6">
      {!finished && <RoomShare roomId={state.roomId} />}

      <section aria-label="Players">
        <p className="mb-3 text-center text-xs uppercase tracking-widest text-gray-400">
          Players ({seated}/6)
          {!state.settings.registrationOpen && <span className="ml-2 text-amber-400">registration closed</span>}
        </p>
        <SeatMap state={state} myId={myId} isHost={isHost} busy={busy} onSeatAction={onSeatAction} />
      </section>

      {me && !finished && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onReady(!me.ready)}
          data-ready={me.ready ? 'true' : 'false'}
          className={`rounded-2xl py-3 text-sm font-semibold disabled:opacity-40 ${
            me.ready ? 'bg-gray-700 text-gray-100' : 'bg-green-700 text-white'
          }`}
        >
          {me.ready ? 'Sit this one out' : 'I am ready'}
        </button>
      )}

      <RulesSummary state={state} />

      {blockers.length > 0 && !finished && (
        <section aria-label="Why the game has not started" className="rounded-2xl border border-gray-700 bg-gray-900/60 p-4">
          <p className="mb-2 text-xs uppercase tracking-widest text-gray-400">Waiting on</p>
          <ul className="flex list-disc flex-col gap-1 pl-4 text-sm text-gray-300">
            {blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}
          </ul>
        </section>
      )}

      <HostControls state={state} isHost={isHost} busy={busy} onAction={onHostAction} />

      {!isHost && !finished && <p className="text-center text-sm text-gray-400">Waiting for the host…</p>}
      {finished && <p className="text-center text-sm text-gray-400">This game has ended.</p>}
    </div>
  );
}
