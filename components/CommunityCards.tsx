import { Card } from '@/types';

const SUIT_SYMBOLS: Record<string, string> = { s: '♠', h: '♥', d: '♦', c: '♣' };
const SUIT_COLORS:  Record<string, string> = { s: 'text-white', h: 'text-red-400', d: 'text-red-400', c: 'text-white' };

function CardFace({ card }: { card: Card }) {
  return (
    <div className={`w-12 h-16 bg-gray-100 rounded-lg flex flex-col items-center justify-center shadow ${SUIT_COLORS[card.suit]}`}>
      <span className="text-sm font-bold leading-none text-gray-900">{card.rank === 'T' ? '10' : card.rank}</span>
      <span className="text-base leading-none">{SUIT_SYMBOLS[card.suit]}</span>
    </div>
  );
}

function CardBack() {
  return (
    <div className="w-12 h-16 bg-blue-800 rounded-lg border border-blue-600 shadow" />
  );
}

interface Props {
  cards: Card[];
  phase: string;
}

export default function CommunityCards({ cards, phase }: Props) {
  const slots = 5;

  return (
    <div className="flex gap-2 justify-center">
      {Array.from({ length: slots }).map((_, i) =>
        cards[i] ? (
          <CardFace key={i} card={cards[i]} />
        ) : (
          <CardBack key={i} />
        )
      )}
    </div>
  );
}
