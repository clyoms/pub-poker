import { assertUniqueCards } from './deck';
import { buildPots } from './pots';
import { canAct, isContender } from './rules';
import type { GameState } from './types';

function assertInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${label} must be a non-negative integer`);
}

export function totalChipsInPlay(state: GameState): number {
  return state.players.reduce((sum, player) => sum + player.stack + player.handContribution, 0);
}

export function totalRecordedBuyIns(state: GameState): number {
  return state.players.reduce((sum, player) => sum + player.totalBuyIn, 0);
}

export function assertGameState(state: GameState): void {
  assertInteger(state.stateVersion, 'stateVersion');
  assertInteger(state.handNumber, 'handNumber');
  assertInteger(state.currentBet, 'currentBet');
  assertInteger(state.lastFullRaiseSize, 'lastFullRaiseSize');
  if (state.players.length > 6) throw new Error('A room cannot contain more than six players');
  const seats = state.players.map((player) => player.seat);
  if (new Set(seats).size !== seats.length || seats.some((seat) => !Number.isInteger(seat) || seat < 0 || seat > 5)) {
    throw new Error('Player seats must be unique integers from 0 through 5');
  }
  for (const player of state.players) {
    assertInteger(player.stack, `${player.id}.stack`);
    assertInteger(player.totalBuyIn, `${player.id}.totalBuyIn`);
    assertInteger(player.streetContribution, `${player.id}.streetContribution`);
    assertInteger(player.handContribution, `${player.id}.handContribution`);
    if (player.streetContribution > player.handContribution) throw new Error(`${player.id} street contribution exceeds hand contribution`);
  }

  if (state.deck.length > 0) {
    if (state.deck.length !== 52) throw new Error('Active deck must contain 52 cards');
    assertUniqueCards(state.deck, 'deck');
  }
  assertUniqueCards([
    ...state.board,
    ...state.burnedCards,
    ...state.players.filter(isContender).flatMap((player) => player.holeCards),
  ], 'dealt cards');

  if (['preflop', 'flop', 'turn', 'river'].includes(state.phase)) {
    const highest = Math.max(0, ...state.players.map((player) => player.streetContribution));
    if (highest !== state.currentBet) throw new Error('currentBet does not match player contributions');
    if (state.currentActorId) {
      const actor = state.players.find((player) => player.id === state.currentActorId);
      if (!actor || !canAct(actor)) throw new Error('Current actor cannot legally act');
      if (state.pendingActorIds[0] !== state.currentActorId) throw new Error('Current actor must lead pending actor order');
    }
  }

  if (totalChipsInPlay(state) !== totalRecordedBuyIns(state)) {
    throw new Error(`Chip conservation failed: ${totalChipsInPlay(state)} != ${totalRecordedBuyIns(state)}`);
  }

  if (['preflop', 'flop', 'turn', 'river', 'showdown'].includes(state.phase)) {
    const expectedPot = state.players.reduce((sum, player) => sum + player.handContribution, 0);
    const pots = buildPots(state.players);
    const represented = pots.reduce((sum, pot) => sum + pot.amount, 0);
    if (expectedPot !== represented) throw new Error('Pot tiers do not equal hand contributions');
  }
}
