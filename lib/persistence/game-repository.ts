import type { ActionEvent, GameState, TableSettings } from '@/lib/poker/types';

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type RepositoryErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_ENDED'
  | 'ROOM_FULL'
  | 'ROOM_EXISTS'
  | 'REGISTRATION_CLOSED'
  | 'PARTICIPANT_NOT_RECOGNIZED'
  | 'REVISION_CONFLICT'
  | 'COMMAND_ID_CONFLICT'
  | 'UNDO_NOT_ALLOWED'
  | 'HOST_ONLY'
  | 'VALIDATION_ERROR'
  | 'NETWORK_OFFLINE'
  | 'REQUEST_TIMEOUT'
  | 'SERVICE_UNAVAILABLE'
  | 'UNKNOWN';

export interface RepositoryError {
  code: RepositoryErrorCode;
  message: string;
  currentVersion?: number;
  cause?: unknown;
}

export type RepositoryResult<T> = { ok: true; value: T } | { ok: false; error: RepositoryError };

export interface RoomSnapshot {
  id: string;
  hostId: string;
  state: GameState;
  stateVersion: number;
  status: string;
  expiresAt: string;
}

export interface ParticipantRecord {
  id: string;
  roomId: string;
  name: string;
  seat: number;
  status: string;
  connected: boolean;
  lastSeenAt: string;
  buyIns: number;
  totalBuyIn: number;
}

export interface CommitResult {
  state: GameState;
  version: number;
  events: ActionEvent[];
  duplicate: boolean;
}

export interface GameRepository {
  createRoom(input: {
    roomId: string; name: string; participantId: string; settings: TableSettings; initialState: GameState;
  }): Promise<RepositoryResult<{ room: RoomSnapshot; player: ParticipantRecord }>>;
  joinRoom(input: { roomId: string; name: string; participantId: string }): Promise<RepositoryResult<{ room: RoomSnapshot; player: ParticipantRecord; reconnected: boolean }>>;
  getRoom(roomId: string): Promise<RepositoryResult<RoomSnapshot>>;
  commitCommand(input: {
    roomId: string; expectedVersion: number; commandId: string; commandType: string; playerId?: string;
    nextState: GameState; events: ActionEvent[];
  }): Promise<RepositoryResult<CommitResult>>;
  undoLastCommand(input: { roomId: string; expectedVersion: number; commandId: string; playerId: string }): Promise<RepositoryResult<CommitResult>>;
  setPresence(input: { roomId: string; participantId: string; connected: boolean }): Promise<RepositoryResult<ParticipantRecord>>;
  /**
   * The seated players with their live presence. Presence never enters the
   * game snapshot, because a heartbeat must not bump the revision, so this is
   * the only place a client can read who is actually still at the table.
   */
  listParticipants(roomId: string): Promise<RepositoryResult<ParticipantRecord[]>>;
  /**
   * `onReady` fires once the channel is live. A revision committed between the
   * first load and that moment is never delivered, so the caller reloads there
   * rather than sitting on a stale table.
   */
  subscribeRoom(
    roomId: string,
    onSnapshot: (snapshot: RoomSnapshot) => void,
    onError: (error: RepositoryError) => void,
    onReady?: () => void,
  ): () => void;
}
