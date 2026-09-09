'use client';

import { useEffect, useMemo, useState } from 'react';
import { formatMoney } from '@/lib/poker/money';
import { getLegalActions } from '@/lib/poker/rules';
import type { AmountActionAvailability, GameState, LegalActions, PlayerAction } from '@/lib/poker/types';

const ACTION_LABEL: Record<PlayerAction, string> = {
  check: 'Check',
  call: 'Call',
  bet: 'Bet',
  raise: 'Raise',
  fold: 'Fold',
  all_in: 'All in',
};

export interface Preset {
  id: string;
  label: string;
  total: number;
}

/**
 * The sizing shortcuts, every one clamped into the range the engine gave.
 *
 * Clamping is not the same as deciding. The minimum and maximum come from
 * `LegalActions`; this only picks convenient points inside them, so a preset
 * can never offer a total the engine would reject.
 */
export function presetsFor(state: GameState, legal: LegalActions, sizing: AmountActionAvailability): Preset[] {
  const min = sizing.minTotal;
  const max = sizing.maxTotal;
  if (!sizing.enabled || min === null || max === null) return [];
  const pot = state.pots.reduce((sum, part) => sum + part.amount, 0);
  const clamp = (value: number) => Math.max(min, Math.min(max, Math.round(value)));
  const potAfterCall = pot + legal.callAmount;
  const fraction = (share: number) => clamp(state.currentBet + share * potAfterCall);
  return [
    { id: 'min', label: 'Min', total: min },
    { id: 'half', label: 'Half pot', total: fraction(0.5) },
    { id: 'three-quarter', label: 'Three quarter pot', total: fraction(0.75) },
    { id: 'pot', label: 'Pot', total: fraction(1) },
    { id: 'all-in', label: 'All in', total: max },
  ];
}

interface Props {
  state: GameState;
  playerId: string;
  /** True while a command is in flight. Every control is dead until it lands. */
  busy?: boolean;
  onAct: (action: PlayerAction, amount?: number) => void;
}

/**
 * The betting controls, generated solely from `getLegalActions`.
 *
 * Nothing here works out what is legal. Every button, every boundary and every
 * disabled reason is read from the one function the engine also uses when the
 * command arrives, so a control can never offer an action the table refuses.
 */
export default function ActionBar({ state, playerId, busy = false, onAct }: Props) {
  const legal = useMemo(() => getLegalActions(state, playerId), [state, playerId]);
  const sizing: AmountActionAvailability = legal.raise.enabled ? legal.raise : legal.bet;
  const sizedAction: PlayerAction = legal.raise.enabled ? 'raise' : 'bet';
  const showSizing = sizing.enabled && sizing.minTotal !== null && sizing.maxTotal !== null;
  const presets = useMemo(() => presetsFor(state, legal, sizing), [state, legal, sizing]);

  const [total, setTotal] = useState<number>(sizing.minTotal ?? 0);
  const [slow, setSlow] = useState(false);

  // A stale amount from the last street must never be submitted, so the range
  // resets whenever the legal boundaries or the revision move.
  useEffect(() => {
    setTotal(sizing.minTotal ?? 0);
  }, [sizing.minTotal, sizing.maxTotal, state.stateVersion]);

  // The performance contract: past a second, say so rather than looking dead.
  useEffect(() => {
    if (!busy) {
      setSlow(false);
      return;
    }
    const timer = window.setTimeout(() => setSlow(true), 1_000);
    return () => window.clearTimeout(timer);
  }, [busy]);

  if (!legal.canAct) {
    const waiting = state.currentActorId
      ? state.players.find((player) => player.id === state.currentActorId)?.name ?? null
      : null;
    const reason = legal.check.reason ?? 'You cannot act right now';
    return (
      <section aria-label="Your action" className="rounded-2xl border border-gray-700 bg-gray-900/60 p-3">
        <p aria-live="polite" className="text-center text-sm text-gray-400">
          {waiting ? `Waiting for ${waiting}` : reason}
        </p>
      </section>
    );
  }

  // Which actions have a button of their own. Everything else that the engine
  // refused still has to say why, so it goes in the list underneath rather
  // than disappearing without explanation.
  const rendered = new Set<PlayerAction>(['fold', legal.check.enabled ? 'check' : 'call']);
  if (showSizing) {
    rendered.add(sizedAction);
    rendered.add('all_in');
  } else {
    rendered.add('all_in');
  }
  const unavailable = ([
    ['check', legal.check],
    ['call', legal.call],
    ['bet', legal.bet],
    ['raise', legal.raise],
    ['all_in', legal.allIn],
    ['fold', legal.fold],
  ] as const)
    .filter(([action, availability]) => !availability.enabled && !rendered.has(action) && availability.reason)
    .map(([action, availability]) => ({ action, reason: availability.reason as string }));

  const button = (
    action: PlayerAction,
    label: string,
    available: { enabled: boolean; reason: string | null },
    tone: string,
    amount?: number,
  ) => (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <button
        type="button"
        disabled={busy || !available.enabled}
        onClick={() => onAct(action, amount)}
        data-action={action}
        className={`w-full rounded-xl px-2 py-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40 ${tone}`}
      >
        {label}
      </button>
      {!available.enabled && available.reason && (
        <p data-reason={action} className="text-center text-[10px] leading-tight text-gray-400">{available.reason}</p>
      )}
    </div>
  );

  return (
    <section aria-label="Your action" className="flex flex-col gap-3 rounded-2xl border border-gray-700 bg-gray-900/60 p-3">
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-gray-400">
        <div className="flex justify-between gap-2">
          <dt>Owed</dt>
          <dd data-owed className="font-mono text-gray-200">{formatMoney(legal.amountOwed)}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>To call</dt>
          <dd data-call className="font-mono text-gray-200">{formatMoney(legal.callAmount)}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>Your stack</dt>
          <dd data-stack className="font-mono text-green-300">{formatMoney(legal.effectiveStack)}</dd>
        </div>
        {showSizing && (
          <div className="flex justify-between gap-2">
            <dt>{sizedAction === 'raise' ? 'Raise to' : 'Bet'}</dt>
            <dd className="font-mono text-gray-200">
              <span data-min>{formatMoney(sizing.minTotal ?? 0)}</span>
              {' to '}
              <span data-max>{formatMoney(sizing.maxTotal ?? 0)}</span>
            </dd>
          </div>
        )}
      </dl>

      {showSizing && (
        <div className="flex flex-col gap-2 rounded-xl border border-gray-700 bg-gray-800 p-2">
          <label htmlFor="action-amount" className="flex items-center justify-between text-xs text-gray-400">
            <span>{sizedAction === 'raise' ? 'Raise to' : 'Bet'}</span>
            <span className="font-mono text-base text-green-300">{formatMoney(total)}</span>
          </label>
          <input
            id="action-amount"
            type="range"
            min={sizing.minTotal ?? 0}
            max={sizing.maxTotal ?? 0}
            step={1}
            value={total}
            disabled={busy}
            onChange={(event) => setTotal(Number(event.target.value))}
            className="w-full"
          />
          <ul className="flex flex-wrap gap-1.5">
            {presets.map((preset) => (
              <li key={preset.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setTotal(preset.total)}
                  data-preset={preset.id}
                  aria-pressed={total === preset.total}
                  className={`compact-target rounded-lg border px-2 py-1 text-[11px] font-semibold disabled:opacity-40 ${
                    total === preset.total
                      ? 'border-green-500 bg-green-900/60 text-green-200'
                      : 'border-gray-600 text-gray-300'
                  }`}
                >
                  {preset.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex gap-2">
        {button('fold', 'Fold', legal.fold, 'bg-gray-700 hover:bg-gray-600 text-gray-100')}
        {legal.check.enabled
          ? button('check', 'Check', legal.check, 'bg-blue-700 hover:bg-blue-600 text-white')
          : button('call', `Call ${formatMoney(legal.callAmount)}`, legal.call, 'bg-blue-700 hover:bg-blue-600 text-white')}
        {showSizing
          ? button(
              sizedAction,
              `${sizedAction === 'raise' ? 'Raise to' : 'Bet'} ${formatMoney(total)}`,
              sizing,
              'bg-green-700 hover:bg-green-800 text-white',
              total,
            )
          : button('all_in', `All in ${formatMoney(legal.effectiveStack)}`, legal.allIn, 'bg-green-700 hover:bg-green-800 text-white')}
      </div>

      {showSizing
        && button('all_in', `All in for ${formatMoney(legal.effectiveStack)}`, legal.allIn, 'border border-green-700 text-green-300')}

      {unavailable.length > 0 && (
        <ul aria-label="Unavailable actions" className="flex flex-col gap-0.5 text-[10px] leading-tight text-gray-400">
          {unavailable.map((entry) => (
            <li key={entry.action} data-unavailable={entry.action}>
              <span className="text-gray-400">{ACTION_LABEL[entry.action]}:</span> {entry.reason}
            </li>
          ))}
        </ul>
      )}

      <p aria-live="polite" className="min-h-4 text-center text-[11px] text-gray-400">
        {busy ? (slow ? 'Saving action…' : 'Sending…') : ''}
      </p>
    </section>
  );
}
