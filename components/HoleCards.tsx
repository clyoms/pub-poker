'use client';

import { Card } from '@/types';

const SUIT_SYMBOLS: Record<string, string> = { s: '♠', h: '♥', d: '♦', c: '♣' };
const SUIT_COLORS:  Record<string, string> = { s: 'text-gray-800', h: 'text-red-500', d: 'text-red-500', c: 'text-gray-800' };

function CardFace({ card, large }: { card: Card; large?: boolean }) {
  const size = large ? 'w-20 h-28' : 'w-14 h-20';
  const textSize = large ? 'text-xl' : 'text-base';
  const suitSize = large ? 'text-3xl' : 'text-xl';

  return (
    <div className={`${size} bg-gray-100 rounded-xl flex flex-col items-center justify-center shadow-lg ${SUIT_COLORS[card.suit]}`}>
      <span className={`${textSize} font-bold leading-none`}>{card.rank === 'T' ? '10' : card.rank}</span>
      <span className={`${suitSize} leading-none`}>{SUIT_SYMBOLS[card.suit]}</span>
    </div>
  );
}

function CardBack({ large }: { large?: boolean }) {
  const size = large ? 'w-20 h-28' : 'w-14 h-20';
  return (
    <div className={`${size} bg-blue-800 rounded-xl border-2 border-blue-600 shadow-lg`} />
  );
}

interface Props {
  cards: Card[];
  revealed: boolean;
  isShowdown: boolean;
  onReveal?: () => void;
  large?: boolean;
}

export default function HoleCards({ cards, revealed, isShowdown, onReveal, large }: Props) {
  if (cards.length === 0) {
    return (
      <div className="flex gap-2 justify-center">
        <CardBack large={large} />
        <CardBack large={large} />
      </div>
    );
  }

  if (revealed || !isShowdown) {
    return (
      <div className="flex gap-2 justify-center">
        {cards.map((c, i) => <CardFace key={i} card={c} large={large} />)}
      </div>
    );
  }

  // Showdown but not yet revealed — tap to reveal
  return (
    <button
      onClick={onReveal}
      className="flex gap-2 justify-center active:scale-95 transition-transform"
      aria-label="Tap to reveal cards"
    >
      <CardBack large={large} />
      <CardBack large={large} />
    </button>
  );
}
