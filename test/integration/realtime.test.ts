import { describe, expect, it } from 'vitest';
import { reconcileRevision } from '@/lib/persistence/revision-stream';
import { toUserFacingError } from '@/lib/errors';
import type { RoomSnapshot } from '@/lib/persistence/game-repository';
import type { GameState } from '@/lib/poker/types';
import {
  createIntegrationRoom,
  integrationClient,
  integrationRepository,
} from '@/test/helpers/live-supabase';

function bump(state: GameState, version: number): GameState {
  const next = structuredClone(state);
  next.stateVersion = version;
  next.status = 'active';
  return next;
}

async function commit(roomId: string, state: GameState, from: number, playerId: string, label: string) {
  return integrationRepository.commitCommand({
    roomId,
    expectedVersion: from,
    commandId: `${label}-${roomId}-${from}`,
    commandType: 'RESUME_GAME',
    playerId,
    nextState: bump(state, from + 1),
    events: [{ sequence: from + 1, type: 'game_resumed', phase: 'lobby', timestamp: new Date().toISOString() }],
  });
}

/**
 * Subscribes, and resolves `ready` only once the channel is live.
 *
 * Waiting a fixed number of milliseconds before writing is a race. The write
 * can land before the channel attaches, and then nothing is ever delivered.
 */
function watchRevision(roomId: string, atLeast: number, timeoutMs = 30_000) {
  let unsubscribe = () => {};
  let markReady = () => {};
  const ready = new Promise<void>((resolve) => { markReady = resolve; });
  const arrived = new Promise<RoomSnapshot>((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error(`No realtime snapshot reached revision ${atLeast} within ${timeoutMs}ms`));
    }, timeoutMs);
    unsubscribe = integrationRepository.subscribeRoom(
      roomId,
      (snapshot) => {
        if (snapshot.stateVersion < atLeast) return;
        clearTimeout(timer);
        unsubscribe();
        resolve(snapshot);
      },
      (error) => {
        clearTimeout(timer);
        unsubscribe();
        reject(new Error(`${error.code}: ${error.message}`));
      },
      () => markReady(),
    );
  });
  return { ready, arrived };
}

describe('realtime ordering, duplicates and error copy', () => {
  it('delivers a committed revision over the subscription', async () => {
    const created = await createIntegrationRoom();
    const { ready, arrived } = watchRevision(created.roomId, 1);
    await ready;
    const committed = await commit(created.roomId, created.state, 0, created.participantId, 'live');
    expect(committed.ok).toBe(true);
    const snapshot = await arrived;
    expect(snapshot.stateVersion).toBeGreaterThanOrEqual(1);
    expect(snapshot.id).toBe(created.roomId);
  });

  it('writes one contiguous event sequence across several revisions', async () => {
    const created = await createIntegrationRoom();
    for (let version = 0; version < 3; version += 1) {
      const result = await commit(created.roomId, created.state, version, created.participantId, 'seq');
      expect(result.ok).toBe(true);
    }
    const { data } = await integrationClient
      .from('game_action_events').select('sequence,state_version').eq('room_id', created.roomId).order('sequence');
    expect(data?.map(({ sequence }) => sequence)).toEqual([1, 2, 3]);
    expect(data?.map(({ state_version }) => state_version)).toEqual([1, 2, 3]);
  });

  it('returns the first result for a repeated command and adds no second event', async () => {
    const created = await createIntegrationRoom();
    const first = await commit(created.roomId, created.state, 0, created.participantId, 'retry');
    const replay = await commit(created.roomId, created.state, 0, created.participantId, 'retry');
    expect(first).toMatchObject({ ok: true, value: { version: 1, duplicate: false } });
    expect(replay).toMatchObject({ ok: true, value: { version: 1, duplicate: true } });
    const { data } = await integrationClient
      .from('game_action_events').select('id').eq('room_id', created.roomId);
    expect(data).toHaveLength(1);
  });

  it('ignores a stale snapshot and reloads on a gap, against real revisions', async () => {
    const created = await createIntegrationRoom();
    const start = await integrationRepository.getRoom(created.roomId);
    expect(start.ok).toBe(true);
    if (!start.ok) return;
    for (let version = 0; version < 3; version += 1) {
      expect((await commit(created.roomId, created.state, version, created.participantId, 'gap')).ok).toBe(true);
    }
    const latest = await integrationRepository.getRoom(created.roomId);
    expect(latest.ok).toBe(true);
    if (!latest.ok) return;

    expect(reconcileRevision(latest.value, start.value).type).toBe('ignore');
    expect(reconcileRevision(latest.value, latest.value).type).toBe('ignore');
    expect(reconcileRevision(start.value, latest.value)).toMatchObject({
      type: 'reload', missingFrom: 1, missingTo: 2,
    });
  });

  it('gives a revision conflict its own copy rather than a missing room', async () => {
    const created = await createIntegrationRoom();
    expect((await commit(created.roomId, created.state, 0, created.participantId, 'copy')).ok).toBe(true);
    const stale = await commit(created.roomId, created.state, 0, created.participantId, 'stale');
    expect(stale).toMatchObject({ ok: false, error: { code: 'REVISION_CONFLICT' } });
    if (stale.ok) return;

    const copy = toUserFacingError({ code: 'REVISION_CONFLICT', message: '' });
    expect(copy.title).toBe('Game moved on');
    expect(copy.action).toBe('refresh');
    expect(copy.title).not.toContain('not found');
  });

  it('reports a missing room as a missing room and nothing else', async () => {
    const absent = await integrationRepository.getRoom('ZZZZZ');
    expect(absent).toMatchObject({ ok: false, error: { code: 'ROOM_NOT_FOUND' } });
    if (absent.ok) return;
    expect(toUserFacingError(absent.error).action).toBe('home');
  });
});
