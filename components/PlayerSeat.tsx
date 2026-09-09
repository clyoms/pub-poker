'use client';

import { formatMoney } from '@/lib/poker/money';
import { isContender } from '@/lib/poker/rules';
import type { GameState, HandPlayer } from '@/lib/poker/types';
import HoleCards from '@/components/HoleCards';

/** Every seat state gets a word and an icon. Colour is never the only cue. */
const STATUS_CUE: Record<HandPlayer['status'], { icon: string; label: string } | null> = {
  active: null,
  folded: { icon: '✕', label: 'Folded' },
  all_in: { icon: '★', label: 'All in' },
  sitting_out: { icon: '⏸', label: 'Sitting out' },
  waiting_next_hand: { icon: '⏭', label: 'Next hand' },
  eliminated: { icon: '⌀', label: 'Out' },
};

/**
 * Who may see a player's cards, decided from committed state alone.
 *
 * Your own cards, always. Everybody else's only at a showdown, and after the
 * hand only in the order the engine recorded. A folded win exposes nothing,
 * which is the rule, not a courtesy.
 */
export function revealsCards(state: GameState, player: HandPlayer, viewerId: string | null): boolean {
  if (viewerId !== null && player.id === viewerId) return true;
  if (state.phase === 'showdown') return isContender(player);
  if (state.phase === 'settled' && state.settlement) return state.settlement.revealOrder.includes(player.id);
  return false;
}

export function positionBadge(state: GameState, player: HandPlayer): string | null {
  if (state.buttonSeat === null || state.handNumber === 0) return null;
  if (state.players.length === 2 && state.buttonSeat === player.seat) return 'D/SB';
  if (state.buttonSeat === player.seat) return 'D';
  if (state.smallBlindSeat === player.seat) return 'SB';
  if (state.bigBlindSeat === player.seat) return 'BB';
  return null;
}

interface Props {
  state: GameState;
  player: HandPlayer;
  viewerId: string | null;
  seatX: string;
  seatY: string;
}

export default function PlayerSeat({ state, player, viewerId, seatX, seatY }: Props) {
  const isActor = state.currentActorId === player.id;
  const isMe = player.id === viewerId;
  const isHost = state.hostId === player.id;
  const badge = positionBadge(state, player);
  const cue = STATUS_CUE[player.status];
  const won = state.settlement?.winnerIds.includes(player.id) ?? false;
  const revealed = revealsCards(state, player, viewerId);
  const inHand = player.holeCards.length > 0;

  return (
    <li
      className={`poker-seat flex min-w-0 flex-col gap-1 rounded-xl border px-2.5 py-2 text-left ${
        isActor
          ? 'border-yellow-400 bg-yellow-950/40'
          : won
            ? 'border-green-500 bg-green-950/40'
            : 'border-gray-700 bg-gray-800/90'
      }`}
      style={{ '--seat-x': seatX, '--seat-y': seatY } as React.CSSProperties}
      data-seat={player.seat}
      data-player={player.id}
      data-actor={isActor ? 'true' : 'false'}
      aria-current={isActor ? 'true' : undefined}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="w-4 shrink-0 text-center text-[10px] text-gray-400">{player.seat + 1}</span>
        <span className="min-w-0 flex-1 truncate text-xs font-semibold text-gray-100">
          {player.name}
          {isMe && <span className="ml-1 font-normal text-gray-400">(you)</span>}
        </span>
        {badge && (
          <span className="shrink-0 rounded bg-gray-700 px-1 text-[10px] font-bold text-gray-200" title="Table position">
            {badge}
          </span>
        )}
      </div>

      <div className="flex min-w-0 items-center gap-2">
        {inHand && <HoleCards cards={player.holeCards} revealed={revealed} size="sm" label={player.name} />}
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-green-300">{formatMoney(player.stack)}</span>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-[10px] text-gray-400">
        {player.streetContribution > 0 && (
          <span data-committed className="rounded bg-gray-900 px-1 font-mono text-yellow-200">
            bet {formatMoney(player.streetContribution)}
          </span>
        )}
        {isActor && <span className="font-semibold text-yellow-300">◆ To act</span>}
        {cue && <span>{cue.icon} {cue.label}</span>}
        {!player.connected && <span className="text-amber-400">◍ Away</span>}
        {isHost && <span className="uppercase tracking-wide text-gray-400">host</span>}
        {won && <span className="font-semibold text-green-300">✓ Won</span>}
      </div>
    </li>
  );
}
