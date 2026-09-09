'use client';

import { useState } from 'react';
import { formatMoney } from '@/lib/poker/money';
import type { GameState } from '@/lib/poker/types';

export interface CashOutRow {
  id: string;
  name: string;
  buyIns: number;
  totalPaidIn: number;
  finalStack: number;
  net: number;
}

/**
 * What everyone actually owes or is owed.
 *
 * `net` is the final stack minus everything that player paid in, so the column
 * sums to zero whenever the table is settled. That is the only check worth
 * making at the end of a night, and it comes from the committed state rather
 * than from anything added up on screen.
 */
export function cashOutRows(state: GameState): CashOutRow[] {
  return [...state.players]
    .sort((left, right) => left.seat - right.seat)
    .map((player) => ({
      id: player.id,
      name: player.name,
      buyIns: player.buyIns,
      totalPaidIn: player.totalBuyIn,
      finalStack: player.stack + player.handContribution,
      net: player.stack + player.handContribution - player.totalBuyIn,
    }));
}

export function summaryText(state: GameState): string {
  const rows = cashOutRows(state);
  const lines = rows.map((row) => {
    const sign = row.net > 0 ? '+' : row.net < 0 ? '-' : '';
    return `${row.name}: paid in ${formatMoney(row.totalPaidIn)} (${row.buyIns} buy-in${row.buyIns === 1 ? '' : 's'}), `
      + `finished on ${formatMoney(row.finalStack)}, net ${sign}${formatMoney(Math.abs(row.net))}`;
  });
  const total = rows.reduce((sum, row) => sum + row.net, 0);
  return [`Table ${state.roomId} — ${state.handNumber} hand${state.handNumber === 1 ? '' : 's'}`, ...lines, `Total: ${formatMoney(total)}`].join('\n');
}

interface Props {
  state: GameState;
}

export default function GameSummary({ state }: Props) {
  const rows = cashOutRows(state);
  const total = rows.reduce((sum, row) => sum + row.net, 0);
  const text = summaryText(state);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Clipboard access can be refused. The text is on screen either way.
      setCopied(false);
    }
  };

  return (
    <section aria-label="Cash out" className="flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[20rem] text-left text-xs">
          <caption className="sr-only">Buy-ins, final stacks and net result for every player</caption>
          <thead>
            <tr className="text-[10px] uppercase tracking-widest text-gray-400">
              <th scope="col" className="py-1 pr-2 font-normal">Player</th>
              <th scope="col" className="py-1 pr-2 text-right font-normal">Buy-ins</th>
              <th scope="col" className="py-1 pr-2 text-right font-normal">Paid in</th>
              <th scope="col" className="py-1 pr-2 text-right font-normal">Final</th>
              <th scope="col" className="py-1 text-right font-normal">Net</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} data-cashout={row.id} className="border-t border-gray-800 text-gray-200">
                <th scope="row" className="max-w-[8rem] truncate py-1.5 pr-2 font-medium">{row.name}</th>
                <td className="py-1.5 pr-2 text-right font-mono">{row.buyIns}</td>
                <td className="py-1.5 pr-2 text-right font-mono">{formatMoney(row.totalPaidIn)}</td>
                <td className="py-1.5 pr-2 text-right font-mono">{formatMoney(row.finalStack)}</td>
                <td
                  data-net={row.id}
                  className={`py-1.5 text-right font-mono ${row.net > 0 ? 'text-green-300' : row.net < 0 ? 'text-red-300' : 'text-gray-400'}`}
                >
                  {row.net > 0 ? '+' : row.net < 0 ? '-' : ''}{formatMoney(Math.abs(row.net))}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-gray-700 text-gray-400">
              <th scope="row" className="py-1.5 pr-2 text-left font-normal">Total</th>
              <td colSpan={3} />
              <td data-net-total className="py-1.5 text-right font-mono">{formatMoney(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <button
        type="button"
        onClick={() => void copy()}
        className="rounded-xl bg-gray-700 py-2 text-sm font-semibold text-gray-100"
      >
        {copied ? 'Copied' : 'Copy the result as text'}
      </button>

      <details>
        <summary className="cursor-pointer text-xs text-gray-400">Show the text</summary>
        <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-xl bg-gray-900 p-3 text-[11px] text-gray-300">{text}</pre>
      </details>
    </section>
  );
}
