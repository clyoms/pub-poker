import { assertUniqueCards, burnAndDeal, dealHoleCards } from './deck';
import { assertGameState } from './invariants';
import { asChipAmount } from './money';
import { buildPots, settlePots, splitPot } from './pots';
import { settingsForBlindLevel } from './settings';
import {
  assignTablePositions,
  canAct,
  clockwisePlayers,
  getLegalActions,
  isContender,
  isFundedEligible,
  orderedActorsAfter,
  shouldRunOut,
} from './rules';
import type {
  ActionEvent,
  EngineContext,
  EngineErrorCode,
  EngineResult,
  GameCommand,
  GameState,
  HandPlayer,
  PlayerAction,
  Settlement,
  TableSettings,
} from './types';

/** The phases with no hand in progress, where the table can be reshaped. */
const BETWEEN_HANDS = ['lobby', 'settled', 'paused_waiting_for_players'];

function failure(state: GameState, code: EngineErrorCode, message: string, detail?: string): EngineResult {
  return { ok: false, state, error: { code, message, detail } };
}

function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

function pushEvent(
  state: GameState,
  events: ActionEvent[],
  nowIso: string,
  event: Omit<ActionEvent, 'sequence' | 'timestamp'>,
): void {
  events.push({
    ...event,
    sequence: state.actionHistory.length + events.length + 1,
    timestamp: nowIso,
  });
}

export function createInitialGameState(input: {
  roomId: string;
  hostId: string;
  settings: TableSettings;
  players: HandPlayer[];
}): GameState {
  const state: GameState = {
    roomId: input.roomId,
    hostId: input.hostId,
    stateVersion: 0,
    status: 'lobby',
    phase: 'lobby',
    handNumber: 0,
    settings: structuredClone(input.settings),
    players: structuredClone(input.players),
    buttonSeat: null,
    smallBlindSeat: null,
    bigBlindSeat: null,
    currentActorId: null,
    currentBet: asChipAmount(0),
    lastFullRaiseSize: input.settings.bigBlind,
    pendingActorIds: [],
    lastAggressorId: null,
    finalStreetAggressorId: null,
    board: [],
    burnedCards: [],
    deck: [],
    deckIndex: 0,
    pots: [],
    actionHistory: [],
    handHistory: [],
    settlement: null,
    currentBlindLevel: 0,
    blindLevelStartedAt: null,
    turnDeadlineAt: null,
    processedCommandIds: [],
  };
  assertGameState(state);
  return state;
}

function postForcedBet(
  state: GameState,
  events: ActionEvent[],
  player: HandPlayer,
  requested: number,
  type: 'ante' | 'blind',
  nowIso: string,
): void {
  const amount = asChipAmount(Math.min(requested, player.stack));
  player.stack = asChipAmount(player.stack - amount);
  player.handContribution = asChipAmount(player.handContribution + amount);
  if (type === 'blind') player.streetContribution = asChipAmount(player.streetContribution + amount);
  if (player.stack === 0) player.status = 'all_in';
  pushEvent(state, events, nowIso, {
    type,
    phase: 'preflop',
    playerId: player.id,
    amount,
    detail: type === 'ante' ? 'Ante posted' : 'Blind posted',
  });
}

function startHand(state: GameState, context: EngineContext, events: ActionEvent[]): EngineResult | null {
  if (!['lobby', 'settled', 'paused_waiting_for_players'].includes(state.phase)) {
    return failure(state, 'INVALID_PHASE', 'A hand can start only from the lobby or between hands');
  }
  const deck = context.shuffledDeck;
  if (!deck || deck.length !== 52) return failure(state, 'DECK_INVALID', 'Starting a hand requires a shuffled 52-card deck');
  try {
    assertUniqueCards(deck, 'deck');
  } catch (error) {
    return failure(state, 'DECK_INVALID', error instanceof Error ? error.message : 'Invalid deck');
  }

  for (const player of state.players) {
    if (player.status === 'waiting_next_hand' && player.stack > 0) player.status = 'active';
    if (['folded', 'all_in'].includes(player.status)) player.status = player.stack > 0 ? 'active' : 'eliminated';
    player.holeCards = [];
    player.streetContribution = asChipAmount(0);
    player.handContribution = asChipAmount(0);
    player.lastActedBet = null;
  }
  const eligible = state.players.filter(isFundedEligible);
  if (eligible.length < 2) {
    state.phase = 'paused_waiting_for_players';
    state.status = 'paused';
    state.currentActorId = null;
    return failure(state, 'INSUFFICIENT_PLAYERS', 'At least two funded ready players are required');
  }

  const positions = assignTablePositions(eligible, state.buttonSeat);
  state.handNumber += 1;
  state.status = 'active';
  state.phase = 'preflop';
  state.buttonSeat = positions.buttonSeat;
  state.smallBlindSeat = positions.smallBlindSeat;
  state.bigBlindSeat = positions.bigBlindSeat;
  state.currentBet = asChipAmount(0);
  state.lastFullRaiseSize = state.settings.bigBlind;
  state.lastAggressorId = null;
  state.finalStreetAggressorId = null;
  state.board = [];
  state.burnedCards = [];
  state.deck = deck.map((card) => ({ ...card }));
  state.deckIndex = 0;
  state.pots = [];
  state.settlement = null;
  state.blindLevelStartedAt ??= context.nowIso;

  const dealOrder = clockwisePlayers(eligible, positions.buttonSeat).map((player) => player.id);
  const dealt = dealHoleCards(state.deck, dealOrder);
  state.deckIndex = dealt.nextIndex;
  for (const player of eligible) player.holeCards = dealt.holeCards[player.id];

  pushEvent(state, events, context.nowIso, {
    type: 'hand_started',
    phase: 'preflop',
    detail: `Hand ${state.handNumber}; button seat ${positions.buttonSeat}`,
  });
  if (state.settings.ante > 0) {
    for (const player of clockwisePlayers(eligible, positions.buttonSeat)) {
      postForcedBet(state, events, player, state.settings.ante, 'ante', context.nowIso);
    }
  }
  const smallBlind = state.players.find((player) => player.seat === positions.smallBlindSeat)!;
  const bigBlind = state.players.find((player) => player.seat === positions.bigBlindSeat)!;
  postForcedBet(state, events, smallBlind, state.settings.smallBlind, 'blind', context.nowIso);
  postForcedBet(state, events, bigBlind, state.settings.bigBlind, 'blind', context.nowIso);
  state.currentBet = asChipAmount(Math.max(...state.players.map((player) => player.streetContribution)));
  state.lastAggressorId = bigBlind.id;

  const firstSeat = positions.preflopFirstSeat;
  state.pendingActorIds = clockwisePlayers(state.players.filter(canAct), (firstSeat + 5) % 6).map((player) => player.id);
  if (shouldRunOut(state)) state.pendingActorIds = [];
  state.currentActorId = state.pendingActorIds[0] ?? null;
  state.pots = buildPots(state.players);
  return null;
}

function dealNextStreet(state: GameState, events: ActionEvent[], nowIso: string): void {
  const next = state.phase === 'preflop' ? 'flop' : state.phase === 'flop' ? 'turn' : state.phase === 'turn' ? 'river' : 'showdown';
  for (const player of state.players) {
    player.streetContribution = asChipAmount(0);
    player.lastActedBet = null;
  }
  state.currentBet = asChipAmount(0);
  state.lastFullRaiseSize = state.settings.bigBlind;
  state.lastAggressorId = null;
  if (next === 'showdown') {
    state.phase = 'showdown';
    state.pendingActorIds = [];
    state.currentActorId = null;
    return;
  }
  const count = next === 'flop' ? 3 : 1;
  const dealt = burnAndDeal(state.deck, state.deckIndex, count);
  state.burnedCards.push(dealt.burned);
  state.board.push(...dealt.dealt);
  state.deckIndex = dealt.nextIndex;
  state.phase = next;
  pushEvent(state, events, nowIso, {
    type: 'street_dealt',
    phase: next,
    detail: `${next} dealt`,
  });
  const actors = state.players.filter(canAct);
  state.pendingActorIds = state.buttonSeat === null ? [] : orderedActorsAfter(actors, state.buttonSeat);
  if (shouldRunOut(state)) state.pendingActorIds = [];
  state.currentActorId = state.pendingActorIds[0] ?? null;
}

function settleHand(state: GameState, events: ActionEvent[], nowIso: string, reason: 'fold' | 'showdown'): void {
  const pots = buildPots(state.players);
  const contenders = state.players.filter(isContender);
  const awards = reason === 'fold'
    ? pots.map((pot) => splitPot(pot, [contenders[0].id], state.players, state.buttonSeat ?? 0))
    : settlePots(pots, state.players, state.board, state.buttonSeat ?? 0);
  for (const award of awards) {
    for (const [playerId, amount] of Object.entries(award.shares)) {
      const player = state.players.find((candidate) => candidate.id === playerId)!;
      player.stack = asChipAmount(player.stack + amount);
    }
    pushEvent(state, events, nowIso, {
      type: 'pot_awarded',
      phase: 'showdown',
      potId: award.potId,
      amount: award.amount,
      detail: `${award.label} awarded to ${award.winnerIds.join(', ')}`,
    });
  }
  const winnerIds = [...new Set(awards.flatMap((award) => award.winnerIds))];
  // Reveal order is a rule, not a presentation choice, so it is decided here
  // once and stored. Every client then shows the same order, and a refresh
  // during the reveal restores it rather than recomputing from lost state.
  const aggressor = state.finalStreetAggressorId
    ? contenders.find((player) => player.id === state.finalStreetAggressorId)
    : undefined;
  const revealFrom = aggressor ? (aggressor.seat + 5) % 6 : state.buttonSeat ?? 0;
  const settlement: Settlement = {
    reason,
    awards,
    winnerIds,
    contenderIds: contenders.map((player) => player.id),
    revealOrder: reason === 'fold' ? [] : clockwisePlayers(contenders, revealFrom).map((player) => player.id),
    settledAt: nowIso,
  };
  const contributions = Object.fromEntries(state.players.map((player) => [player.id, player.handContribution]));
  for (const player of state.players) {
    player.streetContribution = asChipAmount(0);
    player.handContribution = asChipAmount(0);
    player.lastActedBet = null;
    if (player.status !== 'sitting_out' && player.status !== 'waiting_next_hand') {
      player.status = player.stack > 0 ? 'active' : 'eliminated';
    }
  }
  state.phase = 'settled';
  state.currentActorId = null;
  state.pendingActorIds = [];
  state.currentBet = asChipAmount(0);
  state.pots = [];
  state.settlement = settlement;
  pushEvent(state, events, nowIso, { type: 'hand_settled', phase: 'settled', detail: `${reason} settlement` });
  state.handHistory.push({
    handNumber: state.handNumber,
    buttonSeat: state.buttonSeat ?? 0,
    board: structuredClone(state.board),
    contributions,
    settlement: structuredClone(settlement),
    events: [...state.actionHistory, ...events].filter((event) => event.sequence > (state.handHistory.at(-1)?.events.at(-1)?.sequence ?? 0)),
  });
}

function progressAutomaticState(state: GameState, events: ActionEvent[], nowIso: string): void {
  while (['preflop', 'flop', 'turn', 'river'].includes(state.phase) && state.currentActorId === null) {
    const contenders = state.players.filter(isContender);
    if (contenders.length === 1) {
      settleHand(state, events, nowIso, 'fold');
      return;
    }
    dealNextStreet(state, events, nowIso);
    if (state.phase === 'showdown') {
      settleHand(state, events, nowIso, 'showdown');
      return;
    }
  }
}

function applyPlayerAction(
  state: GameState,
  command: Extract<GameCommand, { type: 'PLAYER_ACTION' }>,
  context: EngineContext,
  events: ActionEvent[],
): EngineResult | null {
  if (command.handNumber !== state.handNumber) return failure(state, 'STALE_HAND', 'This action belongs to an older hand');
  const player = state.players.find((candidate) => candidate.id === command.playerId);
  if (!player) return failure(state, 'PLAYER_CANNOT_ACT', 'Player is not seated');
  if (state.currentActorId !== command.playerId) return failure(state, 'NOT_CURRENT_ACTOR', 'It is not this player’s turn');
  if (!canAct(player)) return failure(state, 'PLAYER_CANNOT_ACT', `Player status ${player.status} cannot act`);
  if (command.amount !== undefined && (!Number.isSafeInteger(command.amount) || command.amount < 0)) {
    return failure(state, 'INVALID_AMOUNT', 'Action amount must be a non-negative integer number of cents');
  }

  const legal = getLegalActions(state, player.id);
  const oldCurrentBet = state.currentBet;
  const oldContribution = player.streetContribution;
  let total = oldContribution;
  let normalizedAction: PlayerAction = command.action;
  if (command.action === 'check' && !legal.check.enabled) return failure(state, 'ACTION_NOT_LEGAL', legal.check.reason!);
  if (command.action === 'call') {
    if (!legal.call.enabled) return failure(state, 'ACTION_NOT_LEGAL', legal.call.reason!);
    total = asChipAmount(oldContribution + legal.callAmount);
  }
  if (command.action === 'fold' && !legal.fold.enabled) return failure(state, 'ACTION_NOT_LEGAL', legal.fold.reason!);
  if (command.action === 'bet') {
    if (!legal.bet.enabled || command.amount === undefined) return failure(state, 'ACTION_NOT_LEGAL', legal.bet.reason ?? 'Bet amount is required');
    if (command.amount < legal.bet.minTotal! || command.amount > legal.bet.maxTotal!) return failure(state, 'INVALID_AMOUNT', 'Bet is outside the legal range');
    total = asChipAmount(command.amount);
  }
  if (command.action === 'raise') {
    if (!legal.raise.enabled || command.amount === undefined) return failure(state, 'ACTION_NOT_LEGAL', legal.raise.reason ?? 'Raise amount is required');
    if (command.amount < legal.raise.minTotal! || command.amount > legal.raise.maxTotal!) return failure(state, 'INVALID_AMOUNT', 'Raise is outside the legal range');
    total = asChipAmount(command.amount);
  }
  if (command.action === 'all_in') {
    if (!legal.allIn.enabled) return failure(state, 'ACTION_NOT_LEGAL', legal.allIn.reason!);
    total = asChipAmount(player.streetContribution + player.stack);
    normalizedAction = total <= state.currentBet ? 'call' : state.currentBet === 0 ? 'bet' : 'raise';
  }

  const delta = asChipAmount(total - oldContribution);
  if (delta > player.stack) return failure(state, 'INVALID_AMOUNT', 'Action exceeds the player stack');
  if (command.action === 'fold') player.status = 'folded';
  if (!['check', 'fold'].includes(command.action)) {
    player.stack = asChipAmount(player.stack - delta);
    player.streetContribution = total;
    player.handContribution = asChipAmount(player.handContribution + delta);
    if (player.stack === 0) player.status = 'all_in';
  }

  let raised = false;
  let fullRaise = false;
  if (total > oldCurrentBet) {
    raised = true;
    const increment = total - oldCurrentBet;
    fullRaise = oldCurrentBet === 0 ? total >= state.settings.bigBlind : increment >= state.lastFullRaiseSize;
    state.currentBet = total;
    state.lastAggressorId = player.id;
    if (state.phase === 'river') state.finalStreetAggressorId = player.id;
    if (fullRaise) state.lastFullRaiseSize = asChipAmount(increment);
  }
  player.lastActedBet = state.currentBet;

  pushEvent(state, events, context.nowIso, {
    type: 'player_action',
    phase: state.phase,
    playerId: player.id,
    action: normalizedAction,
    amount: delta,
  });

  const remaining = state.pendingActorIds.filter((id) => id !== player.id);
  if (raised) {
    const ordered = orderedActorsAfter(state.players, player.seat, player.id);
    state.pendingActorIds = ordered.filter((id) => {
      const candidate = state.players.find((item) => item.id === id)!;
      return fullRaise || candidate.streetContribution < state.currentBet || remaining.includes(id);
    });
  } else {
    state.pendingActorIds = remaining.filter((id) => state.players.some((candidate) => candidate.id === id && canAct(candidate)));
  }
  if (shouldRunOut(state)) state.pendingActorIds = [];
  state.currentActorId = state.pendingActorIds[0] ?? null;
  state.pots = buildPots(state.players);
  progressAutomaticState(state, events, context.nowIso);
  return null;
}

export function applyCommand(state: GameState, command: GameCommand, context: EngineContext): EngineResult {
  if (command.expectedVersion !== state.stateVersion) {
    return failure(state, 'REVISION_CONFLICT', `Expected revision ${command.expectedVersion}, received ${state.stateVersion}`);
  }
  if (state.processedCommandIds.includes(command.commandId)) {
    return failure(state, 'DUPLICATE_COMMAND', 'This command has already been processed');
  }
  const next = cloneState(state);
  const events: ActionEvent[] = [];
  let failed: EngineResult | null = null;
  try {
    if (command.type === 'START_HAND' || command.type === 'NEXT_HAND') {
      failed = startHand(next, context, events);
      if (!failed) progressAutomaticState(next, events, context.nowIso);
    }
    if (command.type === 'PLAYER_ACTION') failed = applyPlayerAction(next, command, context, events);
    if (command.type === 'REBUY') {
      const player = next.players.find((candidate) => candidate.id === command.playerId);
      if (!player || !['lobby', 'settled', 'paused_waiting_for_players'].includes(next.phase) || next.settings.rebuyPolicy !== 'open') {
        failed = failure(state, 'REBUY_NOT_ALLOWED', 'Rebuys are available only between hands when the table permits them');
      } else {
        player.stack = asChipAmount(player.stack + next.settings.buyIn);
        player.totalBuyIn = asChipAmount(player.totalBuyIn + next.settings.buyIn);
        player.buyIns += 1;
        if (player.status === 'eliminated') player.status = 'active';
        pushEvent(next, events, context.nowIso, { type: 'rebuy', phase: next.phase, playerId: player.id, amount: next.settings.buyIn });
      }
    }
    if (command.type === 'END_GAME' || command.type === 'PAUSE_GAME' || command.type === 'RESUME_GAME') {
      if (command.playerId !== next.hostId) failed = failure(state, 'HOST_ONLY', 'Only the host can use this control');
      else if (command.type === 'END_GAME') {
        next.status = 'finished'; next.phase = 'finished'; next.currentActorId = null; next.pendingActorIds = [];
        pushEvent(next, events, context.nowIso, { type: 'game_ended', phase: 'finished', playerId: command.playerId });
      } else if (command.type === 'PAUSE_GAME') {
        next.status = 'paused';
        pushEvent(next, events, context.nowIso, { type: 'game_paused', phase: next.phase, playerId: command.playerId });
      } else {
        next.status = 'active';
        pushEvent(next, events, context.nowIso, { type: 'game_resumed', phase: next.phase, playerId: command.playerId });
      }
    }
    if (command.type === 'SET_READY') {
      // A player owns their own readiness. Nobody, host included, sits somebody
      // down or stands them up on their behalf.
      const player = next.players.find((candidate) => candidate.id === command.playerId);
      if (!player) failed = failure(state, 'PLAYER_NOT_FOUND', 'That player is not at this table');
      else if (!BETWEEN_HANDS.includes(next.phase)) {
        failed = failure(state, 'INVALID_PHASE', 'Readiness can only change between hands');
      } else {
        player.ready = command.ready;
        pushEvent(next, events, context.nowIso, {
          type: 'ready_changed', phase: next.phase, playerId: player.id,
          detail: command.ready ? 'ready' : 'not ready',
        });
      }
    }

    if (
      command.type === 'SET_REGISTRATION' || command.type === 'ASSIGN_SEAT'
      || command.type === 'REMOVE_PLAYER' || command.type === 'ADVANCE_BLIND_LEVEL'
    ) {
      const betweenHands = BETWEEN_HANDS.includes(next.phase);
      if (command.playerId !== next.hostId) {
        failed = failure(state, 'HOST_ONLY', 'Only the host can use this control');
      } else if (next.status === 'finished') {
        failed = failure(state, 'INVALID_PHASE', 'The game has ended');
      } else if (command.type === 'SET_REGISTRATION') {
        // Registration is the one host control that is not restricted to the
        // gaps between hands. Shutting the door mid-hand touches no chips.
        next.settings = { ...next.settings, registrationOpen: command.open };
        pushEvent(next, events, context.nowIso, {
          type: 'registration_changed', phase: next.phase, playerId: command.playerId,
          detail: command.open ? 'open' : 'closed',
        });
      } else if (!betweenHands) {
        failed = failure(state, 'INVALID_PHASE', 'That control is available only between hands');
      } else if (command.type === 'ASSIGN_SEAT') {
        const target = next.players.find((candidate) => candidate.id === command.targetPlayerId);
        if (!target) failed = failure(state, 'PLAYER_NOT_FOUND', 'That player is not at this table');
        else if (!Number.isSafeInteger(command.seat) || command.seat < 0 || command.seat > 5) {
          failed = failure(state, 'SEAT_UNAVAILABLE', 'A seat number is 1 to 6');
        } else if (next.players.some((candidate) => candidate.seat === command.seat)) {
          // Only ever move into an empty seat. A swap would need two rows to
          // trade seats at once, which the unique seat constraint refuses.
          failed = failure(state, 'SEAT_UNAVAILABLE', 'Somebody is already in that seat');
        } else {
          target.seat = command.seat;
          pushEvent(next, events, context.nowIso, {
            type: 'seat_assigned', phase: next.phase, playerId: target.id, detail: String(command.seat),
          });
        }
      } else if (command.type === 'REMOVE_PLAYER') {
        const target = next.players.find((candidate) => candidate.id === command.targetPlayerId);
        if (!target) failed = failure(state, 'PLAYER_NOT_FOUND', 'That player is not at this table');
        else if (target.id === next.hostId) {
          failed = failure(state, 'VALIDATION_ERROR', 'The host cannot remove themselves. Pass the host on first');
        } else {
          next.players = next.players.filter((candidate) => candidate.id !== target.id);
          pushEvent(next, events, context.nowIso, {
            type: 'player_removed', phase: next.phase, playerId: target.id, detail: target.name,
          });
        }
      } else {
        const nextLevel = next.currentBlindLevel + 1;
        if (nextLevel >= next.settings.blindSchedule.length) {
          failed = failure(state, 'VALIDATION_ERROR', 'There is no further blind level on this schedule');
        } else {
          next.currentBlindLevel = nextLevel;
          next.settings = settingsForBlindLevel(next.settings, nextLevel);
          next.blindLevelStartedAt = context.nowIso;
          pushEvent(next, events, context.nowIso, {
            type: 'blind_level_advanced', phase: next.phase, playerId: command.playerId, detail: String(nextLevel + 1),
          });
        }
      }
    }

    if (command.type === 'TRANSFER_HOST') {
      // The absent host is why this command exists, so it is not host-only.
      // Any seated player may pass responsibility on, and the revision check
      // means only one of several simultaneous proposals is ever accepted.
      const incoming = next.players.find((candidate) => candidate.id === command.playerId);
      if (!incoming || incoming.status === 'eliminated' || incoming.id === next.hostId) {
        failed = failure(state, 'TRANSFER_NOT_ALLOWED', 'Host responsibility can only pass to another seated player');
      } else {
        next.hostId = incoming.id;
        pushEvent(next, events, context.nowIso, { type: 'host_transferred', phase: next.phase, playerId: incoming.id });
      }
    }
    if (failed) return { ...failed, state };
    // The turn deadline is authoritative and derived, never wall-clock read on
    // a client. Every device therefore counts down to the same instant, and a
    // refresh restores the same deadline instead of starting the clock again.
    next.turnDeadlineAt = next.currentActorId !== null
      && next.settings.turnTimerSeconds !== null
      && ['preflop', 'flop', 'turn', 'river'].includes(next.phase)
      ? new Date(Date.parse(context.nowIso) + next.settings.turnTimerSeconds * 1_000).toISOString()
      : null;
    next.stateVersion += 1;
    next.processedCommandIds.push(command.commandId);
    next.actionHistory.push(...events);
    assertGameState(next);
    return { ok: true, state: next, events };
  } catch (error) {
    return failure(state, 'INVALID_STATE', error instanceof Error ? error.message : 'Invalid game state');
  }
}
