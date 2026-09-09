import { describe, expect, it } from 'vitest';
import { asChipAmount } from '@/lib/poker/money';
import type { ActionEvent, GameState } from '@/lib/poker/types';
import {
  createIntegrationRoom,
  integrationClient,
  integrationRepository,
  integrationUsesServiceRole,
} from '@/test/helpers/live-supabase';

interface WritableRoomQuery {
  update(value: unknown): {
    eq(column: string, value: string): Promise<{ error: { message: string } | null }>;
  };
}

function nextState(state: GameState, version = state.stateVersion + 1): GameState {
  return { ...structuredClone(state), stateVersion: version, status: 'active' };
}

function event(sequence = 1): ActionEvent {
  return {
    sequence,
    type: 'game_resumed',
    phase: 'lobby',
    timestamp: '2026-09-04T17:00:00.000Z',
  };
}

describe('atomic Supabase persistence', () => {
  it('creates the room and host player in one transaction', async () => {
    const created = await createIntegrationRoom();
    const room = await integrationRepository.getRoom(created.roomId);
    expect(room).toMatchObject({ ok: true, value: { stateVersion: 0, hostId: created.participantId } });
    const { data, error } = await integrationClient.from('game_players').select('id,seat').eq('room_id', created.roomId);
    expect(error).toBeNull();
    expect(data).toEqual([{ id: created.participantId, seat: 0 }]);
  });

  it('never allocates a duplicate seat or more than six players in a 20-way race', async () => {
    const created = await createIntegrationRoom();
    const joins = await Promise.all(Array.from({ length: 20 }, (_, index) => integrationRepository.joinRoom({
      roomId: created.roomId,
      name: `Join ${index}`,
      participantId: crypto.randomUUID(),
    })));
    const accepted = joins.filter((result) => result.ok);
    const rejected = joins.filter((result) => !result.ok);
    expect(accepted).toHaveLength(5);
    expect(rejected).toHaveLength(15);
    expect(rejected.every((result) => !result.ok && result.error.code === 'ROOM_FULL')).toBe(true);
    const { data, error } = await integrationClient.from('game_players').select('seat').eq('room_id', created.roomId).order('seat');
    expect(error).toBeNull();
    expect(data?.map(({ seat }) => seat)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('accepts exactly one of 100 commands at the same expected revision', async () => {
    const created = await createIntegrationRoom();
    const state = nextState(created.state);
    const attempts = await Promise.all(Array.from({ length: 100 }, (_, index) => integrationRepository.commitCommand({
      roomId: created.roomId,
      expectedVersion: 0,
      commandId: `race-${created.roomId}-${index}`,
      commandType: 'RESUME_GAME',
      playerId: created.participantId,
      nextState: state,
      events: [event()],
    })));
    const accepted = attempts.filter((result) => result.ok);
    expect(accepted).toHaveLength(1);
    expect(attempts.filter((result) => !result.ok && result.error.code === 'REVISION_CONFLICT')).toHaveLength(99);
    const latest = await integrationRepository.getRoom(created.roomId);
    expect(latest).toMatchObject({ ok: true, value: { stateVersion: 1 } });
    const { data } = await integrationClient.from('game_action_events').select('sequence,state_version').eq('room_id', created.roomId);
    expect(data).toEqual([{ sequence: 1, state_version: 1 }]);
  });

  it('returns the first committed result for a duplicate command ID', async () => {
    const created = await createIntegrationRoom();
    const input = {
      roomId: created.roomId,
      expectedVersion: 0,
      commandId: `duplicate-${created.roomId}`,
      commandType: 'RESUME_GAME',
      playerId: created.participantId,
      nextState: nextState(created.state),
      events: [event()],
    };
    const first = await integrationRepository.commitCommand(input);
    const second = await integrationRepository.commitCommand(input);
    expect(first).toMatchObject({ ok: true, value: { version: 1, duplicate: false } });
    expect(second).toMatchObject({ ok: true, value: { version: 1, duplicate: true } });
    const { data } = await integrationClient.from('game_action_events').select('id').eq('room_id', created.roomId);
    expect(data).toHaveLength(1);
  });

  it('leaves every row unchanged when next-state validation fails', async () => {
    const created = await createIntegrationRoom();
    const failed = await integrationRepository.commitCommand({
      roomId: created.roomId,
      expectedVersion: 0,
      commandId: `invalid-${created.roomId}`,
      commandType: 'PLAYER_ACTION',
      playerId: created.participantId,
      nextState: nextState(created.state, 99),
      events: [event()],
    });
    expect(failed).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(await integrationRepository.getRoom(created.roomId)).toMatchObject({ ok: true, value: { stateVersion: 0 } });
    const { data } = await integrationClient.from('game_action_events').select('id').eq('room_id', created.roomId);
    expect(data).toHaveLength(0);
  });

  it('restores only the latest eligible player action through a new revision', async () => {
    const created = await createIntegrationRoom();
    const changed = nextState(created.state);
    changed.players[0].stack = asChipAmount(changed.players[0].stack - 100);
    changed.players[0].handContribution = asChipAmount(100);
    const committed = await integrationRepository.commitCommand({
      roomId: created.roomId,
      expectedVersion: 0,
      commandId: `action-${created.roomId}`,
      commandType: 'PLAYER_ACTION',
      playerId: created.participantId,
      nextState: changed,
      events: [{ ...event(), type: 'player_action', action: 'bet', amount: asChipAmount(100) }],
    });
    expect(committed.ok).toBe(true);
    const undone = await integrationRepository.undoLastCommand({
      roomId: created.roomId,
      expectedVersion: 1,
      commandId: `undo-${created.roomId}`,
      playerId: created.participantId,
    });
    expect(undone).toMatchObject({ ok: true, value: { version: 2, state: { stateVersion: 2 } } });
    if (undone.ok) expect(undone.value.state.players[0].stack).toBe(created.state.players[0].stack);
  });

  it('blocks direct anonymous game-state writes', async () => {
    expect(integrationUsesServiceRole, 'RLS verification requires the public anon key, not a service-role key').toBe(false);
    const created = await createIntegrationRoom();
    const writableRooms = integrationClient.from('game_rooms') as unknown as WritableRoomQuery;
    const { error } = await writableRooms.update({ state_version: 999 }).eq('id', created.roomId);
    expect(error).not.toBeNull();
  });
});
