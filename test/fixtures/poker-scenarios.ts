import { createDeck } from '@/lib/poker/deck';
import { applyCommand, createInitialGameState } from '@/lib/poker/engine';
import { asChipAmount } from '@/lib/poker/money';
import { defaultTableSettings } from '@/lib/poker/settings';
import type { GameState, HandPlayer, TableSettings } from '@/lib/poker/types';

export function makeHandPlayer(
  id: string,
  seat: number,
  stack = 2_000,
  overrides: Partial<HandPlayer> = {},
): HandPlayer {
  return {
    id,
    name: `Player ${id}`,
    seat,
    stack: asChipAmount(stack),
    buyIns: 1,
    totalBuyIn: asChipAmount(stack),
    status: 'active',
    ready: true,
    connected: true,
    lastSeenAt: null,
    holeCards: [],
    streetContribution: asChipAmount(0),
    handContribution: asChipAmount(0),
    lastActedBet: null,
    ...overrides,
  };
}

export function makeLobbyState(
  playerCount: number,
  options: { stacks?: number[]; seats?: number[]; settings?: Partial<TableSettings> } = {},
): GameState {
  const settings = { ...defaultTableSettings(), ...options.settings };
  const players = Array.from({ length: playerCount }, (_, index) =>
    makeHandPlayer(
      `p${index}`,
      options.seats?.[index] ?? index,
      options.stacks?.[index] ?? settings.buyIn,
    ),
  );
  return createInitialGameState({ roomId: 'room', hostId: 'p0', settings, players });
}

export function startGame(state: GameState, commandId = 'start'): GameState {
  const result = applyCommand(
    state,
    { type: 'START_HAND', commandId, expectedVersion: state.stateVersion },
    { nowIso: '2026-09-04T12:00:00.000Z', shuffledDeck: createDeck() },
  );
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.state;
}

export function act(
  state: GameState,
  action: 'check' | 'call' | 'bet' | 'raise' | 'fold' | 'all_in',
  amount?: number,
  commandId = `action-${state.stateVersion}`,
): GameState {
  if (!state.currentActorId) throw new Error(`No actor in ${state.phase}`);
  const result = applyCommand(
    state,
    {
      type: 'PLAYER_ACTION',
      commandId,
      expectedVersion: state.stateVersion,
      handNumber: state.handNumber,
      playerId: state.currentActorId,
      action,
      amount,
    },
    { nowIso: `2026-09-04T12:00:${String(state.stateVersion).padStart(2, '0')}.000Z` },
  );
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.state;
}
