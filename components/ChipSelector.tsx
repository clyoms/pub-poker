'use client';

import { ChipPreset } from '@/types';

interface Props {
  preset: ChipPreset;
  pendingBet: number;
  onAdd: (amount: number) => void;
  onClear: () => void;
}

const CHIP_COLORS = [
  'bg-gray-500',
  'bg-blue-600',
  'bg-red-600',
  'bg-green-600',
  'bg-purple-600',
];

export default function ChipSelector({ preset, pendingBet, onAdd, onClear }: Props) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between px-1">
        <span className="text-sm text-gray-400">Building bet:</span>
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold text-yellow-300">€{pendingBet.toFixed(2)}</span>
          {pendingBet > 0 && (
            <button onClick={onClear} className="text-xs text-gray-400 underline">clear</button>
          )}
        </div>
      </div>
      <div className="flex gap-2 flex-wrap justify-center">
        {preset.denominations.map((d, i) => (
          <button
            key={d}
            onClick={() => onAdd(d)}
            className={`${CHIP_COLORS[i % CHIP_COLORS.length]} w-14 h-14 rounded-full text-white font-bold text-xs shadow-lg active:scale-95 transition-transform flex items-center justify-center`}
          >
            {d % 1 === 0 ? `€${d}` : `€${d.toFixed(2)}`}
          </button>
        ))}
      </div>
    </div>
  );
}
