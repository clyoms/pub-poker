'use client';

import { formatMoney } from '@/lib/poker/money';
import { breakdownTotal, type ChipBreakdown as Breakdown } from '@/lib/poker/settings';

interface Props {
  buyIn: number;
  breakdown: Breakdown;
  onChangeCount: (index: number, delta: number) => void;
}

/**
 * The physical chip suggestion.
 *
 * Nothing here can block creation. Chips are presentation metadata and the
 * engine counts whole cents, so a stack that no chip set can build exactly is
 * still a valid stack. The old screen compared floating-point euro totals and
 * disabled Create Room whenever they disagreed, which they did by default.
 */
export default function ChipBreakdown({ buyIn, breakdown, onChangeCount }: Props) {
  const total = breakdownTotal(breakdown);
  const difference = total - buyIn;

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {breakdown.denominations.map((denomination, index) => (
          <li key={denomination} className="flex items-center gap-3 rounded-xl bg-gray-800 px-4 py-3">
            <span className="w-16 shrink-0 font-medium text-white tabular-nums">{formatMoney(denomination)}</span>
            <div className="flex flex-1 items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onChangeCount(index, -1)}
                aria-label={`One fewer ${formatMoney(denomination)} chip`}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-700 text-xl font-bold leading-none text-white active:bg-gray-600"
              >
                −
              </button>
              <span className="w-8 text-center text-lg font-semibold text-white tabular-nums">
                {breakdown.counts[index]}
              </span>
              <button
                type="button"
                onClick={() => onChangeCount(index, 1)}
                aria-label={`One more ${formatMoney(denomination)} chip`}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-700 text-xl font-bold leading-none text-white active:bg-gray-600"
              >
                +
              </button>
            </div>
            <span className="w-20 shrink-0 text-right text-sm text-gray-400 tabular-nums">
              {formatMoney(denomination * breakdown.counts[index])}
            </span>
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-between rounded-xl bg-gray-800 px-4 py-3">
        <span className="font-medium text-gray-300">Chips laid out</span>
        <span className="text-xl font-bold text-gray-100 tabular-nums">{formatMoney(total)}</span>
      </div>

      <p className="text-center text-sm text-gray-400">
        Each stack is worth <span className="font-semibold text-green-300">{formatMoney(buyIn)}</span> whatever the
        chips say.
        {difference !== 0 && (
          <>
            {' '}
            {difference > 0
              ? `The chips above come to ${formatMoney(difference)} more than that.`
              : `The chips above come to ${formatMoney(-difference)} less than that.`}
          </>
        )}
      </p>
    </div>
  );
}
