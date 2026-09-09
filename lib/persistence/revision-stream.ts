import type { RoomSnapshot } from './game-repository';

export type RevisionDecision =
  | { type: 'ignore'; snapshot: RoomSnapshot }
  | { type: 'accept'; snapshot: RoomSnapshot }
  | {
    type: 'reload';
    snapshot: RoomSnapshot;
    /** 'gap' means revisions were missed. 'incomplete' means the payload had no snapshot. */
    reason: 'gap' | 'incomplete';
    missingFrom: number;
    missingTo: number;
  };

/**
 * What to do with a snapshot that arrived over the realtime channel.
 *
 * The state version decides the order. Anything at or below the local version
 * is a repeat and is dropped; exactly one ahead is applied; a jump means
 * revisions were missed and the table has to be read again.
 *
 * A payload can also arrive without its game state at all. Realtime hands over
 * an empty row when it cannot deliver the record, and publishing that blanks
 * the table and crashes every reader of `state.players`. Treat it as a reason
 * to read the table, never as a new state.
 */
export function reconcileRevision(current: RoomSnapshot, incoming: RoomSnapshot | null | undefined): RevisionDecision {
  if (!incoming || !incoming.state || !Array.isArray(incoming.state.players)) {
    return {
      type: 'reload',
      snapshot: current,
      reason: 'incomplete',
      missingFrom: current.stateVersion + 1,
      missingTo: current.stateVersion + 1,
    };
  }
  if (incoming.stateVersion <= current.stateVersion) return { type: 'ignore', snapshot: current };
  if (incoming.stateVersion === current.stateVersion + 1) return { type: 'accept', snapshot: incoming };
  return {
    type: 'reload',
    snapshot: current,
    reason: 'gap',
    missingFrom: current.stateVersion + 1,
    missingTo: incoming.stateVersion - 1,
  };
}
