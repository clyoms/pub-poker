export type ChipAmount = number & { readonly __chipAmount: unique symbol };

export type Suit = 's' | 'h' | 'd' | 'c';
export type Rank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'T' | 'J' | 'Q' | 'K' | 'A';

export interface Card {
  rank: Rank;
  suit: Suit;
}

export interface BlindLevel {
  smallBlind: ChipAmount;
  bigBlind: ChipAmount;
  ante: ChipAmount;
  durationMinutes: number;
}

export interface TableSettings {
  buyIn: ChipAmount;
  smallBlind: ChipAmount;
  bigBlind: ChipAmount;
  ante: ChipAmount;
  rebuyPolicy: 'open' | 'closed';
  registrationOpen: boolean;
  turnTimerSeconds: number | null;
  blindSchedule: BlindLevel[];
}

export type PlayerStatus =
  | 'active'
  | 'folded'
  | 'all_in'
  | 'sitting_out'
  | 'waiting_next_hand'
  | 'eliminated';

export interface HandPlayer {
  id: string;
  name: string;
  seat: number;
  stack: ChipAmount;
  buyIns: number;
  totalBuyIn: ChipAmount;
  status: PlayerStatus;
  ready: boolean;
  connected: boolean;
  lastSeenAt: string | null;
  holeCards: Card[];
  streetContribution: ChipAmount;
  handContribution: ChipAmount;
  lastActedBet: ChipAmount | null;
}

export type BettingPhase = 'preflop' | 'flop' | 'turn' | 'river';
export type GamePhase =
  | 'lobby'
  | BettingPhase
  | 'showdown'
  | 'settled'
  | 'paused_waiting_for_players'
  | 'finished';

export type GameStatus = 'lobby' | 'active' | 'paused' | 'finished';

export interface Pot {
  id: string;
  label: string;
  amount: ChipAmount;
  contributionCap: ChipAmount;
  contributorIds: string[];
  eligiblePlayerIds: string[];
}

export type PlayerAction = 'check' | 'call' | 'bet' | 'raise' | 'fold' | 'all_in';

export interface PotAward {
  potId: string;
  label: string;
  amount: ChipAmount;
  winnerIds: string[];
  shares: Record<string, ChipAmount>;
  oddChipRecipientIds: string[];
  handDescriptions: Record<string, string>;
}

export interface Settlement {
  reason: 'fold' | 'showdown';
  awards: PotAward[];
  winnerIds: string[];
  /** Everyone still in the hand when it settled, winners and losers alike. */
  contenderIds: string[];
  /**
   * Showdown order: the final-street aggressor first, otherwise clockwise from
   * the first contender left of the button. Empty when everybody else folded,
   * because no card is exposed then.
   */
  revealOrder: string[];
  settledAt: string;
}

export interface ActionEvent {
  sequence: number;
  type:
    | 'hand_started'
    | 'ante'
    | 'blind'
    | 'player_action'
    | 'street_dealt'
    | 'pot_awarded'
    | 'hand_settled'
    | 'rebuy'
    | 'player_joined'
    | 'host_transferred'
    | 'game_paused'
    | 'game_resumed'
    | 'game_ended'
    | 'undo'
    | 'registration_changed'
    | 'ready_changed'
    | 'seat_assigned'
    | 'player_removed'
    | 'blind_level_advanced';
  phase: GamePhase;
  timestamp: string;
  playerId?: string;
  action?: PlayerAction;
  amount?: ChipAmount;
  potId?: string;
  detail?: string;
}

export interface HandSummary {
  handNumber: number;
  buttonSeat: number;
  board: Card[];
  contributions: Record<string, ChipAmount>;
  settlement: Settlement;
  events: ActionEvent[];
}

export interface GameState {
  roomId: string;
  hostId: string;
  stateVersion: number;
  status: GameStatus;
  phase: GamePhase;
  handNumber: number;
  settings: TableSettings;
  players: HandPlayer[];
  buttonSeat: number | null;
  smallBlindSeat: number | null;
  bigBlindSeat: number | null;
  currentActorId: string | null;
  currentBet: ChipAmount;
  lastFullRaiseSize: ChipAmount;
  pendingActorIds: string[];
  lastAggressorId: string | null;
  finalStreetAggressorId: string | null;
  board: Card[];
  burnedCards: Card[];
  deck: Card[];
  deckIndex: number;
  pots: Pot[];
  actionHistory: ActionEvent[];
  handHistory: HandSummary[];
  settlement: Settlement | null;
  currentBlindLevel: number;
  blindLevelStartedAt: string | null;
  turnDeadlineAt: string | null;
  processedCommandIds: string[];
}

interface CommandEnvelope {
  commandId: string;
  expectedVersion: number;
}

export type GameCommand =
  | (CommandEnvelope & { type: 'START_HAND'; deck?: Card[] })
  | (CommandEnvelope & {
      type: 'PLAYER_ACTION';
      playerId: string;
      handNumber: number;
      action: PlayerAction;
      amount?: number;
    })
  | (CommandEnvelope & { type: 'NEXT_HAND' })
  | (CommandEnvelope & { type: 'REBUY'; playerId: string })
  | (CommandEnvelope & { type: 'END_GAME'; playerId: string })
  | (CommandEnvelope & { type: 'PAUSE_GAME'; playerId: string })
  | (CommandEnvelope & { type: 'RESUME_GAME'; playerId: string })
  | (CommandEnvelope & { type: 'TRANSFER_HOST'; playerId: string })
  | (CommandEnvelope & { type: 'SET_REGISTRATION'; playerId: string; open: boolean })
  | (CommandEnvelope & { type: 'SET_READY'; playerId: string; ready: boolean })
  | (CommandEnvelope & { type: 'ASSIGN_SEAT'; playerId: string; targetPlayerId: string; seat: number })
  | (CommandEnvelope & { type: 'REMOVE_PLAYER'; playerId: string; targetPlayerId: string })
  | (CommandEnvelope & { type: 'ADVANCE_BLIND_LEVEL'; playerId: string });

export type EngineErrorCode =
  | 'REVISION_CONFLICT'
  | 'DUPLICATE_COMMAND'
  | 'STALE_HAND'
  | 'INVALID_PHASE'
  | 'NOT_CURRENT_ACTOR'
  | 'PLAYER_CANNOT_ACT'
  | 'ACTION_NOT_LEGAL'
  | 'INVALID_AMOUNT'
  | 'INSUFFICIENT_PLAYERS'
  | 'REBUY_NOT_ALLOWED'
  | 'TRANSFER_NOT_ALLOWED'
  | 'SEAT_UNAVAILABLE'
  | 'PLAYER_NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'HOST_ONLY'
  | 'INVALID_STATE'
  | 'DECK_INVALID';

export interface EngineError {
  code: EngineErrorCode;
  message: string;
  detail?: string;
}

export interface ActionAvailability {
  enabled: boolean;
  reason: string | null;
}

export interface AmountActionAvailability extends ActionAvailability {
  minTotal: ChipAmount | null;
  maxTotal: ChipAmount | null;
}

export interface LegalActions {
  playerId: string;
  canAct: boolean;
  amountOwed: ChipAmount;
  callAmount: ChipAmount;
  effectiveStack: ChipAmount;
  check: ActionAvailability;
  call: ActionAvailability;
  fold: ActionAvailability;
  bet: AmountActionAvailability;
  raise: AmountActionAvailability;
  allIn: ActionAvailability;
}

export interface EngineContext {
  nowIso: string;
  shuffledDeck?: Card[];
}

export type EngineResult =
  | { ok: true; state: GameState; events: ActionEvent[] }
  | { ok: false; state: GameState; error: EngineError };

export interface EvaluatedWinner {
  playerId: string;
  description: string;
}
