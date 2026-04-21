import { Room, Player, GamePhase, Card } from '@/types';
import { createDeck, shuffleDeck } from './deck';
import { evaluateHands } from './hand-evaluator';
import { chipsFromPreset } from './chip-presets';
import { updateRoom, updatePlayer, updatePlayers, logAction, getPlayers } from './supabase';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function activePlayers(players: Player[]): Player[] {
  return players.filter((p) => p.status === 'active' || p.status === 'all_in');
}

function bettingPlayers(players: Player[]): Player[] {
  return players.filter((p) => p.status === 'active');
}

/** Seat order starting after `fromSeat`, wrapping around, among the given set */
function nextSeat(players: Player[], fromSeat: number): Player | null {
  const sorted = [...players].sort((a, b) => a.seat - b.seat);
  // Try seats after fromSeat, then wrap
  const after = sorted.filter((p) => p.seat > fromSeat);
  const wrap  = sorted.filter((p) => p.seat <= fromSeat);
  return [...after, ...wrap][0] ?? null;
}

function highestBet(players: Player[]): number {
  return Math.max(0, ...players.map((p) => p.current_bet));
}

// ---------------------------------------------------------------------------
// Start a new hand
// ---------------------------------------------------------------------------

export async function startHand(room: Room, players: Player[]): Promise<void> {
  const eligible = players.filter((p) => p.status !== 'sitting_out' && p.chips > 0);
  if (eligible.length < 2) return;

  // Rotate dealer
  const dealerSeat = eligible.length === 1
    ? eligible[0].seat
    : (nextSeat(eligible, room.dealer_seat)?.seat ?? eligible[0].seat);

  const deck = shuffleDeck(createDeck());
  let deckIndex = 0;

  // Deal 2 hole cards to each active player in seat order
  const sorted = [...eligible].sort((a, b) => a.seat - b.seat);
  const playerUpdates: Partial<Player>[] = [];

  for (const p of sorted) {
    const holeCards: Card[] = [deck[deckIndex++], deck[deckIndex++]];
    playerUpdates.push({
      id: p.id,
      hole_cards: holeCards,
      current_bet: 0,
      total_bet_this_hand: 0,
      status: 'active',
      revealed: false,
    });
  }

  // Determine blinds
  const { smallBlind, bigBlind } = room.preset;

  const sbPlayer = nextSeat(eligible, dealerSeat);
  const bbPlayer = sbPlayer ? nextSeat(eligible, sbPlayer.seat) : null;
  const firstActor = bbPlayer ? nextSeat(eligible, bbPlayer.seat) : sbPlayer;

  // Apply blind bets
  for (const update of playerUpdates) {
    const p = players.find((x) => x.id === update.id)!;
    if (p.id === sbPlayer?.id) {
      const bet = Math.min(smallBlind, p.chips);
      update.current_bet = bet;
      update.total_bet_this_hand = bet;
      update.chips = p.chips - bet;
      if (update.chips === 0) update.status = 'all_in';
    }
    if (p.id === bbPlayer?.id) {
      const bet = Math.min(bigBlind, p.chips);
      update.current_bet = bet;
      update.total_bet_this_hand = bet;
      update.chips = p.chips - bet;
      if (update.chips === 0) update.status = 'all_in';
    }
  }

  const pot = playerUpdates.reduce((s, u) => s + (u.current_bet ?? 0), 0);

  await updatePlayers(playerUpdates as (Partial<Player> & { id: string })[]);

  await updateRoom(room.id, {
    status: 'active',
    dealer_seat: dealerSeat,
    pot,
    community_cards: [],
    current_phase: 'preflop',
    current_actor: firstActor?.id ?? null,
    last_aggressor: bbPlayer?.id ?? null,
    deck,
    deck_index: deckIndex,
  });
}

// ---------------------------------------------------------------------------
// Process a player action
// ---------------------------------------------------------------------------

export async function processAction(
  room: Room,
  players: Player[],
  actingPlayer: Player,
  action: 'fold' | 'call' | 'check' | 'bet' | 'raise' | 'all_in',
  amount: number = 0
): Promise<void> {
  const maxBet = highestBet(players);
  let newChips = actingPlayer.chips;
  let addedToPot = 0;
  let newCurrentBet = actingPlayer.current_bet;
  let newStatus = actingPlayer.status;
  let newLastAggressor = room.last_aggressor;

  switch (action) {
    case 'fold':
      newStatus = 'folded';
      break;

    case 'check':
      // No chip movement — only valid when current_bet === maxBet
      break;

    case 'call': {
      const toCall = Math.min(maxBet - actingPlayer.current_bet, actingPlayer.chips);
      newChips -= toCall;
      addedToPot = toCall;
      newCurrentBet = actingPlayer.current_bet + toCall;
      if (newChips === 0) newStatus = 'all_in';
      break;
    }

    case 'bet':
    case 'raise': {
      const toAdd = Math.min(amount - actingPlayer.current_bet, actingPlayer.chips);
      newChips -= toAdd;
      addedToPot = toAdd;
      newCurrentBet = actingPlayer.current_bet + toAdd;
      newLastAggressor = actingPlayer.id;
      if (newChips === 0) newStatus = 'all_in';
      break;
    }

    case 'all_in': {
      addedToPot = actingPlayer.chips;
      newCurrentBet = actingPlayer.current_bet + actingPlayer.chips;
      newChips = 0;
      newStatus = 'all_in';
      if (newCurrentBet > maxBet) newLastAggressor = actingPlayer.id;
      break;
    }
  }

  await logAction({
    room_id: room.id,
    player_id: actingPlayer.id,
    action,
    amount: addedToPot,
    phase: room.current_phase,
  });

  await updatePlayer(actingPlayer.id, {
    chips: newChips,
    current_bet: newCurrentBet,
    total_bet_this_hand: actingPlayer.total_bet_this_hand + addedToPot,
    status: newStatus,
  });

  const updatedPlayers = players.map((p) =>
    p.id === actingPlayer.id
      ? { ...p, chips: newChips, current_bet: newCurrentBet, status: newStatus }
      : p
  );

  const newPot = room.pot + addedToPot;

  // Check if hand is over (only one active player left)
  const stillIn = activePlayers(updatedPlayers);
  if (stillIn.length === 1 && action === 'fold') {
    await awardPot(room.id, newPot, [stillIn[0]], updatedPlayers, 'High Card');
    return;
  }

  // Check if we should advance the phase or find next actor
  const nextActor = findNextActor(updatedPlayers, actingPlayer, room, newLastAggressor);

  if (nextActor === null) {
    await advancePhase(room, updatedPlayers, newPot, newLastAggressor);
  } else {
    await updateRoom(room.id, {
      pot: newPot,
      last_aggressor: newLastAggressor,
      current_actor: nextActor.id,
    });
  }
}

// ---------------------------------------------------------------------------
// Find the next actor in a betting round
// ---------------------------------------------------------------------------

function findNextActor(
  players: Player[],
  justActed: Player,
  room: Room,
  lastAggressor: string | null
): Player | null {
  const canBet = bettingPlayers(players);
  if (canBet.length === 0) return null;

  const maxBet = highestBet(players);
  const sorted = [...canBet].sort((a, b) => a.seat - b.seat);

  // Candidates are players after the acting player (seat order, wrapping)
  const after = sorted.filter((p) => p.seat > justActed.seat);
  const wrap  = sorted.filter((p) => p.seat <= justActed.seat);
  const candidates = [...after, ...wrap];

  for (const candidate of candidates) {
    // Stop when we reach the last aggressor (betting round is closed)
    if (candidate.id === lastAggressor) return null;
    // Skip players who have matched the bet
    if (candidate.current_bet < maxBet) return candidate;
    // If nobody has a bet to match and we've gone around, stop
  }

  // Everyone has acted and matched — round is complete
  return null;
}

// ---------------------------------------------------------------------------
// Advance to next phase
// ---------------------------------------------------------------------------

async function advancePhase(
  room: Room,
  players: Player[],
  pot: number,
  lastAggressor: string | null
): Promise<void> {
  const phaseOrder: GamePhase[] = ['preflop', 'flop', 'turn', 'river', 'showdown'];
  const currentIndex = phaseOrder.indexOf(room.current_phase);
  const nextPhase = phaseOrder[currentIndex + 1] ?? 'showdown';

  // Reset bets for new round
  const resetUpdates = players
    .filter((p) => p.status === 'active' || p.status === 'all_in')
    .map((p) => ({ id: p.id, current_bet: 0 }));
  await updatePlayers(resetUpdates as (Partial<Player> & { id: string })[]);

  const updatedPlayers = players.map((p) =>
    resetUpdates.find((u) => u.id === p.id) ? { ...p, current_bet: 0 } : p
  );

  if (nextPhase === 'showdown') {
    await triggerShowdown(room, updatedPlayers, pot);
    return;
  }

  // Deal community cards
  let { deck, deck_index } = room;
  let communityCards = [...room.community_cards];
  const cardsToDeal = nextPhase === 'flop' ? 3 : 1;
  for (let i = 0; i < cardsToDeal; i++) {
    communityCards.push(deck[deck_index++]);
  }

  // First actor post-flop: left of dealer
  const active = bettingPlayers(updatedPlayers);
  const firstActor = nextSeat(active, room.dealer_seat);

  await updateRoom(room.id, {
    pot,
    community_cards: communityCards,
    current_phase: nextPhase,
    current_actor: firstActor?.id ?? null,
    last_aggressor: null,
    deck,
    deck_index,
  });
}

// ---------------------------------------------------------------------------
// Showdown
// ---------------------------------------------------------------------------

async function triggerShowdown(room: Room, players: Player[], pot: number): Promise<void> {
  await updateRoom(room.id, {
    pot,
    current_phase: 'showdown',
    current_actor: null,
  });
  // Clients handle the countdown + reveal sequence.
  // After all players are revealed, host client calls resolveShowdown().
}

export async function resolveShowdown(room: Room, players: Player[]): Promise<void> {
  const contenders = activePlayers(players);

  const { winnerIds, handName } = evaluateHands(
    contenders.map((p) => ({ id: p.id, holeCards: p.hole_cards })),
    room.community_cards
  );

  const winners = contenders.filter((p) => winnerIds.includes(p.id));
  await awardPot(room.id, room.pot, winners, players, handName);
}

// ---------------------------------------------------------------------------
// Award pot
// ---------------------------------------------------------------------------

async function awardPot(
  roomId: string,
  pot: number,
  winners: Player[],
  allPlayers: Player[],
  handName: string
): Promise<void> {
  const share = Math.floor((pot / winners.length) * 100) / 100;

  const winnerUpdates = winners.map((w) => ({
    id: w.id,
    chips: w.chips + share,
  }));

  await updatePlayers(winnerUpdates as (Partial<Player> & { id: string })[]);

  await updateRoom(roomId, {
    pot: 0,
    current_phase: 'waiting',
    current_actor: null,
    last_aggressor: null,
    community_cards: [],
    deck: [],
    deck_index: 0,
    // Store winner info for announcement — piggyback on a transient field via status
    status: 'active',
  });

  // Log the win
  for (const w of winners) {
    await logAction({
      room_id: roomId,
      player_id: w.id,
      action: 'bet', // reuse as win marker — clients detect via phase transition
      amount: share,
      phase: 'showdown',
    });
  }
}

// ---------------------------------------------------------------------------
// Rebuy
// ---------------------------------------------------------------------------

export async function processBuy(room: Room, player: Player): Promise<void> {
  const addedChips = chipsFromPreset(room.preset);
  await updatePlayer(player.id, {
    chips: player.chips + addedChips,
    buy_ins: player.buy_ins + 1,
    status: player.chips === 0 ? 'active' : player.status,
  });
  await logAction({
    room_id: room.id,
    player_id: player.id,
    action: 'rebuy',
    amount: room.buy_in,
    phase: null,
  });
}

// ---------------------------------------------------------------------------
// Host transfer on disconnect
// ---------------------------------------------------------------------------

export async function transferHostIfNeeded(
  room: Room,
  players: Player[],
  disconnectedId: string
): Promise<void> {
  if (room.host_id !== disconnectedId) return;

  const remaining = players
    .filter((p) => p.id !== disconnectedId && p.status !== 'sitting_out')
    .sort((a, b) => a.seat - b.seat);

  if (remaining.length === 0) {
    await updateRoom(room.id, { status: 'finished' });
    return;
  }

  await updateRoom(room.id, { host_id: remaining[0].id });
}
