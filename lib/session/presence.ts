import { getLegalActions } from '@/lib/poker/rules';
import type { GameState } from '@/lib/poker/types';

export const PRESENCE_GRACE_MS = 60_000;

function expired(lastSeenAt: string | null, nowMs: number, graceMs: number): boolean {
  if (!lastSeenAt) return false;
  return nowMs - Date.parse(lastSeenAt) >= graceMs;
}

export function timeoutActionForCurrentActor(
  state: GameState,
  nowMs: number,
  graceMs = PRESENCE_GRACE_MS,
): 'check' | 'fold' | null {
  if (!state.currentActorId) return null;
  const actor = state.players.find((player) => player.id === state.currentActorId);
  if (!actor || actor.connected || !expired(actor.lastSeenAt, nowMs, graceMs)) return null;
  return getLegalActions(state, actor.id).check.enabled ? 'check' : 'fold';
}

/**
 * The action to take when the turn clock runs out.
 *
 * The deadline is stored in the committed state, so it is the same instant on
 * every device. Checking is free, so a player who is owed nothing is checked
 * rather than folded; anybody facing a bet is folded.
 */
export function turnTimeoutAction(state: GameState, nowMs: number): 'check' | 'fold' | null {
  if (!state.currentActorId || !state.turnDeadlineAt) return null;
  if (nowMs < Date.parse(state.turnDeadlineAt)) return null;
  return getLegalActions(state, state.currentActorId).check.enabled ? 'check' : 'fold';
}

export function nextHostAfterGrace(
  state: GameState,
  nowMs: number,
  graceMs = PRESENCE_GRACE_MS,
): string | null {
  const host = state.players.find((player) => player.id === state.hostId);
  if (!host || host.connected || !expired(host.lastSeenAt, nowMs, graceMs)) return null;
  const candidates = state.players.filter((player) => player.connected && player.status !== 'eliminated');
  candidates.sort((left, right) => {
    const leftDistance = (left.seat - host.seat + 6) % 6 || 6;
    const rightDistance = (right.seat - host.seat + 6) % 6 || 6;
    return leftDistance - rightDistance;
  });
  return candidates[0]?.id ?? null;
}

/** The live presence of one seated player, as the participant rows carry it. */
export interface PresenceRow {
  id: string;
  connected: boolean;
  lastSeenAt: string;
}

/**
 * Merge live presence into a game snapshot.
 *
 * Presence lives in the participant rows, never in the snapshot, because a
 * heartbeat must not bump the revision. That leaves `connected` and
 * `lastSeenAt` inside the snapshot frozen at the moment each player joined.
 * Ask either question below without merging first and both always answer
 * "everybody is still here".
 */
export function withPresence(state: GameState, rows: PresenceRow[]): GameState {
  if (rows.length === 0) return state;
  const byId = new Map(rows.map((row) => [row.id, row]));
  return {
    ...state,
    players: state.players.map((player) => {
      const row = byId.get(player.id);
      return row ? { ...player, connected: row.connected, lastSeenAt: row.lastSeenAt } : player;
    }),
  };
}

/**
 * True for exactly one connected player: the lowest seated seat.
 *
 * Every open tab notices the same expiry in the same second. Without a single
 * proposer they all submit the same auto-fold, one wins and the rest show the
 * player a revision conflict they did nothing to cause.
 */
export function isTimeoutProposer(state: GameState, participantId: string): boolean {
  const connected = state.players
    .filter((player) => player.connected && player.status !== 'eliminated')
    .sort((left, right) => left.seat - right.seat);
  return connected[0]?.id === participantId;
}
