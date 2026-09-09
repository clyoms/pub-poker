import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { applyCommand } from '@/lib/poker/engine';
import { asChipAmount } from '@/lib/poker/money';
import { startBlockers } from '@/lib/poker/rules';
import type { BlindLevel, GameCommand, GameState } from '@/lib/poker/types';
import Lobby from '@/components/Lobby';
import { makeLobbyState, startGame } from '@/test/fixtures/poker-scenarios';

function renderLobby(state: GameState, options: { myId?: string; isHost?: boolean } = {}) {
  const onHostAction = vi.fn();
  const onSeatAction = vi.fn();
  const onReady = vi.fn();
  const view = render(
    <Lobby
      state={state}
      myId={options.myId ?? 'p0'}
      isHost={options.isHost ?? true}
      onHostAction={onHostAction}
      onSeatAction={onSeatAction}
      onReady={onReady}
    />,
  );
  return { view, onHostAction, onSeatAction, onReady };
}

function seat(index: number): HTMLElement {
  return screen.getByRole('list', { name: 'Seats' }).querySelectorAll('li')[index] as HTMLElement;
}

// Omit does not distribute over a union, so spelling it out keeps every
// command's own fields rather than collapsing to the fields they all share.
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type CommandBody = DistributiveOmit<GameCommand, 'commandId' | 'expectedVersion'>;

function run(state: GameState, command: CommandBody): GameState {
  const result = applyCommand(
    state,
    { ...command, commandId: `c${state.stateVersion}`, expectedVersion: state.stateVersion } as GameCommand,
    { nowIso: '2026-09-07T12:00:00.000Z' },
  );
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.state;
}

describe('the seat map', () => {
  it('always shows six seats, however many people have arrived', () => {
    for (const count of [1, 2, 6]) {
      const { view } = renderLobby(makeLobbyState(count));
      expect(screen.getByRole('list', { name: 'Seats' }).querySelectorAll('li')).toHaveLength(6);
      expect(screen.getByText(`Players (${count}/6)`)).toBeInTheDocument();
      view.unmount();
    }
  });

  it('gives every participant state a word as well as an icon', () => {
    const state = makeLobbyState(5);
    state.players[1].ready = false;
    state.players[2].connected = false;
    state.players[3].status = 'sitting_out';
    state.players[4].status = 'waiting_next_hand';
    renderLobby(state);

    expect(within(seat(0)).getByText('Ready')).toBeInTheDocument();
    expect(within(seat(1)).getByText('Not ready')).toBeInTheDocument();
    expect(within(seat(2)).getByText('Away')).toBeInTheDocument();
    expect(within(seat(3)).getByText('Sitting out')).toBeInTheDocument();
    expect(within(seat(4)).getByText('Next hand')).toBeInTheDocument();
    expect(seat(5)).toHaveAttribute('data-seat-state', 'empty');
  });

  it('says a player has no chips rather than calling them ready', () => {
    const state = makeLobbyState(2, { stacks: [2_000, 0] });
    renderLobby(state);
    expect(within(seat(1)).getByText('No chips')).toBeInTheDocument();
  });
});

describe('start blockers', () => {
  it('names every reason, and none at all when the table is valid', () => {
    expect(startBlockers(makeLobbyState(2))).toEqual([]);

    const notReady = makeLobbyState(2);
    notReady.players[1].ready = false;
    const reasons = startBlockers(notReady);
    expect(reasons[0]).toBe('Two players must be ready and funded. 1 of 2 can play.');
    expect(reasons).toContain('1 has not said they are ready.');

    const broke = makeLobbyState(2, { stacks: [2_000, 0] });
    expect(startBlockers(broke)).toContain('1 has no chips left and needs a rebuy.');

    const alone = makeLobbyState(1);
    expect(startBlockers(alone)[0]).toBe('Two players must be ready and funded. 1 of 1 can play.');
  });

  it('shows the blockers beside a Start button that is disabled for the same reason', () => {
    const state = makeLobbyState(2);
    state.players[1].ready = false;
    renderLobby(state);

    const start = screen.getByRole('button', { name: 'Start the game' });
    expect(start).toBeDisabled();
    const waiting = screen.getByRole('region', { name: 'Why the game has not started' });
    expect(within(waiting).getByText('1 has not said they are ready.')).toBeInTheDocument();
  });

  it('enables Start and hides the blocker list on a valid table', () => {
    renderLobby(makeLobbyState(2));
    expect(screen.getByRole('button', { name: 'Start the game' })).toBeEnabled();
    expect(screen.queryByRole('region', { name: 'Why the game has not started' })).not.toBeInTheDocument();
  });
});

describe('host and player controls', () => {
  it('shows host controls to the host and none to anybody else', () => {
    const { view } = renderLobby(makeLobbyState(2), { myId: 'p1', isHost: false });
    expect(screen.queryByRole('region', { name: 'Host controls' })).not.toBeInTheDocument();
    expect(screen.getByText('Waiting for the host…')).toBeInTheDocument();
    view.unmount();

    renderLobby(makeLobbyState(2));
    expect(screen.getByRole('region', { name: 'Host controls' })).toBeInTheDocument();
  });

  it('offers only the free seats when moving somebody, and none when the table is full', async () => {
    const user = userEvent.setup();
    const { onSeatAction } = renderLobby(makeLobbyState(3));
    const move = within(seat(1)).getByLabelText('Move to');
    expect(within(move).getAllByRole('option').map((option) => option.textContent))
      .toEqual(['Seat…', '4', '5', '6']);

    // Seats are shown one-based and held zero-based, so pick the option itself
    // rather than a bare string, which matches a value or a label either way.
    await user.selectOptions(move, within(move).getByRole('option', { name: '4' }));
    expect(onSeatAction).toHaveBeenCalledWith({ type: 'MOVE', playerId: 'p1', seat: 3 });

    await user.click(within(seat(1)).getByRole('button', { name: 'Remove Player p1' }));
    expect(onSeatAction).toHaveBeenCalledWith({ type: 'REMOVE', playerId: 'p1' });
  });

  it('gives the host no seat controls over their own seat', () => {
    renderLobby(makeLobbyState(2));
    expect(within(seat(0)).queryByLabelText('Move to')).not.toBeInTheDocument();
    expect(within(seat(1)).getByLabelText('Move to')).toBeInTheDocument();
  });

  it('lets a player sit out and come back with one control', async () => {
    const user = userEvent.setup();
    const { onReady } = renderLobby(makeLobbyState(2));
    await user.click(screen.getByRole('button', { name: 'Sit this one out' }));
    expect(onReady).toHaveBeenCalledWith(false);

    const notReady = makeLobbyState(2);
    notReady.players[0].ready = false;
    const second = renderLobby(notReady);
    await user.click(screen.getByRole('button', { name: 'I am ready' }));
    expect(second.onReady).toHaveBeenCalledWith(true);
  });

  it('reaches every control from the keyboard alone', async () => {
    const user = userEvent.setup();
    const { onHostAction } = renderLobby(makeLobbyState(2));
    screen.getByRole('button', { name: 'Copy the join link' }).focus();
    // Tab forward until the Start button has focus, then press it. Anything
    // unreachable by Tab would never arrive.
    for (let step = 0; step < 30; step += 1) {
      if (document.activeElement === screen.getByRole('button', { name: 'Start the game' })) break;
      await user.tab();
    }
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Start the game' }));
    await user.keyboard('{Enter}');
    expect(onHostAction).toHaveBeenCalledWith('START_HAND');
  });
});

describe('the table rules panel', () => {
  it('reads the settings the engine will actually use', () => {
    const state = makeLobbyState(2, { settings: { ante: asChipAmount(25), rebuyPolicy: 'closed', registrationOpen: false } });
    renderLobby(state);
    const rules = screen.getByRole('region', { name: 'Table rules' });
    expect(within(rules).getByText('€20.00')).toBeInTheDocument();
    expect(within(rules).getByText('€0.25 / €0.50')).toBeInTheDocument();
    expect(within(rules).getByText('Not allowed')).toBeInTheDocument();
    expect(within(rules).getByText('Closed')).toBeInTheDocument();
    expect(within(rules).getByText('Fixed blinds')).toBeInTheDocument();
    expect(screen.getByText('registration closed')).toBeInTheDocument();
  });
});

describe('the lobby commands the engine accepts', () => {
  it('closes registration, and only for the host', () => {
    const state = makeLobbyState(2);
    expect(run(state, { type: 'SET_REGISTRATION', playerId: 'p0', open: false }).settings.registrationOpen).toBe(false);

    const refused = applyCommand(
      state,
      { commandId: 'x', expectedVersion: state.stateVersion, type: 'SET_REGISTRATION', playerId: 'p1', open: false },
      { nowIso: '2026-09-07T12:00:00.000Z' },
    );
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.error.code).toBe('HOST_ONLY');
  });

  it('moves a player to a free seat and refuses an occupied one', () => {
    const state = makeLobbyState(2);
    expect(run(state, { type: 'ASSIGN_SEAT', playerId: 'p0', targetPlayerId: 'p1', seat: 4 })
      .players.find((player) => player.id === 'p1')?.seat).toBe(4);

    for (const seatNumber of [0, 6, -1]) {
      const refused = applyCommand(
        state,
        { commandId: `s${seatNumber}`, expectedVersion: state.stateVersion, type: 'ASSIGN_SEAT', playerId: 'p0', targetPlayerId: 'p1', seat: seatNumber },
        { nowIso: '2026-09-07T12:00:00.000Z' },
      );
      expect(refused.ok).toBe(false);
      if (refused.ok) return;
      expect(refused.error.code).toBe('SEAT_UNAVAILABLE');
    }
  });

  it('removes a player but never the host', () => {
    const state = makeLobbyState(3);
    expect(run(state, { type: 'REMOVE_PLAYER', playerId: 'p0', targetPlayerId: 'p2' }).players).toHaveLength(2);

    const refused = applyCommand(
      state,
      { commandId: 'self', expectedVersion: state.stateVersion, type: 'REMOVE_PLAYER', playerId: 'p0', targetPlayerId: 'p0' },
      { nowIso: '2026-09-07T12:00:00.000Z' },
    );
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.error.code).toBe('VALIDATION_ERROR');
  });

  it('advances the blind level between hands and refuses during one', () => {
    const level = (small: number, big: number, ante: number): BlindLevel => ({
      smallBlind: asChipAmount(small), bigBlind: asChipAmount(big), ante: asChipAmount(ante), durationMinutes: 20,
    });
    const schedule: BlindLevel[] = [level(25, 50, 0), level(50, 100, 10)];
    const state = makeLobbyState(2, { settings: { blindSchedule: schedule } });

    const advanced = run(state, { type: 'ADVANCE_BLIND_LEVEL', playerId: 'p0' });
    expect(advanced.currentBlindLevel).toBe(1);
    expect(advanced.settings.bigBlind).toBe(100);
    expect(advanced.settings.ante).toBe(10);

    const midHand = startGame(state);
    const refused = applyCommand(
      midHand,
      { commandId: 'mid', expectedVersion: midHand.stateVersion, type: 'ADVANCE_BLIND_LEVEL', playerId: 'p0' },
      { nowIso: '2026-09-07T12:00:00.000Z' },
    );
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.error.code).toBe('INVALID_PHASE');
  });

  it('lets a player stand down, which then blocks the start', () => {
    const state = makeLobbyState(2);
    const satOut = run(state, { type: 'SET_READY', playerId: 'p1', ready: false });
    expect(satOut.players.find((player) => player.id === 'p1')?.ready).toBe(false);
    expect(startBlockers(satOut)).toContain('1 has not said they are ready.');
  });
});
