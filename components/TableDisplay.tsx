'use client';

import type { GameState } from '@/lib/poker/types';
import ActionHistory from '@/components/ActionHistory';
import GameTable from '@/components/GameTable';
import ShowdownReveal from '@/components/ShowdownReveal';
import WinnerAnnouncement from '@/components/WinnerAnnouncement';

interface Props {
  state: GameState;
  /** "table" is the shared screen on the pub table. "spectate" is a watcher. */
  mode: 'table' | 'spectate';
}

/**
 * The read-only views.
 *
 * Neither mode ever creates a participant or submits a command, so a phone
 * propped against the salt shaker cannot accidentally fold somebody. Passing
 * `viewerId` as null is what keeps every hole card face down until the engine
 * itself exposes it at a showdown.
 */
export default function TableDisplay({ state, mode }: Props) {
  return (
    <main
      data-display-mode={mode}
      className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-4 px-4 py-4"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-mono text-sm text-gray-400">Table {state.roomId}</h1>
        <p className="text-xs uppercase tracking-widest text-gray-400">
          {mode === 'table' ? 'Tabletop display' : 'Spectating'} · read only
        </p>
      </header>

      <GameTable state={state} viewerId={null} />

      {state.phase === 'settled' && state.settlement?.reason === 'showdown' && <ShowdownReveal state={state} />}
      {state.phase === 'settled' && state.settlement && (
        <WinnerAnnouncement key={state.settlement.settledAt} state={state} countdownSeconds={null} />
      )}

      <ActionHistory state={state} />
    </main>
  );
}
