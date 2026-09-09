import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { classifyTransportError } from '@/lib/errors';
import type { ActionEvent, GameState, TableSettings } from '@/lib/poker/types';
import type { Database } from '@/types/database';
import type {
  CommitResult,
  GameRepository,
  Json,
  ParticipantRecord,
  RepositoryError,
  RepositoryErrorCode,
  RepositoryResult,
  RoomSnapshot,
} from './game-repository';

type RpcObject = Record<string, unknown>;

/**
 * Nothing waits for ever.
 *
 * The loading contract gives every network call eight seconds to reach content,
 * a typed error or a retry state. An aborted request surfaces as an AbortError,
 * which `classifyTransportError` turns into REQUEST_TIMEOUT, so the player is
 * told the service did not answer rather than being left on a spinner.
 */
export const REQUEST_TIMEOUT_MS = 8_000;

export function requestTimeoutSignal(milliseconds = REQUEST_TIMEOUT_MS): AbortSignal | undefined {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(milliseconds)
    : undefined;
}

function withTimeout<T extends { abortSignal(signal: AbortSignal): T }>(builder: T): T {
  const signal = requestTimeoutSignal();
  return signal ? builder.abortSignal(signal) : builder;
}

function isObject(value: unknown): value is RpcObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asJson(value: unknown): Json {
  return value as Json;
}

function repositoryError(value: unknown, fallback: RepositoryErrorCode = 'UNKNOWN'): RepositoryError {
  if (isObject(value)) {
    return {
      code: typeof value.code === 'string' ? value.code as RepositoryErrorCode : fallback,
      message: typeof value.message === 'string' ? value.message : 'The operation could not be completed',
      currentVersion: typeof value.currentVersion === 'number' ? value.currentVersion : undefined,
      cause: value,
    };
  }
  return classifyTransportError(value);
}

function participantFromRow(row: RpcObject): ParticipantRecord {
  return {
    id: String(row.id), roomId: String(row.room_id), name: String(row.name), seat: Number(row.seat),
    status: String(row.status), connected: Boolean(row.connected), lastSeenAt: String(row.last_seen_at),
    buyIns: Number(row.buy_ins), totalBuyIn: Number(row.total_buy_in),
  };
}

function roomFromRow(row: RpcObject): RoomSnapshot {
  return {
    id: String(row.id), hostId: String(row.host_id), state: row.game_state as GameState,
    stateVersion: Number(row.state_version), status: String(row.status), expiresAt: String(row.expires_at),
  };
}

function parseCommit(data: unknown): RepositoryResult<CommitResult> {
  if (!isObject(data) || data.ok !== true) return { ok: false, error: repositoryError(data) };
  return {
    ok: true,
    value: {
      state: data.state as GameState,
      version: Number(data.version),
      events: (data.events ?? []) as ActionEvent[],
      duplicate: Boolean(data.duplicate),
    },
  };
}

export class SupabaseGameRepository implements GameRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  private async rpc(name: keyof Database['public']['Functions'], args: Record<string, Json>): Promise<RepositoryResult<RpcObject>> {
    try {
      const { data, error } = await withTimeout(this.client.rpc(name, args as never));
      if (error) return { ok: false, error: repositoryError(error, 'SERVICE_UNAVAILABLE') };
      if (!isObject(data) || data.ok !== true) return { ok: false, error: repositoryError(data) };
      return { ok: true, value: data };
    } catch (error) {
      return { ok: false, error: classifyTransportError(error) };
    }
  }

  async createRoom(input: {
    roomId: string; name: string; participantId: string; settings: TableSettings; initialState: GameState;
  }): Promise<RepositoryResult<{ room: RoomSnapshot; player: ParticipantRecord }>> {
    const result = await this.rpc('create_room', {
      p_room_id: input.roomId, p_name: input.name, p_participant_id: input.participantId,
      p_settings: asJson(input.settings), p_initial_state: asJson(input.initialState),
    });
    if (!result.ok) return result;
    return { ok: true, value: { room: roomFromRow(result.value.room as RpcObject), player: participantFromRow(result.value.player as RpcObject) } };
  }

  async joinRoom(input: { roomId: string; name: string; participantId: string }): Promise<RepositoryResult<{ room: RoomSnapshot; player: ParticipantRecord; reconnected: boolean }>> {
    const result = await this.rpc('join_room', { p_room_id: input.roomId, p_name: input.name, p_participant_id: input.participantId });
    if (!result.ok) return result;
    return {
      ok: true,
      value: {
        room: roomFromRow(result.value.room as RpcObject),
        player: participantFromRow(result.value.player as RpcObject),
        reconnected: Boolean(result.value.reconnected),
      },
    };
  }

  async getRoom(roomId: string): Promise<RepositoryResult<RoomSnapshot>> {
    try {
      const { data, error } = await withTimeout(this.client.from('game_rooms').select('*').eq('id', roomId)).maybeSingle();
      if (error) return { ok: false, error: repositoryError(error, 'SERVICE_UNAVAILABLE') };
      if (!data) return { ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'Room does not exist' } };
      return { ok: true, value: roomFromRow(data as unknown as RpcObject) };
    } catch (error) {
      return { ok: false, error: classifyTransportError(error) };
    }
  }

  async commitCommand(input: {
    roomId: string; expectedVersion: number; commandId: string; commandType: string; playerId?: string;
    nextState: GameState; events: ActionEvent[];
  }): Promise<RepositoryResult<CommitResult>> {
    const result = await this.rpc('commit_game_command', {
      p_room_id: input.roomId, p_expected_version: input.expectedVersion, p_command_id: input.commandId,
      p_command_type: input.commandType, p_player_id: input.playerId ?? '', p_next_state: asJson(input.nextState),
      p_events: asJson(input.events),
    });
    return result.ok ? parseCommit(result.value) : result;
  }

  async undoLastCommand(input: { roomId: string; expectedVersion: number; commandId: string; playerId: string }): Promise<RepositoryResult<CommitResult>> {
    const result = await this.rpc('undo_last_command', {
      p_room_id: input.roomId, p_expected_version: input.expectedVersion,
      p_command_id: input.commandId, p_player_id: input.playerId,
    });
    return result.ok ? parseCommit(result.value) : result;
  }

  async setPresence(input: { roomId: string; participantId: string; connected: boolean }): Promise<RepositoryResult<ParticipantRecord>> {
    const result = await this.rpc('set_participant_presence', {
      p_room_id: input.roomId, p_participant_id: input.participantId, p_connected: input.connected,
    });
    if (!result.ok) return result;
    return { ok: true, value: participantFromRow(result.value.player as RpcObject) };
  }

  async listParticipants(roomId: string): Promise<RepositoryResult<ParticipantRecord[]>> {
    try {
      const { data, error } = await withTimeout(this.client.from('game_players').select('*').eq('room_id', roomId));
      if (error) return { ok: false, error: repositoryError(error, 'SERVICE_UNAVAILABLE') };
      return { ok: true, value: (data ?? []).map((row) => participantFromRow(row as unknown as RpcObject)) };
    } catch (error) {
      return { ok: false, error: classifyTransportError(error) };
    }
  }

  subscribeRoom(
    roomId: string,
    onSnapshot: (snapshot: RoomSnapshot) => void,
    onError: (error: RepositoryError) => void,
    onReady?: () => void,
  ): () => void {
    const channel: RealtimeChannel = this.client
      .channel(`room:${roomId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_rooms', filter: `id=eq.${roomId}` }, (payload) => {
        try { onSnapshot(roomFromRow(payload.new as RpcObject)); } catch (error) { onError(repositoryError(error)); }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') onReady?.();
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') onError({ code: 'SERVICE_UNAVAILABLE', message: 'Realtime connection failed' });
      });
    return () => { void this.client.removeChannel(channel); };
  }
}
