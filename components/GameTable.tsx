'use client';

import { formatMoney } from '@/lib/poker/money';
import type { GameState } from '@/lib/poker/types';
import CommunityCards from '@/components/CommunityCards';
import HoleCards from '@/components/HoleCards';
import PlayerSeat from '@/components/PlayerSeat';
import SidePots from '@/components/SidePots';

const PHASE_WORD: Record<string, string> = {
  lobby: 'Waiting to start',
  preflop: 'Pre-flop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
  showdown: 'Showdown',
  settled: 'Hand finished',
  paused_waiting_for_players: 'Waiting for players',
  finished: 'Game over',
};

/**
 * Where a seat sits on the oval, as a percentage of the table.
 *
 * Index 0 is the bottom centre, so the person looking at the screen is always
 * at the near edge of the table, and the seats after them run clockwise, the
 * same direction the cards are dealt.
 */
export function ovalPosition(index: number, count: number): { x: string; y: string } {
  const angle = Math.PI / 2 + (2 * Math.PI * index) / Math.max(count, 1);
  return {
    x: `${(50 + 36 * Math.cos(angle)).toFixed(2)}%`,
    y: `${(50 + 33 * Math.sin(angle)).toFixed(2)}%`,
  };
}

/** Seats in table order, rotated so the viewer comes first. */
export function seatOrder(state: GameState, viewerId: string | null) {
  const sorted = [...state.players].sort((left, right) => left.seat - right.seat);
  const mine = sorted.findIndex((player) => player.id === viewerId);
  return mine <= 0 ? sorted : [...sorted.slice(mine), ...sorted.slice(0, mine)];
}

interface Props {
  state: GameState;
  /** Null for a spectator or a tabletop display, which see no private cards. */
  viewerId: string | null;
}

/**
 * The table, in one DOM for both layouts.
 *
 * Below 768 pixels the seats are an ordinary stacked list. At 768 and above the
 * same list items are placed around an oval by the CSS in globals.css, using
 * the coordinates each seat carries. Rendering it once rather than twice keeps
 * a screen reader from meeting every player at the table two times.
 */
export default function GameTable({ state, viewerId }: Props) {
  const seats = seatOrder(state, viewerId);
  const me = viewerId ? state.players.find((player) => player.id === viewerId) ?? null : null;

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Table" className="poker-table">
        <div aria-hidden="true" className="poker-felt border border-green-900/70 bg-green-950/40" />

        <div className="poker-center flex flex-col items-center gap-3">
          <p className="text-[10px] uppercase tracking-widest text-gray-400">
            {PHASE_WORD[state.phase] ?? state.phase}
          </p>
          <SidePots state={state} />
          <CommunityCards cards={state.board} phase={state.phase} />
        </div>

        <ul aria-label="Seats" className="poker-seats mt-4 flex flex-col gap-2">
          {seats.map((player, index) => {
            const position = ovalPosition(index, seats.length);
            return (
              <PlayerSeat
                key={player.id}
                state={state}
                player={player}
                viewerId={viewerId}
                seatX={position.x}
                seatY={position.y}
              />
            );
          })}
        </ul>
      </section>

      {me && me.holeCards.length > 0 && (
        <section aria-label="Your cards" className="flex flex-col items-center gap-1">
          <p className="text-[10px] uppercase tracking-widest text-gray-400">Your cards</p>
          <HoleCards cards={me.holeCards} revealed size="lg" label="Your cards" />
          <p className="text-xs text-gray-400">
            Stack <span className="font-mono text-green-300">{formatMoney(me.stack)}</span>
            {me.streetContribution > 0 && (
              <> · committed <span className="font-mono text-yellow-200">{formatMoney(me.streetContribution)}</span></>
            )}
          </p>
        </section>
      )}
    </div>
  );
}
