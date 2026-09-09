import { asChipAmount } from './money';
import type {
  GameState,
  HandPlayer,
  LegalActions,
} from './types';

export function isFundedEligible(player: HandPlayer): boolean {
  return player.stack > 0
    && player.ready
    && player.status !== 'sitting_out'
    && player.status !== 'waiting_next_hand'
    && player.status !== 'eliminated';
}

export function isContender(player: HandPlayer): boolean {
  return player.status === 'active' || player.status === 'all_in';
}

export function canAct(player: HandPlayer): boolean {
  return player.status === 'active' && player.stack > 0;
}

function seatDistance(seat: number, fromSeat: number): number {
  const distance = (seat - fromSeat + 6) % 6;
  return distance === 0 ? 6 : distance;
}

export function clockwisePlayers(players: readonly HandPlayer[], fromSeat: number): HandPlayer[] {
  return [...players].sort((left, right) => {
    const distance = seatDistance(left.seat, fromSeat) - seatDistance(right.seat, fromSeat);
    return distance || left.seat - right.seat;
  });
}

export function nextPlayer(players: readonly HandPlayer[], fromSeat: number): HandPlayer | null {
  return clockwisePlayers(players, fromSeat)[0] ?? null;
}

export interface TablePositions {
  buttonSeat: number;
  smallBlindSeat: number;
  bigBlindSeat: number;
  preflopFirstSeat: number;
  postflopFirstSeat: number;
}

export function assignTablePositions(
  eligiblePlayers: readonly HandPlayer[],
  previousButtonSeat: number | null,
): TablePositions {
  if (eligiblePlayers.length < 2) throw new Error('At least two eligible players are required');
  const sorted = [...eligiblePlayers].sort((left, right) => left.seat - right.seat);
  const button = previousButtonSeat === null
    ? sorted[0]
    : nextPlayer(sorted, previousButtonSeat) ?? sorted[0];
  if (eligiblePlayers.length === 2) {
    const bigBlind = nextPlayer(sorted, button.seat)!;
    return {
      buttonSeat: button.seat,
      smallBlindSeat: button.seat,
      bigBlindSeat: bigBlind.seat,
      preflopFirstSeat: button.seat,
      postflopFirstSeat: bigBlind.seat,
    };
  }
  const smallBlind = nextPlayer(sorted, button.seat)!;
  const bigBlind = nextPlayer(sorted, smallBlind.seat)!;
  const preflopFirst = nextPlayer(sorted, bigBlind.seat)!;
  const postflopFirst = nextPlayer(sorted, button.seat)!;
  return {
    buttonSeat: button.seat,
    smallBlindSeat: smallBlind.seat,
    bigBlindSeat: bigBlind.seat,
    preflopFirstSeat: preflopFirst.seat,
    postflopFirstSeat: postflopFirst.seat,
  };
}

function unavailable(reason: string) {
  return { enabled: false, reason };
}

function unavailableAmount(reason: string) {
  return { ...unavailable(reason), minTotal: null, maxTotal: null };
}

export function getLegalActions(state: GameState, playerId: string): LegalActions {
  const player = state.players.find((candidate) => candidate.id === playerId);
  const zero = asChipAmount(0);
  const base: LegalActions = {
    playerId,
    canAct: false,
    amountOwed: zero,
    callAmount: zero,
    effectiveStack: player?.stack ?? zero,
    check: unavailable('It is not your turn'),
    call: unavailable('It is not your turn'),
    fold: unavailable('It is not your turn'),
    bet: unavailableAmount('It is not your turn'),
    raise: unavailableAmount('It is not your turn'),
    allIn: unavailable('It is not your turn'),
  };
  if (!player) return { ...base, check: unavailable('Player is not seated') };
  if (!['preflop', 'flop', 'turn', 'river'].includes(state.phase)) {
    const reason = 'Actions are unavailable outside a betting street';
    return {
      ...base,
      check: unavailable(reason), call: unavailable(reason), fold: unavailable(reason),
      bet: unavailableAmount(reason), raise: unavailableAmount(reason), allIn: unavailable(reason),
    };
  }
  if (!canAct(player)) {
    const reason = `Player status ${player.status} cannot act`;
    return {
      ...base,
      check: unavailable(reason), call: unavailable(reason), fold: unavailable(reason),
      bet: unavailableAmount(reason), raise: unavailableAmount(reason), allIn: unavailable(reason),
    };
  }
  if (state.currentActorId !== playerId) return base;

  const amountOwed = asChipAmount(Math.max(0, state.currentBet - player.streetContribution));
  const callAmount = asChipAmount(Math.min(amountOwed, player.stack));
  const maxTotal = asChipAmount(player.streetContribution + player.stack);
  const minBetTotal = asChipAmount(Math.min(maxTotal, state.settings.bigBlind));
  const fullRaiseTotal = asChipAmount(state.currentBet + state.lastFullRaiseSize);
  const hasRaiseRights = player.lastActedBet === null
    || state.currentBet - player.lastActedBet >= state.lastFullRaiseSize;
  const canMakeFullRaise = maxTotal >= fullRaiseTotal && hasRaiseRights;
  const canRaiseAllIn = maxTotal > state.currentBet && hasRaiseRights;

  return {
    playerId,
    canAct: true,
    amountOwed,
    callAmount,
    effectiveStack: player.stack,
    check: amountOwed === 0 ? { enabled: true, reason: null } : unavailable(`Call ${amountOwed} cents or fold`),
    call: amountOwed > 0 && callAmount > 0 ? { enabled: true, reason: null } : unavailable('There is no bet to call'),
    fold: { enabled: true, reason: null },
    bet: state.currentBet === 0 && player.stack > 0
      ? { enabled: true, reason: null, minTotal: minBetTotal, maxTotal }
      : unavailableAmount('Bet is only available when no bet has been made'),
    raise: state.currentBet > 0 && canMakeFullRaise
      ? { enabled: true, reason: null, minTotal: fullRaiseTotal, maxTotal }
      : unavailableAmount(
          !hasRaiseRights
            ? 'A short all-in has not reopened raising'
            : maxTotal <= state.currentBet
              ? 'Your stack cannot raise the current bet'
              : `A full raise must reach ${fullRaiseTotal} cents`,
        ),
    allIn: player.stack > 0 && (maxTotal <= state.currentBet || state.currentBet === 0 || canRaiseAllIn)
      ? { enabled: true, reason: null }
      : unavailable('A short all-in has not reopened raising'),
  };
}

export function orderedActorsAfter(
  players: readonly HandPlayer[],
  fromSeat: number,
  excludeId?: string,
): string[] {
  return clockwisePlayers(players.filter(canAct), fromSeat)
    .filter((player) => player.id !== excludeId)
    .map((player) => player.id);
}

export function shouldRunOut(state: GameState): boolean {
  const actors = state.players.filter(canAct);
  if (actors.length === 0) return true;
  if (actors.length > 1) return false;
  const onlyActor = actors[0];
  return onlyActor.streetContribution >= state.currentBet;
}

/**
 * Every reason a hand cannot start right now, in plain sentences.
 *
 * One source of truth. The lobby and the host controls both read this, so a
 * disabled Start button and the list of blockers beside it can never disagree,
 * and neither can drift from `isFundedEligible`, which is what the engine
 * actually checks when the command arrives.
 */
export function startBlockers(state: GameState): string[] {
  const blockers: string[] = [];
  if (state.status === 'finished') return ['The game has ended.'];
  if (state.status === 'paused') blockers.push('The game is paused. Resume it first.');
  if (!['lobby', 'settled', 'paused_waiting_for_players'].includes(state.phase)) {
    blockers.push('A hand is in progress.');
  }

  const seated = state.players.filter((player) => player.status !== 'eliminated');
  const eligible = state.players.filter(isFundedEligible);
  if (eligible.length < 2) {
    const notReady = seated.filter((player) => !player.ready).length;
    const broke = seated.filter((player) => player.stack <= 0).length;
    const waiting = seated.filter((player) => player.status === 'waiting_next_hand').length;
    const sittingOut = seated.filter((player) => player.status === 'sitting_out').length;
    blockers.push(`Two players must be ready and funded. ${eligible.length} of ${seated.length} can play.`);
    if (notReady > 0) blockers.push(`${notReady} has not said they are ready.`);
    if (broke > 0) blockers.push(`${broke} has no chips left and needs a rebuy.`);
    if (sittingOut > 0) blockers.push(`${sittingOut} is sitting out.`);
    if (waiting > 0) blockers.push(`${waiting} is waiting for the next hand.`);
  }
  return blockers;
}
