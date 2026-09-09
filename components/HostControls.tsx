'use client';

import { useMemo } from 'react';
import { startBlockers } from '@/lib/poker/rules';
import type { GameState } from '@/lib/poker/types';

export type HostAction =
  | 'START_HAND'
  | 'NEXT_HAND'
  | 'PAUSE_GAME'
  | 'RESUME_GAME'
  | 'END_GAME'
  | 'UNDO'
  | 'OPEN_REGISTRATION'
  | 'CLOSE_REGISTRATION'
  | 'ADVANCE_BLIND_LEVEL';

interface Props {
  state: GameState;
  /** True only for the current host. The engine checks this again server side. */
  isHost: boolean;
  busy?: boolean;
  onAction: (action: HostAction) => void;
}

interface Control {
  action: HostAction;
  label: string;
  /** Null when the control is allowed. A sentence when it is not. */
  blocked: string | null;
  tone: 'primary' | 'plain' | 'danger';
}

const BETWEEN_HANDS = ['lobby', 'settled', 'paused_waiting_for_players'];

/**
 * The host's controls, each one labelled by what it does and disabled with a
 * reason rather than hidden.
 *
 * A control that vanishes teaches nobody why. Every button here stays on
 * screen and says what it is waiting for, which is also how the phase
 * restrictions in the plan become visible to the person using them.
 */
function controlsFor(state: GameState): Control[] {
  const betweenHands = BETWEEN_HANDS.includes(state.phase);
  const finished = state.status === 'finished';
  const paused = state.status === 'paused';
  const registrationOpen = state.settings.registrationOpen;
  const levels = state.settings.blindSchedule.length;
  // The start blockers come from lib/poker/rules.ts, so this button and the
  // lobby's list beside it cannot say different things about the same table.
  const blockingStart = startBlockers(state);

  // Undo is deliberately narrow. The database refuses it once a later action
  // or a community-card deal has landed, so the copy has to match that rule.
  const lastEvent = state.actionHistory[state.actionHistory.length - 1];
  const undoBlocked = finished
    ? 'The game has ended.'
    : !lastEvent
      ? 'Nothing has happened yet.'
      : lastEvent.type !== 'player_action'
        ? 'Only the latest player action can be undone, and only before the next deal.'
        : null;

  return [
    {
      action: state.handNumber === 0 ? 'START_HAND' : 'NEXT_HAND',
      label: state.handNumber === 0 ? 'Start the game' : 'Deal the next hand',
      tone: 'primary',
      blocked: blockingStart[0] ?? null,
    },
    {
      action: registrationOpen ? 'CLOSE_REGISTRATION' : 'OPEN_REGISTRATION',
      label: registrationOpen ? 'Close registration' : 'Open registration',
      tone: 'plain',
      blocked: finished ? 'The game has ended.' : null,
    },
    {
      action: 'ADVANCE_BLIND_LEVEL',
      label: 'Move to the next blind level',
      tone: 'plain',
      blocked: finished
        ? 'The game has ended.'
        : levels === 0
          ? 'This table has no blind schedule.'
          : state.currentBlindLevel + 1 >= levels
            ? 'This is the last level on the schedule.'
            : !betweenHands
              ? 'Blinds change between hands, never during one.'
              : null,
    },
    {
      action: paused ? 'RESUME_GAME' : 'PAUSE_GAME',
      label: paused ? 'Resume the game' : 'Pause the game',
      tone: 'plain',
      blocked: finished ? 'The game has ended.' : null,
    },
    {
      action: 'UNDO',
      label: 'Undo the last action',
      tone: 'plain',
      blocked: undoBlocked,
    },
    {
      action: 'END_GAME',
      label: 'End the game',
      tone: 'danger',
      blocked: finished ? 'The game has already ended.' : null,
    },
  ];
}

const TONE = {
  primary: 'bg-green-700 hover:bg-green-800 active:bg-green-900 text-white',
  plain: 'bg-gray-700 hover:bg-gray-600 active:bg-gray-800 text-gray-100',
  danger: 'bg-red-800 hover:bg-red-700 active:bg-red-900 text-white',
} as const;

export default function HostControls({ state, isHost, busy = false, onAction }: Props) {
  const controls = useMemo(() => controlsFor(state), [state]);
  if (!isHost) return null;

  return (
    <section aria-label="Host controls" className="rounded-2xl border border-gray-700 bg-gray-800 p-4">
      <p className="mb-3 text-xs uppercase tracking-widest text-gray-400">Host controls</p>
      <div className="flex flex-col gap-2">
        {controls.map((control) => (
          <div key={control.action}>
            <button
              type="button"
              disabled={busy || control.blocked !== null}
              onClick={() => onAction(control.action)}
              data-host-action={control.action}
              className={`w-full rounded-xl py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${TONE[control.tone]}`}
            >
              {control.label}
            </button>
            {control.blocked && <p className="mt-1 text-center text-xs text-gray-400">{control.blocked}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}
