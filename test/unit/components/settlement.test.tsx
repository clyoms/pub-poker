import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ActionHistory from '@/components/ActionHistory';
import GameSummary, { cashOutRows, summaryText } from '@/components/GameSummary';
import HandHistory from '@/components/HandHistory';
import PotAwardSequence from '@/components/PotAwardSequence';
import ShowdownReveal, { revealOrderFor } from '@/components/ShowdownReveal';
import WinnerAnnouncement from '@/components/WinnerAnnouncement';
import { createDeck } from '@/lib/poker/deck';
import { applyCommand } from '@/lib/poker/engine';
import { asChipAmount, formatMoney } from '@/lib/poker/money';
import type { GameState, Settlement } from '@/lib/poker/types';
import { act, makeLobbyState, startGame } from '@/test/fixtures/poker-scenarios';

function nextHand(state: GameState): GameState {
  const result = applyCommand(
    state,
    { type: 'NEXT_HAND', commandId: `next-${state.stateVersion}`, expectedVersion: state.stateVersion },
    { nowIso: '2026-09-08T12:00:00.000Z', shuffledDeck: createDeck() },
  );
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.state;
}

/** Three players, two fold, the last one takes it without showing. */
function foldWin(): GameState {
  let state = startGame(makeLobbyState(3));
  state = act(state, 'fold');
  state = act(state, 'fold');
  return state;
}

/** Heads up, checked down to the river and settled at a showdown. */
function showdownWin(): GameState {
  let state = startGame(makeLobbyState(2));
  state = act(state, 'call');
  state = act(state, 'check');
  for (let street = 0; street < 3; street += 1) {
    state = act(state, 'check');
    state = act(state, 'check');
  }
  return state;
}

/** A crafted settlement: two tiers, different winners, and an odd cent. */
function craftedSettlement(): { state: GameState; settlement: Settlement } {
  const state = makeLobbyState(3);
  const settlement: Settlement = {
    reason: 'showdown',
    awards: [
      {
        potId: 'pot-0',
        label: 'Main pot',
        amount: asChipAmount(201),
        winnerIds: ['p0', 'p1'],
        shares: { p0: asChipAmount(101), p1: asChipAmount(100) },
        oddChipRecipientIds: ['p0'],
        handDescriptions: { p0: 'Two Pair, Kings and Fours', p1: 'Two Pair, Kings and Fours' },
      },
      {
        potId: 'pot-1',
        label: 'Side pot 1',
        amount: asChipAmount(400),
        winnerIds: ['p2'],
        shares: { p2: asChipAmount(400) },
        oddChipRecipientIds: [],
        handDescriptions: { p2: 'Flush, Ace High' },
      },
    ],
    winnerIds: ['p0', 'p1', 'p2'],
    contenderIds: ['p0', 'p1', 'p2'],
    revealOrder: ['p1', 'p2', 'p0'],
    settledAt: '2026-09-08T12:00:00.000Z',
  };
  return { state: { ...state, phase: 'settled', settlement }, settlement };
}

describe('the pot award sequence', () => {
  it('renders every pot in the order the engine committed it', () => {
    const { state, settlement } = craftedSettlement();
    const { container } = render(<PotAwardSequence state={state} settlement={settlement} />);
    const awards = [...container.querySelectorAll('[data-award]')].map((node) => node.getAttribute('data-award'));
    expect(awards).toEqual(['pot-0', 'pot-1']);
  });

  it('names tied winners, their shares and the hand each of them made', () => {
    const { state, settlement } = craftedSettlement();
    const { container } = render(<PotAwardSequence state={state} settlement={settlement} />);
    const main = container.querySelector('[data-award="pot-0"]')!;
    expect(main).toHaveTextContent('Split between Player p0, Player p1');
    expect(main.querySelector('[data-share="p0"]')).toHaveTextContent(formatMoney(101));
    expect(main.querySelector('[data-share="p1"]')).toHaveTextContent(formatMoney(100));
    expect(main).toHaveTextContent('Two Pair, Kings and Fours');
  });

  it('says who received the odd cent and why', () => {
    const { state, settlement } = craftedSettlement();
    const { container } = render(<PotAwardSequence state={state} settlement={settlement} />);
    const odd = container.querySelector('[data-award="pot-0"] [data-odd-chip]')!;
    expect(odd).toHaveTextContent('Player p0');
    expect(odd).toHaveTextContent('clockwise from the button');
    expect(container.querySelector('[data-award="pot-1"] [data-odd-chip]')).toBeNull();
  });

  it('gives a side pot its own winner', () => {
    const { state, settlement } = craftedSettlement();
    const { container } = render(<PotAwardSequence state={state} settlement={settlement} />);
    const side = container.querySelector('[data-award="pot-1"]')!;
    expect(side).toHaveTextContent('Won by Player p2');
    expect(side.querySelector('[data-award-amount]')).toHaveTextContent(formatMoney(400));
  });
});

describe('the winner panel', () => {
  it('says everybody else folded, and never exposes a card', () => {
    const state = foldWin();
    render(<WinnerAnnouncement state={state} countdownSeconds={null} />);
    expect(screen.getByText(/everybody else folded/i)).toBeInTheDocument();
    expect(state.settlement!.revealOrder).toEqual([]);
  });

  it('names the winner of a showdown and the stacks after it', () => {
    const state = showdownWin();
    const { container } = render(<WinnerAnnouncement state={state} countdownSeconds={null} />);
    for (const player of state.players) {
      expect(container.querySelector(`[data-final-stack="${player.id}"]`)).toHaveTextContent(formatMoney(player.stack));
    }
    expect(screen.getByRole('region', { name: 'Hand result' })).toBeInTheDocument();
  });

  it('restores the same result after a refresh', () => {
    const state = showdownWin();
    const first = render(<WinnerAnnouncement state={state} countdownSeconds={null} />);
    const before = first.container.innerHTML;
    first.unmount();
    const second = render(<WinnerAnnouncement state={state} countdownSeconds={null} />);
    expect(second.container.innerHTML).toBe(before);
  });

  it('closes itself when the countdown runs out', async () => {
    const onDismiss = vi.fn();
    const state = showdownWin();
    render(<WinnerAnnouncement state={state} countdownSeconds={1} onDismiss={onDismiss} />);
    expect(screen.getByRole('button', { name: 'Dismiss (1)' })).toBeInTheDocument();
    await waitFor(() => expect(onDismiss).toHaveBeenCalledTimes(1), { timeout: 4_000 });
  });

  it('can be dismissed by hand', async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    const state = showdownWin();
    render(<WinnerAnnouncement state={state} countdownSeconds={null} onDismiss={onDismiss} />);
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('the showdown reveal', () => {
  it('follows the order the engine recorded', () => {
    const { state, settlement } = craftedSettlement();
    const { container } = render(<ShowdownReveal state={state} />);
    const order = [...container.querySelectorAll('[data-reveal-position]')]
      .map((node) => node.getAttribute('data-player'));
    expect(order).toEqual(settlement.revealOrder);
    expect(revealOrderFor(state).map((player) => player.id)).toEqual(settlement.revealOrder);
  });

  it('shows nothing when the hand ended on a fold', () => {
    const state = foldWin();
    const { container } = render(<ShowdownReveal state={state} />);
    expect(container.firstChild).toBeNull();
  });
});

describe('the settlement record itself', () => {
  it('logs pot awards as their own events, never as a bet', () => {
    const state = showdownWin();
    const awards = state.actionHistory.filter((event) => event.type === 'pot_awarded');
    expect(awards.length).toBeGreaterThan(0);
    for (const award of awards) expect(award.action).toBeUndefined();
    expect(state.actionHistory.some((event) => event.type === 'hand_settled')).toBe(true);
  });

  it('keeps every finished hand in the history', () => {
    let state = foldWin();
    expect(state.handHistory).toHaveLength(1);
    state = nextHand(state);
    state = act(state, 'fold');
    state = act(state, 'fold');
    expect(state.handHistory).toHaveLength(2);

    render(<HandHistory state={state} />);
    const rows = screen.getByRole('list', { name: 'Hand history' }).querySelectorAll(':scope > li');
    expect(rows).toHaveLength(2);
    // Newest first.
    expect(rows[0].getAttribute('data-hand-summary')).toBe('2');
  });

  it('offers earlier hands behind a disclosure in the action history', async () => {
    const user = userEvent.setup();
    let state = foldWin();
    state = nextHand(state);
    state = act(state, 'fold');
    state = act(state, 'fold');

    render(<ActionHistory state={state} />);
    const disclosure = screen.getByText('Earlier hands (1)');
    await user.click(disclosure);
    expect(screen.getByText('Hand 1')).toBeInTheDocument();
  });
});

describe('the cash-out summary', () => {
  it('reconciles every player and totals to zero', () => {
    const state = showdownWin();
    const rows = cashOutRows(state);
    for (const row of rows) {
      expect(row.net).toBe(row.finalStack - row.totalPaidIn);
    }
    expect(rows.reduce((sum, row) => sum + row.net, 0)).toBe(0);
  });

  it('counts every rebuy a player made', () => {
    const base = showdownWin();
    const state: GameState = {
      ...base,
      players: base.players.map((player) => (player.id === 'p1'
        ? {
          ...player,
          buyIns: 3,
          totalBuyIn: asChipAmount(player.totalBuyIn + 4_000),
          stack: asChipAmount(player.stack + 4_000),
        }
        : player)),
    };
    const { container } = render(<GameSummary state={state} />);
    const row = container.querySelector('[data-cashout="p1"]')!;
    expect(row).toHaveTextContent('3');
    expect(container.querySelector('[data-net-total]')).toHaveTextContent(formatMoney(0));
  });

  it('produces text a person can paste into a message', () => {
    const state = showdownWin();
    const text = summaryText(state);
    for (const player of state.players) expect(text).toContain(player.name);
    expect(text).toContain('paid in');
    expect(text).toContain(`Table ${state.roomId}`);
  });

  it('copies the result to the clipboard', async () => {
    // userEvent installs its own clipboard stub during setup, so the spy has to
    // go in afterwards or it is replaced before the click lands.
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const state = showdownWin();
    render(<GameSummary state={state} />);
    await user.click(screen.getByRole('button', { name: /^Copy the result/ }));
    expect(writeText).toHaveBeenCalledWith(summaryText(state));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('survives a browser that refuses clipboard access', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const state = showdownWin();
    const { container } = render(<GameSummary state={state} />);
    await user.click(screen.getByRole('button', { name: /^Copy the result/ }));
    expect(within(container).getByText(/paid in/)).toBeInTheDocument();
  });
});
