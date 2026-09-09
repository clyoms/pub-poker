import type { Card, GamePhase } from '@/lib/poker/types';

const SUIT_SYMBOLS: Record<string, string> = { s: '♠', h: '♥', d: '♦', c: '♣' };
const SUIT_NAMES: Record<string, string> = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
const SUIT_COLORS: Record<string, string> = {
  s: 'text-gray-900', h: 'text-red-600', d: 'text-red-600', c: 'text-gray-900',
};

const RANK_NAMES: Record<string, string> = {
  T: '10', J: 'jack', Q: 'queen', K: 'king', A: 'ace',
};

/** "ace of spades", so a screen reader never has to read out a suit glyph. */
export function describeCard(card: Card): string {
  return `${RANK_NAMES[card.rank] ?? card.rank} of ${SUIT_NAMES[card.suit]}`;
}

export function CardFace({ card, size = 'md' }: { card: Card; size?: 'sm' | 'md' | 'lg' }) {
  const box = size === 'lg' ? 'w-16 h-22 text-xl' : size === 'sm' ? 'w-8 h-11 text-[11px]' : 'w-11 h-15 text-sm';
  return (
    <span
      role="img"
      aria-label={describeCard(card)}
      data-card={`${card.rank}${card.suit}`}
      className={`${box} ${SUIT_COLORS[card.suit]} inline-flex flex-col items-center justify-center rounded-md bg-gray-100 font-bold leading-none shadow`}
    >
      <span aria-hidden="true">{card.rank === 'T' ? '10' : card.rank}</span>
      <span aria-hidden="true" className="leading-none">{SUIT_SYMBOLS[card.suit]}</span>
    </span>
  );
}

export function CardBack({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const box = size === 'lg' ? 'w-16 h-22' : size === 'sm' ? 'w-8 h-11' : 'w-11 h-15';
  return (
    <span
      aria-hidden="true"
      data-card="back"
      className={`${box} inline-block rounded-md border border-blue-700 bg-blue-900 shadow`}
    />
  );
}

interface Props {
  cards: Card[];
  phase: GamePhase;
}

const PHASE_LABEL: Partial<Record<GamePhase, string>> = {
  preflop: 'No community cards yet',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
  showdown: 'Showdown',
  settled: 'Hand settled',
};

/**
 * The board, always five slots wide.
 *
 * Fixed slots stop the table jumping when the turn and river land, which the
 * layout-shift budget in the performance contract cares about.
 */
export default function CommunityCards({ cards, phase }: Props) {
  return (
    <div
      role="group"
      aria-label={`Community cards. ${PHASE_LABEL[phase] ?? 'Waiting'}`}
      className="flex justify-center gap-1.5"
    >
      {Array.from({ length: 5 }).map((_, index) => (
        cards[index]
          ? <CardFace key={index} card={cards[index]} />
          : <CardBack key={index} />
      ))}
    </div>
  );
}
