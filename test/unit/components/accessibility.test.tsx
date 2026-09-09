import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderHook } from '@testing-library/react';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { viewport } from '@/app/layout';
import ActionBar from '@/components/ActionBar';
import GameSummary from '@/components/GameSummary';
import GameTable from '@/components/GameTable';
import Lobby from '@/components/Lobby';
import NotificationSettings from '@/components/NotificationSettings';
import TableDisplay from '@/components/TableDisplay';
import { useTurnTimer } from '@/hooks/useTurnTimer';
import { DEFAULT_TURN_ALERTS, loadTurnAlerts, saveTurnAlerts } from '@/hooks/useTurnNotification';
import { turnTimeoutAction } from '@/lib/session/presence';
import type { GameState } from '@/lib/poker/types';
import { act, makeLobbyState, startGame } from '@/test/fixtures/poker-scenarios';

async function seriousViolations(container: HTMLElement): Promise<string[]> {
  const results = await axe.run(container, {
    // Contrast needs real layout, which jsdom does not do. The Playwright axe
    // scan in the end-to-end suite covers it against a real browser.
    rules: { 'color-contrast': { enabled: false } },
  });
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => `${violation.id}: ${violation.help}`);
}

function inHand(): GameState {
  return startGame(makeLobbyState(3));
}

describe('the pages pass an automated accessibility scan', () => {
  it('finds nothing serious on the table', async () => {
    const state = inHand();
    const { container } = render(<GameTable state={state} viewerId="p0" />);
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('finds nothing serious on the action bar', async () => {
    const state = inHand();
    const { container } = render(<ActionBar state={state} playerId={state.currentActorId!} onAct={vi.fn()} />);
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('finds nothing serious in the lobby', async () => {
    const state = makeLobbyState(3);
    const { container } = render(
      <Lobby state={state} myId="p0" isHost onHostAction={vi.fn()} onSeatAction={vi.fn()} onReady={vi.fn()} />,
    );
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('finds nothing serious on the cash-out table', async () => {
    const state = inHand();
    const { container } = render(<GameSummary state={state} />);
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('finds nothing serious on the tabletop display', async () => {
    const state = inHand();
    const { container } = render(<TableDisplay state={state} mode="table" />);
    expect(await seriousViolations(container)).toEqual([]);
  });
});

describe('keyboard and zoom', () => {
  it('leaves browser zoom enabled', () => {
    expect(viewport.userScalable).toBe(true);
    expect(Number(viewport.maximumScale)).toBeGreaterThanOrEqual(2);
  });

  it('reaches every action control with the tab key alone', async () => {
    const user = userEvent.setup();
    const state = inHand();
    render(<ActionBar state={state} playerId={state.currentActorId!} onAct={vi.fn()} />);

    const reachable: string[] = [];
    for (let step = 0; step < 12; step += 1) {
      await user.tab();
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body) reachable.push(active.tagName.toLowerCase());
    }
    expect(reachable).toContain('button');
    expect(reachable).toContain('input');
    for (const button of screen.getAllByRole('button')) {
      expect(button).not.toHaveAttribute('tabindex', '-1');
    }
  });

  it('never hides a status behind colour alone', () => {
    const base = inHand();
    const state: GameState = {
      ...base,
      players: base.players.map((player) => (player.id === 'p1' ? { ...player, status: 'folded' as const } : player)),
    };
    const { container } = render(<GameTable state={state} viewerId="p0" />);
    expect(container.querySelector('[data-player="p1"]')).toHaveTextContent('Folded');
  });
});

describe('the turn clock', () => {
  it('is set only while a betting street is running', () => {
    const state = inHand();
    expect(state.settings.turnTimerSeconds).toBe(60);
    expect(state.turnDeadlineAt).not.toBeNull();

    let settled = state;
    settled = act(settled, 'fold');
    settled = act(settled, 'fold');
    expect(settled.phase).toBe('settled');
    expect(settled.turnDeadlineAt).toBeNull();
  });

  it('counts down to the committed deadline, not to a local one', () => {
    const state = inHand();
    const deadline = Date.parse(state.turnDeadlineAt!);
    const { result } = renderHook(() => useTurnTimer(state, () => deadline - 30_000));
    expect(result.current.secondsRemaining).toBe(30);
    expect(result.current.expired).toBe(false);
  });

  it('reports expiry once the deadline passes', () => {
    const state = inHand();
    const deadline = Date.parse(state.turnDeadlineAt!);
    const { result } = renderHook(() => useTurnTimer(state, () => deadline + 1_000));
    expect(result.current.secondsRemaining).toBe(0);
    expect(result.current.expired).toBe(true);
  });

  it('has no clock at all when the table disabled it', () => {
    const state = startGame(makeLobbyState(3, { settings: { turnTimerSeconds: null } }));
    expect(state.turnDeadlineAt).toBeNull();
    const { result } = renderHook(() => useTurnTimer(state));
    expect(result.current.secondsRemaining).toBeNull();
  });

  it('checks for a player who owes nothing and folds one who is facing a bet', () => {
    const facing = inHand();
    const past = Date.parse(facing.turnDeadlineAt!) + 1;
    expect(turnTimeoutAction(facing, past)).toBe('fold');

    let flop = facing;
    flop = act(flop, 'call');
    flop = act(flop, 'call');
    flop = act(flop, 'check');
    expect(turnTimeoutAction(flop, Date.parse(flop.turnDeadlineAt!) + 1)).toBe('check');
    expect(turnTimeoutAction(flop, Date.parse(flop.turnDeadlineAt!) - 1_000)).toBeNull();
  });
});

describe('turn alerts', () => {
  it('start switched off, every one of them', () => {
    expect(DEFAULT_TURN_ALERTS).toEqual({
      sound: false,
      vibration: false,
      documentTitle: false,
      browserNotification: false,
    });
  });

  it('remember what the player chose', () => {
    saveTurnAlerts({ ...DEFAULT_TURN_ALERTS, sound: true });
    expect(loadTurnAlerts().sound).toBe(true);
    saveTurnAlerts(DEFAULT_TURN_ALERTS);
    expect(loadTurnAlerts()).toEqual(DEFAULT_TURN_ALERTS);
  });

  it('asks for notification permission only from a click', async () => {
    const user = userEvent.setup();
    const onRequestPermission = vi.fn();
    render(
      <NotificationSettings
        preferences={DEFAULT_TURN_ALERTS}
        permission="default"
        onChange={vi.fn()}
        onRequestPermission={onRequestPermission}
      />,
    );
    expect(onRequestPermission).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Allow notifications' }));
    expect(onRequestPermission).toHaveBeenCalledTimes(1);
  });

  it('says so plainly when the browser cannot do notifications', () => {
    render(
      <NotificationSettings
        preferences={DEFAULT_TURN_ALERTS}
        permission="unsupported"
        onChange={vi.fn()}
        onRequestPermission={vi.fn()}
      />,
    );
    expect(screen.getByText(/does not offer notifications/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Allow notifications' })).not.toBeInTheDocument();
  });

  it('explains a refusal instead of asking again', () => {
    render(
      <NotificationSettings
        preferences={DEFAULT_TURN_ALERTS}
        permission="denied"
        onChange={vi.fn()}
        onRequestPermission={vi.fn()}
      />,
    );
    expect(screen.getByText(/blocked for this site/)).toBeInTheDocument();
  });
});

describe('the read-only modes', () => {
  it('offer no control that could change the game', () => {
    const state = inHand();
    for (const mode of ['table', 'spectate'] as const) {
      const view = render(<TableDisplay state={state} mode={mode} />);
      const controls = view.container.querySelectorAll('button[data-action], button[data-host-action]');
      expect(controls).toHaveLength(0);
      view.unmount();
    }
  });

  it('keep every hole card face down', () => {
    const state = inHand();
    const { container } = render(<TableDisplay state={state} mode="spectate" />);
    for (const cards of container.querySelectorAll('[data-hole-cards]')) {
      expect(cards).toHaveAttribute('data-hole-cards', 'hidden');
    }
  });
});
