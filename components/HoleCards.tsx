'use client';

import type { Card } from '@/lib/poker/types';
import { CardBack, CardFace, describeCard } from '@/components/CommunityCards';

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
        : cards.map((card, index) => <CardFace key={index} card={card} size={size} />)}
    </span>
  );
}
