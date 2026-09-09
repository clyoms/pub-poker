import { describe, expect, it } from 'vitest';
import { reconcileRevision } from '@/lib/persistence/revision-stream';
import { makeLobbyState } from '@/test/fixtures/poker-scenarios';
import type { RoomSnapshot } from '@/lib/persistence/game-repository';

function snapshot(version: number): RoomSnapshot {
  const state = makeLobbyState(2);
  state.stateVersion = version;
  return { id: 'ABCDE', hostId: 'p0', stateVersion: version, state, status: 'lobby', expiresAt: '2026-09-11T00:00:00Z' };
}

describe('realtime revision ordering', () => {
  it('ignores duplicate and older snapshots', () => {
    expect(reconcileRevision(snapshot(4), snapshot(4)).type).toBe('ignore');
    expect(reconcileRevision(snapshot(4), snapshot(3)).type).toBe('ignore');
  });

  it('accepts exactly the next revision', () => {
    expect(reconcileRevision(snapshot(4), snapshot(5))).toMatchObject({ type: 'accept', snapshot: { stateVersion: 5 } });
  });

  it('requires a full reload when a revision gap appears', () => {
    expect(reconcileRevision(snapshot(4), snapshot(8))).toMatchObject({ type: 'reload', missingFrom: 5, missingTo: 7 });
  });
});

describe('a payload that arrived without its game state', () => {
  it('is never published, and asks for a fresh read instead', () => {
    const current = snapshot(4);
    const empty = { id: 'ABCDE', hostId: 'p0', stateVersion: 9, status: 'active', expiresAt: '' } as unknown as RoomSnapshot;
    expect(reconcileRevision(current, empty)).toMatchObject({ type: 'reload', reason: 'incomplete', snapshot: current });
    expect(reconcileRevision(current, null)).toMatchObject({ type: 'reload', reason: 'incomplete' });
  });

  it('still calls a genuine revision gap a gap', () => {
    expect(reconcileRevision(snapshot(4), snapshot(8))).toMatchObject({ type: 'reload', reason: 'gap' });
  });
});
