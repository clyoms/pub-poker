import { ChipPreset } from '@/types';

interface PresetTier {
  denominations: number[];
}

function getTier(buyIn: number): PresetTier {
  if (buyIn <= 10) {
    return { denominations: [0.1, 0.2, 0.5, 1, 2] };
  } else if (buyIn <= 30) {
    return { denominations: [0.5, 1, 2, 5] };
  } else {
    return { denominations: [2, 5, 10, 25] };
  }
}

function totalFromCounts(denoms: number[], counts: number[]): number {
  return denoms.reduce((sum, d, i) => sum + d * counts[i], 0);
}

function scaleCounts(denoms: number[], rawCounts: number[], buyIn: number): number[] {
  const raw = totalFromCounts(denoms, rawCounts);
  const scale = buyIn / raw;
  const scaled = rawCounts.map(c => Math.max(1, Math.round(c * scale)));
  // Fine-tune the largest denomination count to hit the buy-in exactly
  const diff = buyIn - totalFromCounts(denoms, scaled);
  const step = denoms[denoms.length - 1];
  const adjust = Math.round(diff / step);
  scaled[scaled.length - 1] = Math.max(0, scaled[scaled.length - 1] + adjust);
  return scaled;
}

export function generatePresets(buyIn: number): ChipPreset[] {
  const { denominations } = getTier(buyIn);
  const smallBlind = denominations[0];
  const bigBlind = smallBlind * 2;

  // Raw count ratios for each style
  const rawClassic  = denominations.map((_, i) => denominations.length - i + 2); // more small chips
  const rawBalanced = denominations.map(() => 4);
  const rawHighRoller = denominations.map((_, i) => i + 1); // more large chips

  const classic    = scaleCounts(denominations, rawClassic,    buyIn);
  const balanced   = scaleCounts(denominations, rawBalanced,   buyIn);
  const highRoller = scaleCounts(denominations, rawHighRoller, buyIn);

  return [
    { name: 'Classic',     denominations, counts: classic,    smallBlind, bigBlind },
    { name: 'Balanced',    denominations, counts: balanced,   smallBlind, bigBlind },
    { name: 'High Roller', denominations, counts: highRoller, smallBlind, bigBlind },
  ];
}

export function chipsFromPreset(preset: ChipPreset): number {
  return preset.denominations.reduce((sum, d, i) => sum + d * preset.counts[i], 0);
}
