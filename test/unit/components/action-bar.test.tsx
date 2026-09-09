import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ActionBar, { presetsFor } from '@/components/ActionBar';
import { formatMoney } from '@/lib/poker/money';
import { getLegalActions } from '@/lib/poker/rules';
import type { GameState } from '@/lib/poker/types';
import { act, makeLobbyState, startGame } from '@/test/fixtures/poker-scenarios';

function renderBar(state: GameState, playerId: string, busy = false) {
  const onAct = vi.fn();
  const view = render(<ActionBar state={state} playerId={playerId} busy={busy} onAct={onAct} />);
  return { view, onAct };
}

/** Three funded players, the pre-flop actor facing the big blind. */
function facingABet(): GameState {
  return startGame(makeLobbyState(3));
}

/** The same table on the flop, where nobody owes anything. */
function nobodyOwesAnything(): GameState {
  let state = facingABet();
  state = act(state, 'call');
  state = act(state, 'call');
  state = act(state, 'check');
  return state;
}

describe('the action bar reads the engine and nothing else', () => {
  it('offers exactly the actions getLegalActions allows, facing a bet', () => {
    const state = facingABet();
    const actor = state.currentActorId!;
    const legal = getLegalActions(state, actor);
    renderBar(state, actor);

    expect(legal.check.enabled).toBe(false);
    expect(screen.queryByRole('button', { name: /^Check$/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Call ${formatMoney(legal.callAmount)}` })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Fold' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^Raise to/ })).toBeEnabled();
  });

  it('offers check and bet when the street is unopened', () => {
    const state = nobodyOwesAnything();
    const actor = state.currentActorId!;
    renderBar(state, actor);

    expect(screen.getByRole('button', { name: 'Check' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^Bet/ })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /^Call/ })).not.toBeInTheDocument();
  });

  it('shows the owed amount, the call, the stack and the raise boundaries', () => {
    const state = facingABet();
    const actor = state.currentActorId!;
    const legal = getLegalActions(state, actor);
    const { view } = renderBar(state, actor);

    expect(view.container.querySelector('[data-owed]')).toHaveTextContent(formatMoney(legal.amountOwed));
    expect(view.container.querySelector('[data-call]')).toHaveTextContent(formatMoney(legal.callAmount));
    expect(view.container.querySelector('[data-stack]')).toHaveTextContent(formatMoney(legal.effectiveStack));
    expect(view.container.querySelector('[data-min]')).toHaveTextContent(formatMoney(legal.raise.minTotal!));
    expect(view.container.querySelector('[data-max]')).toHaveTextContent(formatMoney(legal.raise.maxTotal!));
  });

  it('gives a written reason for every action it refuses', () => {
    // A stack too short to raise: the engine refuses bet and raise, and says why.
    const state = startGame(makeLobbyState(3, { stacks: [30, 2_000, 2_000] }));
    const actor = state.currentActorId!;
    const legal = getLegalActions(state, actor);
    const { view } = renderBar(state, actor);

    expect(legal.raise.enabled).toBe(false);
    expect(screen.getByRole('button', { name: /^All in/ })).toBeEnabled();
    // Bet, raise and check all have no button here, and every one of them
    // still says why in the list underneath.
    const reasons = view.container.querySelector('[aria-label="Unavailable actions"]')!;
    expect(reasons).toHaveTextContent(legal.bet.reason!);
    expect(reasons).toHaveTextContent(legal.raise.reason!);
    expect(reasons).toHaveTextContent(legal.check.reason!);
  });

  it('submits the action and its amount, and nothing while a command is in flight', async () => {
    const user = userEvent.setup();
    const state = facingABet();
    const actor = state.currentActorId!;
    const { onAct } = renderBar(state, actor);

    await user.click(screen.getByRole('button', { name: /^Call/ }));
    expect(onAct).toHaveBeenCalledWith('call', undefined);

    const legal = getLegalActions(state, actor);
    await user.click(screen.getByRole('button', { name: /^Raise to/ }));
    expect(onAct).toHaveBeenLastCalledWith('raise', legal.raise.minTotal);
  });

  it('disables every control while a command is committing', () => {
    const state = facingABet();
    renderBar(state, state.currentActorId!, true);
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
    expect(screen.getByText('Sending…')).toBeInTheDocument();
  });

  it('says nothing about acting when it is somebody else’s turn', () => {
    const state = facingABet();
    const waiting = state.players.find((player) => player.id !== state.currentActorId)!;
    renderBar(state, waiting.id);
    const actorName = state.players.find((player) => player.id === state.currentActorId)!.name;
    expect(screen.getByText(`Waiting for ${actorName}`)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('the sizing presets', () => {
  it('never leaves the legal range the engine gave', () => {
    const state = facingABet();
    const actor = state.currentActorId!;
    const legal = getLegalActions(state, actor);
    const presets = presetsFor(state, legal, legal.raise);

    expect(presets.map((preset) => preset.id)).toEqual(['min', 'half', 'three-quarter', 'pot', 'all-in']);
    for (const preset of presets) {
      expect(preset.total).toBeGreaterThanOrEqual(legal.raise.minTotal!);
      expect(preset.total).toBeLessThanOrEqual(legal.raise.maxTotal!);
      expect(Number.isSafeInteger(preset.total)).toBe(true);
    }
    expect(presets[0].total).toBe(legal.raise.minTotal);
    expect(presets[4].total).toBe(legal.raise.maxTotal);
  });

  it('returns nothing when no sized action is available', () => {
    const state = startGame(makeLobbyState(3, { stacks: [30, 2_000, 2_000] }));
    const actor = state.currentActorId!;
    const legal = getLegalActions(state, actor);
    expect(presetsFor(state, legal, legal.raise)).toEqual([]);
  });

  it('moves the amount when a preset is pressed', async () => {
    const user = userEvent.setup();
    const state = facingABet();
    const actor = state.currentActorId!;
    const legal = getLegalActions(state, actor);
    const { view, onAct } = renderBar(state, actor);

    const potPreset = view.container.querySelector('[data-preset="pot"]') as HTMLElement;
    await user.click(potPreset);
    await user.click(screen.getByRole('button', { name: /^Raise to/ }));

    const expected = presetsFor(state, legal, legal.raise).find((preset) => preset.id === 'pot')!.total;
    expect(onAct).toHaveBeenLastCalledWith('raise', expected);
  });
});

describe('the slider', () => {
  it('is bound to the engine boundaries and labelled', () => {
    const state = facingABet();
    const actor = state.currentActorId!;
    const legal = getLegalActions(state, actor);
    renderBar(state, actor);

    const slider = screen.getByLabelText(/Raise to/) as HTMLInputElement;
    expect(slider.min).toBe(String(legal.raise.minTotal));
    expect(slider.max).toBe(String(legal.raise.maxTotal));
    expect(slider.value).toBe(String(legal.raise.minTotal));
  });

  it('resets to the new minimum when the street moves on', () => {
    const state = facingABet();
    const actor = state.currentActorId!;
    const { view } = renderBar(state, actor);

    const next = nobodyOwesAnything();
    view.rerender(<ActionBar state={next} playerId={next.currentActorId!} busy={false} onAct={vi.fn()} />);
    const legal = getLegalActions(next, next.currentActorId!);
    expect((screen.getByLabelText(/^Bet/) as HTMLInputElement).value).toBe(String(legal.bet.minTotal));
  });
});

describe('every player status the bar can meet', () => {
  it('explains itself rather than showing dead buttons', () => {
    for (const status of ['folded', 'all_in', 'sitting_out', 'waiting_next_hand', 'eliminated'] as const) {
      const state = facingABet();
      const other = state.players.find((player) => player.id !== state.currentActorId)!;
      const patched: GameState = {
        ...state,
        players: state.players.map((player) => (player.id === other.id ? { ...player, status } : player)),
      };
      const { view } = renderBar(patched, other.id);
      expect(within(view.container).getByRole('region', { name: 'Your action' })).toBeInTheDocument();
      expect(within(view.container).queryByRole('button')).not.toBeInTheDocument();
      view.unmount();
    }
  });
});
