'use client';

import { formatMoney } from '@/lib/poker/money';
import type { GameState } from '@/lib/poker/types';

/**
 * What this particular table has been set to.
 *
 * Everything here is read from `state.settings`, which is the same object the
 * engine posts blinds from, so the lobby cannot advertise one set of rules and
 * the hand deal another.
 */
export default function RulesSummary({ state }: { state: GameState }) {
  const { settings } = state;
  const levels = settings.blindSchedule.length;

  const rows: [string, string][] = [
    ['Buy-in', formatMoney(settings.buyIn)],
    ['Blinds', `${formatMoney(settings.smallBlind)} / ${formatMoney(settings.bigBlind)}`],
    ['Ante', settings.ante > 0 ? formatMoney(settings.ante) : 'None'],
    ['Rebuys', settings.rebuyPolicy === 'open' ? 'Allowed between hands' : 'Not allowed'],
    ['Turn timer', settings.turnTimerSeconds ? `${settings.turnTimerSeconds} seconds` : 'None'],
    ['Registration', settings.registrationOpen ? 'Open' : 'Closed'],
    [
      'Blind level',
      levels === 0 ? 'Fixed blinds' : `Level ${state.currentBlindLevel + 1} of ${levels}`,
    ],
  ];

  return (
    <section aria-label="Table rules" className="rounded-2xl border border-gray-700 bg-gray-900/60 p-4">
      <p className="mb-3 text-xs uppercase tracking-widest text-gray-400">Table rules</p>
      <dl className="flex flex-col gap-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4">
            <dt className="text-gray-400">{label}</dt>
            <dd className="font-semibold text-gray-100">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
