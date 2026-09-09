'use client';

import { formatMoney } from '@/lib/poker/money';
import type { ActionEvent, GameState, HandSummary } from '@/lib/poker/types';

const ACTION_WORD: Record<string, string> = {
  check: 'checked',
  call: 'called',
  bet: 'bet',
  raise: 'raised to',
  fold: 'folded',
  all_in: 'went all in',
};

/**
 * The events of the hand on screen right now.
 *
 * While a hand runs those are the events appended since the last settled hand.
 * Once it settles the engine files them into `handHistory`, so the same list
 * is read from there and the panel does not blank at the most interesting
 * moment.
 */
export function currentHandEvents(state: GameState): ActionEvent[] {
  const lastSummary = state.handHistory.at(-1);
  const after = lastSummary?.events.at(-1)?.sequence ?? 0;
  const live = state.actionHistory.filter((event) => event.sequence > after);
  return live.length > 0 ? live : lastSummary?.events ?? [];
}

export function describeEvent(event: ActionEvent, nameOf: (id: string) => string): string {
  const who = event.playerId ? nameOf(event.playerId) : null;
  switch (event.type) {
    case 'hand_started': return `Hand started. ${event.detail ?? ''}`.trim();
    case 'ante': return `${who} posted an ante of ${formatMoney(event.amount ?? 0)}`;
    case 'blind': return `${who} posted a blind of ${formatMoney(event.amount ?? 0)}`;
    case 'street_dealt': return `${event.phase} dealt`;
    case 'player_action': {
      const word = ACTION_WORD[event.action ?? ''] ?? event.action ?? 'acted';
      const amount = event.amount && event.amount > 0 ? ` ${formatMoney(event.amount)}` : '';
      return `${who} ${word}${amount}`;
    }
    case 'pot_awarded': return `${event.detail ?? 'Pot awarded'} (${formatMoney(event.amount ?? 0)})`;
    case 'hand_settled': return 'Hand settled';
    case 'rebuy': return `${who} rebought for ${formatMoney(event.amount ?? 0)}`;
    case 'host_transferred': return `${who} is now the host`;
    case 'undo': return 'The host undid the last action';
    default: return `${event.type.replace(/_/g, ' ')}${who ? ` — ${who}` : ''}${event.detail ? ` (${event.detail})` : ''}`;
  }
}

function clockOf(timestamp: string): string {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(11, 19);
}

function EventList({ events, nameOf }: { events: ActionEvent[]; nameOf: (id: string) => string }) {
  if (events.length === 0) return <p className="text-xs text-gray-400">Nothing has happened yet.</p>;
  return (
    <ol className="flex flex-col gap-1">
      {events.map((event) => (
        <li key={event.sequence} data-sequence={event.sequence} className="flex gap-2 text-xs text-gray-300">
          <span className="w-16 shrink-0 font-mono text-[10px] text-gray-400">{clockOf(event.timestamp)}</span>
          <span className="w-14 shrink-0 text-[10px] uppercase tracking-wide text-gray-400">{event.phase}</span>
          <span className="min-w-0 flex-1 break-words">{describeEvent(event, nameOf)}</span>
        </li>
      ))}
    </ol>
  );
}

interface Props {
  state: GameState;
}

export default function ActionHistory({ state }: Props) {
  const nameOf = (id: string) => state.players.find((player) => player.id === id)?.name ?? id;
  const current = currentHandEvents(state);
  const prior: HandSummary[] = [...state.handHistory].slice(0, -1).reverse();

  return (
    <section aria-label="Action history" className="rounded-2xl border border-gray-700 bg-gray-900/60 p-3">
      <p className="mb-2 text-[10px] uppercase tracking-widest text-gray-400">
        This hand{state.handNumber > 0 ? ` (hand ${state.handNumber})` : ''}
      </p>
      <EventList events={current} nameOf={nameOf} />

      {prior.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-semibold text-gray-300">
            Earlier hands ({prior.length})
          </summary>
          <div className="mt-2 flex flex-col gap-3">
            {prior.map((hand) => (
              <div key={hand.handNumber} data-hand={hand.handNumber}>
                <p className="mb-1 text-[10px] uppercase tracking-widest text-gray-400">Hand {hand.handNumber}</p>
                <EventList events={hand.events} nameOf={nameOf} />
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
