export type Suit = 's' | 'h' | 'd' | 'c';
export type Rank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'T' | 'J' | 'Q' | 'K' | 'A';

export interface Card {
  rank: Rank;
  suit: Suit;
}

export type GamePhase = 'waiting' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
export type RoomStatus = 'waiting' | 'active' | 'finished';
export type PlayerStatus = 'active' | 'folded' | 'all_in' | 'sitting_out';

export interface ChipPreset {
  name: 'Classic' | 'Balanced' | 'High Roller';
  denominations: number[];
  counts: number[];
  smallBlind: number;
  bigBlind: number;
}

export interface Room {
  id: string;
  host_id: string;
  buy_in: number;
  preset: ChipPreset;
  status: RoomStatus;
  dealer_seat: number;
  pot: number;
  community_cards: Card[];
  current_phase: GamePhase;
  current_actor: string | null;
  last_aggressor: string | null;
  deck: Card[];
  deck_index: number;
  created_at: string;
}

export interface Player {
  id: string;
  room_id: string;
  name: string;
  seat: number;
  chips: number;
  buy_ins: number;
  hole_cards: Card[];
  current_bet: number;
  total_bet_this_hand: number;
  status: PlayerStatus;
  revealed: boolean;
  joined_at: string;
}

export interface Action {
  id: string;
  room_id: string;
  player_id: string;
  action: 'fold' | 'call' | 'raise' | 'check' | 'bet' | 'all_in' | 'rebuy';
  amount: number;
  phase: GamePhase | null;
  created_at: string;
}
