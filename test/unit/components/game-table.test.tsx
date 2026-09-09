import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import GameTable, { ovalPosition, seatOrder } from '@/components/GameTable';
import HoleCards from '@/components/HoleCards';
import { revealsCards } from '@/components/PlayerSeat';
import SidePots from '@/components/SidePots';
import { formatMoney } from '@/lib/poker/money';
import type { GameState } from '@/lib/poker/types';
import { act, makeLobbyState, startGame } from '@/test/fixtures/poker-scenarios';

function seats(): HTMLElement[] {
  return [...screen.getByRole('list', { name: 'Seats' }).querySelectorAll('li')] as HTMLElement[];
}

function seatFor(playerId: string): HTMLElement {
  return screen.getByRole('list', { name: 'Seats' })
    .querySelector(`[data-player="${playerId}"]`) as HTMLElement;
}

/** Two pot tiers: one short stack all in pre-flop, two deeper players betting on. */
function twoPotTiers(): GameState {
  let state = startGame(makeLobbyState(3, { stacks: [100, 300, 300] }));
  state = act(state, 'all_in');
  state = act(state, 'call');
  state = act(state, 'call');
  state = act(state, 'bet', 100);
  state = act(state, 'call');
  return state;
}

describe('the table layout', () => {
  it('places every seat inside the oval', () => {
    for (const count of [2, 3, 4, 5, 6]) {
      for (let index = 0; index < count; index += 1) {
        const { x, y } = ovalPosition(index, count);
        expect(Number.parseFloat(x)).toBeGreaterThanOrEqual(10);
        expect(Number.parseFloat(x)).toBeLessThanOrEqual(90);
        expect(Number.parseFloat(y)).toBeGreaterThanOrEqual(10);
        expect(Number.parseFloat(y)).toBeLessThanOrEqual(90);
      }
    }
    // The first seat is the bottom centre, so the viewer sits at the near edge.
    expect(ovalPosition(0, 6)).toEqual({ x: '50.00%', y: '83.00%' });
  });

  it('rotates the order so the viewer comes first, in seat order after that', () => {
    const state = makeLobbyState(4);
    expect(seatOrder(state, 'p2').map((player) => player.id)).toEqual(['p2', 'p3', 'p0', 'p1']);
    expect(seatOrder(state, null).map((player) => player.id)).toEqual(['p0', 'p1', 'p2', 'p3']);
  });

  it('renders one seat per seated player and nothing twice', () => {
    const state = startGame(makeLobbyState(5));
    const { container } = render(<GameTable state={state} viewerId="p0" />);
    expect(seats()).toHaveLength(5);
    // One DOM for both layouts. Two rendered layouts would put every player in
    // the tree twice and read them out twice to a screen reader.
    for (const player of state.players) {
      expect(container.querySelectorAll(`[data-player="${player.id}"]`)).toHaveLength(1);
    }
  });
});

describe('what the seats say', () => {
  it('marks the button, the blinds and the player to act', () => {
    const state = startGame(makeLobbyState(3));
    render(<GameTable state={state} viewerId="p0" />);

    const button = state.players.find((player) => player.seat === state.buttonSeat)!;
    const small = state.players.find((player) => player.seat === state.smallBlindSeat)!;
    const big = state.players.find((player) => player.seat === state.bigBlindSeat)!;

    expect(within(seatFor(button.id)).getByTitle('Table position')).toHaveTextContent('D');
    expect(within(seatFor(small.id)).getByTitle('Table position')).toHaveTextContent('SB');
    expect(within(seatFor(big.id)).getByTitle('Table position')).toHaveTextContent('BB');

    const actor = seatFor(state.currentActorId!);
    expect(actor).toHaveAttribute('aria-current', 'true');
    expect(within(actor).getByText(/To act/)).toBeInTheDocument();
  });

  it('gives the heads-up button its small blind marker', () => {
    const state = startGame(makeLobbyState(2));
    render(<GameTable state={state} viewerId="p0" />);
    const button = state.players.find((player) => player.seat === state.buttonSeat)!;
    expect(within(seatFor(button.id)).getByTitle('Table position')).toHaveTextContent('D/SB');
  });

  it('shows each stack and each committed bet', () => {
    const state = startGame(makeLobbyState(3));
    render(<GameTable state={state} viewerId="p0" />);
    for (const player of state.players) {
      const seat = seatFor(player.id);
      expect(seat).toHaveTextContent(formatMoney(player.stack));
      if (player.streetContribution > 0) {
        expect(seat.querySelector('[data-committed]')).toHaveTextContent(formatMoney(player.streetContribution));
      }
    }
  });

  it('carries a word as well as a colour for every player status', () => {
    const base = startGame(makeLobbyState(3));
    const cases: [GameState['players'][number]['status'], string][] = [
      ['folded', 'Folded'],
      ['all_in', 'All in'],
      ['sitting_out', 'Sitting out'],
      ['waiting_next_hand', 'Next hand'],
      ['eliminated', 'Out'],
    ];
    for (const [status, word] of cases) {
      const state: GameState = {
        ...base,
        players: base.players.map((player) => (player.id === 'p1' ? { ...player, status } : player)),
      };
      const view = render(<GameTable state={state} viewerId="p0" />);
      expect(within(seatFor('p1')).getByText(new RegExp(word))).toBeInTheDocument();
      view.unmount();
    }
  });

  it('marks a player who has gone away', () => {
    const base = startGame(makeLobbyState(3));
    const state: GameState = {
      ...base,
      players: base.players.map((player) => (player.id === 'p1' ? { ...player, connected: false } : player)),
    };
    render(<GameTable state={state} viewerId="p0" />);
    expect(within(seatFor('p1')).getByText(/Away/)).toBeInTheDocument();
  });
});

describe('who may see which cards', () => {
  it('gives face-up black hole-card suits an explicit dark colour', () => {
    render(<HoleCards cards={[{ rank: 'A', suit: 's' }]} revealed />);

    expect(screen.getByText('♠')).toHaveClass('text-gray-900');
  });

  it('colours every face-up hole-card suit for contrast on the white face', () => {
    render(<HoleCards cards={[
      { rank: 'A', suit: 's' },
      { rank: 'K', suit: 'c' },
      { rank: 'Q', suit: 'h' },
      { rank: 'J', suit: 'd' },
    ]} revealed />);

    expect(screen.getByText('♠')).toHaveClass('text-gray-900');
    expect(screen.getByText('♣')).toHaveClass('text-gray-900');
    expect(screen.getByText('♥')).toHaveClass('text-red-600');
    expect(screen.getByText('♦')).toHaveClass('text-red-600');
  });

  it('keeps explicit suit colours on small and large hole cards', () => {
    render(
      <>
        <HoleCards cards={[{ rank: 'A', suit: 's' }]} revealed size="sm" label="Small" />
        <HoleCards cards={[{ rank: 'A', suit: 'h' }]} revealed size="lg" label="Large" />
      </>,
    );

    expect(screen.getByRole('img', { name: 'ace of spades' })).toHaveClass('w-8', 'h-11');
    expect(screen.getByText('♠')).toHaveClass('text-gray-900');
    expect(screen.getByRole('img', { name: 'ace of hearts' })).toHaveClass('w-16', 'h-22');
    expect(screen.getByText('♥')).toHaveClass('text-red-600');
  });

  it('keeps hidden hole cards as unchanged blue backs', () => {
    const { container } = render(<HoleCards cards={[
      { rank: 'A', suit: 's' },
      { rank: 'A', suit: 'h' },
    ]} revealed={false} size="lg" />);

    expect(container.querySelectorAll('[data-card="back"]')).toHaveLength(2);
    expect(container.querySelector('[data-card="As"]')).not.toBeInTheDocument();
    for (const back of container.querySelectorAll('[data-card="back"]')) {
      expect(back).toHaveClass('w-16', 'h-22', 'border-blue-700', 'bg-blue-900');
    }
  });

  it('shows the viewer their own hand and nobody else’s', () => {
    const state = startGame(makeLobbyState(3));
    render(<GameTable state={state} viewerId="p0" />);
    expect(seatFor('p0').querySelector('[data-hole-cards]')).toHaveAttribute('data-hole-cards', 'revealed');
    expect(seatFor('p1').querySelector('[data-hole-cards]')).toHaveAttribute('data-hole-cards', 'hidden');
    expect(seatFor('p2').querySelector('[data-hole-cards]')).toHaveAttribute('data-hole-cards', 'hidden');
  });

  it('shows a spectator nothing at all while the hand runs', () => {
    const state = startGame(makeLobbyState(3));
    render(<GameTable state={state} viewerId={null} />);
    for (const id of ['p0', 'p1', 'p2']) {
      expect(seatFor(id).querySelector('[data-hole-cards]')).toHaveAttribute('data-hole-cards', 'hidden');
    }
  });

  it('exposes every contender once the hand settles at a showdown', () => {
    let state = startGame(makeLobbyState(2));
    // Heads up: the button calls, the big blind checks, then both check down.
    state = act(state, 'call');
    state = act(state, 'check');
    for (let street = 0; street < 3; street += 1) {
      state = act(state, 'check');
      state = act(state, 'check');
    }
    expect(state.phase).toBe('settled');
    expect(state.settlement?.reason).toBe('showdown');
    for (const id of state.settlement!.revealOrder) {
      const player = state.players.find((candidate) => candidate.id === id)!;
      expect(revealsCards(state, player, null)).toBe(true);
    }
  });

  it('exposes nobody when everyone else folded', () => {
    let state = startGame(makeLobbyState(3));
    state = act(state, 'fold');
    state = act(state, 'fold');
    expect(state.phase).toBe('settled');
    expect(state.settlement?.reason).toBe('fold');
    expect(state.settlement?.revealOrder).toEqual([]);
    for (const player of state.players) {
      expect(revealsCards(state, player, null)).toBe(false);
    }
  });
});

describe('the pots', () => {
  it('names every tier and who is eligible for it', () => {
    const state = twoPotTiers();
    expect(state.pots).toHaveLength(2);
    render(<SidePots state={state} />);

    const list = screen.getByRole('region', { name: 'Pots' });
    expect(list.querySelector('[data-total-pot]')).toHaveTextContent(
      formatMoney(state.pots.reduce((sum, pot) => sum + pot.amount, 0)),
    );
    expect(within(list).getByText('Main pot')).toBeInTheDocument();
    expect(within(list).getByText('Side pot 1')).toBeInTheDocument();

    const side = list.querySelector('[data-pot="pot-1"]')!;
    expect(side).toHaveTextContent(formatMoney(state.pots[1].amount));
    // The short stack contributed to the main pot only, so the side pot names
    // the two players who can still win it.
    expect(side).not.toHaveTextContent('Player p0');
  });

  it('shows one total and no tier list when everyone has matched', () => {
    // Unequal blinds are themselves two tiers, so this needs a street where
    // every contribution is level: the flop, after both blinds were called.
    let state = startGame(makeLobbyState(3));
    state = act(state, 'call');
    state = act(state, 'call');
    state = act(state, 'check');
    const { container } = render(<SidePots state={state} />);
    expect(state.pots).toHaveLength(1);
    expect(screen.queryByText('Side pot 1')).not.toBeInTheDocument();
    expect(container.querySelectorAll('[data-pot]')).toHaveLength(0);
    expect(container.querySelector('[data-total-pot]')).toHaveTextContent(formatMoney(state.pots[0].amount));
  });
});
