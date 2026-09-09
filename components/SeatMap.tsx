'use client';

import { formatMoney } from '@/lib/poker/money';
import type { GameState, HandPlayer } from '@/lib/poker/types';

export interface SeatAction {
  type: 'MOVE' | 'REMOVE';
  playerId: string;
  seat?: number;
}

interface Props {
  state: GameState;
  myId: string;
  isHost?: boolean;
  busy?: boolean;
  onSeatAction?: (action: SeatAction) => void;
}

/**
 * Every participant state carries an icon and a word.
 *
 * Colour alone excludes anyone who cannot see it, and an icon alone means
 * nothing the first time you meet it. Both, every time.
 */
const STATE_CUE: Record<string, { icon: string; label: string }> = {
  ready: { icon: '✓', label: 'Ready' },
  not_ready: { icon: '○', label: 'Not ready' },
  away: { icon: '◍', label: 'Away' },
  sitting_out: { icon: '⏸', label: 'Sitting out' },
  waiting_next_hand: { icon: '⏭', label: 'Next hand' },
  eliminated: { icon: '✕', label: 'Out' },
  broke: { icon: '⌀', label: 'No chips' },
};

export function cueFor(player: HandPlayer): { icon: string; label: string } {
  if (player.status === 'eliminated') return STATE_CUE.eliminated;
  if (player.status === 'sitting_out') return STATE_CUE.sitting_out;
  if (player.status === 'waiting_next_hand') return STATE_CUE.waiting_next_hand;
  if (!player.connected) return STATE_CUE.away;
  if (player.stack <= 0) return STATE_CUE.broke;
  return player.ready ? STATE_CUE.ready : STATE_CUE.not_ready;
}

/**
 * All six seats, occupied or not.
 *
 * The old list showed only the people who had arrived, so "three players" and
 * "three of six seats" looked identical, and there was nowhere to point a host
 * control at an empty seat.
 */
export default function SeatMap({ state, myId, isHost = false, busy = false, onSeatAction }: Props) {
  const bySeat = new Map(state.players.map((player) => [player.seat, player]));
  const freeSeats = [0, 1, 2, 3, 4, 5].filter((seat) => !bySeat.has(seat));

  return (
    <ul aria-label="Seats" className="flex flex-col gap-2">
      {[0, 1, 2, 3, 4, 5].map((seat) => {
        const player = bySeat.get(seat);

        if (!player) {
          return (
            <li
              key={seat}
              data-seat={seat}
              data-seat-state="empty"
              className="flex items-center gap-3 rounded-xl border border-dashed border-gray-700 px-3 py-2 text-sm text-gray-400"
            >
              <span className="w-6 text-center text-xs">{seat + 1}</span>
              <span className="flex-1">Empty seat</span>
            </li>
          );
        }

        const cue = cueFor(player);
        const isMe = player.id === myId;
        const isHostSeat = state.hostId === player.id;

        return (
          <li
            key={player.id}
            data-seat={seat}
            data-seat-state={cue.label.toLowerCase().replace(/ /g, '-')}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-gray-700 bg-gray-800 px-3 py-2"
          >
            <span className="w-6 text-center text-xs text-gray-400">{seat + 1}</span>
            <span className="flex-1 truncate text-sm text-gray-100">
              {player.name}
              {isMe && <span className="ml-1 text-xs text-gray-400">(you)</span>}
            </span>
            {isHostSeat && <span className="text-[10px] uppercase tracking-wide text-gray-400">host</span>}
            <span className="flex items-center gap-1 text-xs text-gray-300">
              <span aria-hidden="true">{cue.icon}</span>
              {cue.label}
            </span>
            <span className="font-mono text-sm text-green-300">{formatMoney(player.stack)}</span>

            {isHost && !isMe && onSeatAction && (
              <span className="flex w-full items-center gap-2">
                <label htmlFor={`move-${player.id}`} className="text-xs text-gray-400">Move to</label>
                <select
                  id={`move-${player.id}`}
                  disabled={busy || freeSeats.length === 0}
                  value=""
                  onChange={(event) => onSeatAction({ type: 'MOVE', playerId: player.id, seat: Number(event.target.value) })}
                  className="rounded-lg bg-gray-700 px-2 py-1 text-xs text-gray-100 disabled:opacity-40"
                >
                  <option value="" disabled>{freeSeats.length === 0 ? 'No free seat' : 'Seat…'}</option>
                  {freeSeats.map((free) => <option key={free} value={free}>{free + 1}</option>)}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onSeatAction({ type: 'REMOVE', playerId: player.id })}
                  className="rounded-lg bg-red-900 px-3 py-1 text-xs font-semibold text-red-100 disabled:opacity-40"
                >
                  Remove {player.name}
                </button>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
