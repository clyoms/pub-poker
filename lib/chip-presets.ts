import { ChipPreset } from '@/types';

function getTier(buyIn: number): { denominations: number[] } {
  if (buyIn <= 10) return { denominations: [0.1, 0.2, 0.5, 1, 2] };
  if (buyIn <= 30) return { denominations: [0.5, 1, 2, 5] };
  return { denominations: [2, 5, 10, 25] };
}

export function getDefaultChipSetup(buyIn: number): ChipPreset {
  const { denominations } = getTier(buyIn);
  const smallBlind = denominations[0];
  const bigBlind = smallBlind * 2;

  const rawCounts = denominations.map(() => 4);
  const rawTotal = denominations.reduce((s, d, i) => s + d * rawCounts[i], 0);
  const scale = buyIn / rawTotal;
  const counts = rawCounts.map((c) => Math.max(1, Math.round(c * scale)));

  // Adjust last denomination to hit buy-in exactly
  const diff = buyIn - denominations.reduce((s, d, i) => s + d * counts[i], 0);
  const step = denominations[denominations.length - 1];
  counts[counts.length - 1] = Math.max(0, counts[counts.length - 1] + Math.round(diff / step));

  return { denominations, counts, smallBlind, bigBlind };
}

export function chipsFromPreset(preset: ChipPreset): number {
  return preset.denominations.reduce((sum, d, i) => sum + d * preset.counts[i], 0);
}
