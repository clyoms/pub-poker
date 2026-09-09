import { describe, expect, it } from 'vitest';
import { getLegalActions } from '@/lib/poker/rules';
import {
  clearParticipantSession,
  loadParticipantSession,
  participantStorageKey,
  saveParticipantSession,
  type ParticipantSession,
  type StorageLike,
} from '@/lib/session/participant-session';
import {
  isTimeoutProposer,
  nextHostAfterGrace,
  timeoutActionForCurrentActor,
  withPresence,
} from '@/lib/session/presence';
import { applyCommand } from '@/lib/poker/engine';
import { act, makeLobbyState, startGame } from '@/test/fixtures/poker-scenarios';

class MemoryStorage implements StorageLike {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

describe('durable participant session and presence', () => {
  it('restores the same room-scoped participant after refresh or restart', () => {
    const storage = new MemoryStorage();
    const session: ParticipantSession = { roomId: 'ABCDE', participantId: 'participant-123', name: 'Casey', createdAt: '2026-09-04T00:00:00Z' };
    saveParticipantSession(session, storage);
    expect(loadParticipantSession('abcde', storage)).toEqual(session);
    expect(storage.getItem(participantStorageKey('ABCDE'))).toContain('participant-123');
    clearParticipantSession('ABCDE', storage);
    expect(loadParticipantSession('ABCDE', storage)).toBeNull();
  });

  it('does not expire an actor or host at 59 seconds', () => {
    const state = startGame(makeLobbyState(2));
    const actor = state.players.find((player) => player.id === state.currentActorId)!;
    actor.connected = false;
    actor.lastSeenAt = '2026-09-04T00:00:00.000Z';
    expect(timeoutActionForCurrentActor(state, Date.parse('2026-09-04T00:00:59.000Z'))).toBeNull();
    expect(nextHostAfterGrace(state, Date.parse('2026-09-04T00:00:59.000Z'))).toBeNull();
  });

  it('auto-folds when chips are owed and auto-checks when checking is legal at 60 seconds', () => {
    let state = startGame(makeLobbyState(2));
    let actor = state.players.find((player) => player.id === state.currentActorId)!;
    actor.connected = false;
    actor.lastSeenAt = '2026-09-04T00:00:00.000Z';
    expect(timeoutActionForCurrentActor(state, Date.parse('2026-09-04T00:01:00.000Z'))).toBe('fold');
    actor.connected = true;
    state = act(state, 'call');
    actor = state.players.find((player) => player.id === state.currentActorId)!;
    expect(getLegalActions(state, actor.id).check.enabled).toBe(true);
    actor.connected = false;
    actor.lastSeenAt = '2026-09-04T00:00:00.000Z';
    expect(timeoutActionForCurrentActor(state, Date.parse('2026-09-04T00:01:00.000Z'))).toBe('check');
  });

  it('transfers an absent host once to the next connected seat clockwise', () => {
    const state = startGame(makeLobbyState(4));
    const host = state.players.find((player) => player.id === state.hostId)!;
    host.connected = false;
    host.lastSeenAt = '2026-09-04T00:00:00.000Z';
    state.players.find((player) => player.id === 'p1')!.connected = false;
    expect(nextHostAfterGrace(state, Date.parse('2026-09-04T00:01:00.000Z'))).toBe('p2');
  });
});

describe('presence reaches the running table', () => {
  it('finds nobody absent until the live rows are merged in', () => {
    const state = startGame(makeLobbyState(2));
    const actor = state.players.find((player) => player.id === state.currentActorId)!;

    // This is the whole reason withPresence exists. A heartbeat must not bump
    // the revision, so the snapshot's presence fields never move off the values
    // written at join. Asked directly, the snapshot always says everyone is
    // here, and the sixty-second expiry can never fire.
    expect(timeoutActionForCurrentActor(state, Date.parse('2026-09-04T00:01:00.000Z'))).toBeNull();

    const live = withPresence(state, [
      { id: actor.id, connected: false, lastSeenAt: '2026-09-04T00:00:00.000Z' },
    ]);
    expect(timeoutActionForCurrentActor(live, Date.parse('2026-09-04T00:01:00.000Z'))).toBe('fold');
    expect(state.players.find((player) => player.id === actor.id)!.connected).toBe(true);
  });

  it('names exactly one proposer, the lowest connected seat', () => {
    const state = startGame(makeLobbyState(3));
    const live = withPresence(state, [
      { id: 'p0', connected: false, lastSeenAt: '2026-09-04T00:00:00.000Z' },
      { id: 'p1', connected: true, lastSeenAt: '2026-09-04T00:01:00.000Z' },
      { id: 'p2', connected: true, lastSeenAt: '2026-09-04T00:01:00.000Z' },
    ]);
    expect(isTimeoutProposer(live, 'p1')).toBe(true);
    expect(isTimeoutProposer(live, 'p2')).toBe(false);
    expect(isTimeoutProposer(live, 'p0')).toBe(false);
  });
});

describe('the host transfer command', () => {
  const context = { nowIso: '2026-09-04T00:01:00.000Z' };

  it('moves host responsibility and records the transfer', () => {
    const state = startGame(makeLobbyState(3));
    const heir = state.players.find((player) => player.id !== state.hostId)!.id;
    const result = applyCommand(
      state,
      { commandId: 'transfer-1', expectedVersion: state.stateVersion, type: 'TRANSFER_HOST', playerId: heir },
      context,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.hostId).toBe(heir);
    expect(result.events.some((event) => event.type === 'host_transferred')).toBe(true);
  });

  it('refuses a transfer to the sitting host or to nobody', () => {
    const state = startGame(makeLobbyState(3));
    for (const target of [state.hostId, 'not-a-player']) {
      const result = applyCommand(
        state,
        { commandId: `transfer-${target}`, expectedVersion: state.stateVersion, type: 'TRANSFER_HOST', playerId: target },
        context,
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe('TRANSFER_NOT_ALLOWED');
      expect(result.state).toEqual(state);
    }
  });
});
