'use client';

import type { Card } from '@/lib/poker/types';
import { CardBack, describeCard } from '@/components/CommunityCards';

const SUIT_SYMBOLS: Record<Card['suit'], string> = { s: '♠', h: '♥', d: '♦', c: '♣' };
const SUIT_COLORS: Record<Card['suit'], string> = {
  s: 'text-gray-900', h: 'text-red-600', d: 'text-red-600', c: 'text-gray-900',
};

function HoleCardFace({ card, size }: { card: Card; size: NonNullable<Props['size']> }) {
  const box = size === 'lg' ? 'w-16 h-22 text-xl' : size === 'sm' ? 'w-8 h-11 text-[11px]' : 'w-11 h-15 text-sm';
  return (
    <span
      role="img"
      aria-label={describeCard(card)}
      data-card={`${card.rank}${card.suit}`}
      className={`${box} inline-flex flex-col items-center justify-center rounded-md bg-gray-100 font-bold leading-none shadow`}
    >
      <span aria-hidden="true" className={SUIT_COLORS[card.suit]}>{card.rank === 'T' ? '10' : card.rank}</span>
      <span aria-hidden="true" className={`${SUIT_COLORS[card.suit]} leading-none`}>{SUIT_SYMBOLS[card.suit]}</span>
    </span>
  );
}

interface Props {
  cards: Card[];
  /** True when this viewer is allowed to see the faces. */
  revealed: boolean;
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}

/**
 * Two cards, face up or face down.
 *
 * The component never decides who may look. The caller passes `revealed`,
 * which comes from the committed game state, so a spectator screen and a
 * player screen cannot disagree about what is exposed.
 */
export default function HoleCards({ cards, revealed, size = 'md', label }: Props) {
  const description = revealed && cards.length > 0
    ? cards.map(describeCard).join(' and ')
    : 'face down';
  return (
    <span
      className="inline-flex justify-center gap-1"
      data-hole-cards={revealed ? 'revealed' : 'hidden'}
      aria-label={`${label ? `${label}: ` : ''}${description}`}
      role="group"
    >
      {cards.length === 0 || !revealed
        ? [0, 1].map((index) => <CardBack key={index} size={size} />)
        : cards.map((card, index) => <HoleCardFace key={index} card={card} size={size} />)}
    </span>
  );
}
