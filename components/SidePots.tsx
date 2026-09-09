import { formatMoney } from '@/lib/poker/money';
import type { GameState } from '@/lib/poker/types';

interface Props {
  state: GameState;
}

/**
 * Every pot tier, named and with its eligible players listed.
 *
 * A side pot that is invisible is a side pot somebody will argue about. The
 * tiers come straight from the committed state, so the screen cannot invent
 * one the settlement will not honour.
 */
export default function SidePots({ state }: Props) {
  const nameOf = (id: string) => state.players.find((player) => player.id === id)?.name ?? id;
  const pots = state.pots;
  if (pots.length === 0) return null;

  const total = pots.reduce((sum, pot) => sum + pot.amount, 0);

  return (
    <section aria-label="Pots" className="flex flex-col items-center gap-1">
      <p className="text-[10px] uppercase tracking-widest text-gray-400">Pot</p>
      <p data-total-pot className="text-xl font-bold text-yellow-300">{formatMoney(total)}</p>
      {pots.length > 1 && (
        <ul className="flex flex-col items-center gap-0.5 text-[11px] text-gray-400">
          {pots.map((pot) => (
            <li key={pot.id} data-pot={pot.id}>
              <span className="text-gray-300">{pot.label}</span>{' '}
              <span className="font-mono text-yellow-200">{formatMoney(pot.amount)}</span>{' '}
              <span className="text-gray-400">
                ({pot.eligiblePlayerIds.map(nameOf).join(', ') || 'no eligible player'})
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
