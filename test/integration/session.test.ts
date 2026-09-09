import { describe, expect, it } from 'vitest';
import {
  loadParticipantSession,
  saveParticipantSession,
  type StorageLike,
} from '@/lib/session/participant-session';
import { createInitialGameState } from '@/lib/poker/engine';
import { asChipAmount } from '@/lib/poker/money';
import { isFundedEligible } from '@/lib/poker/rules';
import { defaultTableSettings } from '@/lib/poker/settings';
import type { GameState, TableSettings } from '@/lib/poker/types';
import { makeHandPlayer } from '@/test/fixtures/poker-scenarios';
import {
  createIntegrationRoom,
  integrationClient,
  integrationRepository,
  uniqueRoomCode,
} from '@/test/helpers/live-supabase';

/** Stands in for localStorage, which a node test process does not have. */
class MemoryStorage implements StorageLike {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

/** Moves the room to a betting street, so join-in-progress can be exercised. */
async function startPlay(roomId: string, state: GameState, playerId: string) {
  const next = structuredClone(state);
  next.stateVersion = state.stateVersion + 1;
  next.status = 'active';
  next.phase = 'preflop';
  next.handNumber = 1;
  const committed = await integrationRepository.commitCommand({
    roomId,
    expectedVersion: state.stateVersion,
    commandId: `start-${roomId}`,
    commandType: 'START_HAND',
    playerId,
    nextState: next,
    events: [{ sequence: 1, type: 'hand_started', phase: 'preflop', timestamp: new Date().toISOString() }],
  });
  expect(committed.ok).toBe(true);
  return next;
}

describe('the create and join flow the pages use', () => {
  it('creates a room from chip-picker settings and seats the host', async () => {
    // Mirrors app/create/page.tsx: euro from the chip picker, cents in the
    // engine. A rounding slip here would seat the host with the wrong stack.
    const settings: TableSettings = {
      ...defaultTableSettings(),
      buyIn: asChipAmount(2_000),
      smallBlind: asChipAmount(50),
      bigBlind: asChipAmount(100),
    };
    const roomId = uniqueRoomCode();
    const participantId = crypto.randomUUID();
    const initialState = createInitialGameState({
      roomId,
      hostId: participantId,
      settings,
      players: [makeHandPlayer(participantId, 0, settings.buyIn, { name: 'Host' })],
    });

    const created = await integrationRepository.createRoom({
      roomId, name: 'Host', participantId, settings, initialState,
    });
    expect(created).toMatchObject({ ok: true, value: { room: { stateVersion: 0 }, player: { seat: 0 } } });
    if (!created.ok) return;
    expect(created.value.player.totalBuyIn).toBe(2_000);
    expect(created.value.room.state.settings.bigBlind).toBe(100);

    // And the join page path lands a second player in the same room.
    const guest = await integrationRepository.joinRoom({
      roomId, name: 'Guest', participantId: crypto.randomUUID(),
    });
    expect(guest).toMatchObject({ ok: true, value: { player: { seat: 1, status: 'active' } } });
  });

  it('seats every player ready, so a hand can actually start', async () => {
    // isFundedEligible requires player.ready. Nothing set it, so the host only
    // ever saw "At least two funded ready players are required" and no hand
    // could begin. The fixtures set ready:true, which is why unit tests missed it.
    const created = await createIntegrationRoom();
    const guest = await integrationRepository.joinRoom({
      roomId: created.roomId, name: 'Guest', participantId: crypto.randomUUID(),
    });
    expect(guest.ok).toBe(true);
    const room = await integrationRepository.getRoom(created.roomId);
    expect(room.ok).toBe(true);
    if (!room.ok) return;

    const eligible = room.value.state.players.filter(isFundedEligible);
    expect(eligible).toHaveLength(2);
  });

  it('refuses a room code that does not exist, with its own error code', async () => {
    const missing = await integrationRepository.joinRoom({
      roomId: 'ZZZZZ', name: 'Nobody', participantId: crypto.randomUUID(),
    });
    expect(missing).toMatchObject({ ok: false, error: { code: 'ROOM_NOT_FOUND' } });
  });
});

describe('durable identity, presence and reconnect', () => {
  it('restores the same seat after a refresh rather than issuing a new one', async () => {
    const created = await createIntegrationRoom();
    const storage = new MemoryStorage();
    const joined = await integrationRepository.joinRoom({
      roomId: created.roomId, name: 'Casey', participantId: crypto.randomUUID(),
    });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    saveParticipantSession({
      roomId: created.roomId,
      participantId: joined.value.player.id,
      name: 'Casey',
      createdAt: new Date().toISOString(),
    }, storage);

    // A refresh reloads the identity from storage and claims the same seat.
    const restored = loadParticipantSession(created.roomId, storage);
    expect(restored?.participantId).toBe(joined.value.player.id);
    const again = await integrationRepository.joinRoom({
      roomId: created.roomId, name: 'Casey', participantId: restored!.participantId,
    });
    expect(again).toMatchObject({ ok: true, value: { reconnected: true, player: { seat: joined.value.player.seat } } });

    const { data } = await integrationClient.from('game_players').select('id').eq('room_id', created.roomId);
    expect(data).toHaveLength(2);
  });

  it('gives two tabs of one participant the same seat, never two', async () => {
    const created = await createIntegrationRoom();
    const participantId = crypto.randomUUID();
    const [tabOne, tabTwo] = await Promise.all([
      integrationRepository.joinRoom({ roomId: created.roomId, name: 'Robin', participantId }),
      integrationRepository.joinRoom({ roomId: created.roomId, name: 'Robin', participantId }),
    ]);
    expect(tabOne.ok && tabTwo.ok).toBe(true);
    if (!tabOne.ok || !tabTwo.ok) return;
    expect(tabOne.value.player.seat).toBe(tabTwo.value.player.seat);
    const { data } = await integrationClient
      .from('game_players').select('id').eq('room_id', created.roomId).eq('id', participantId);
    expect(data).toHaveLength(1);
  });

  it('seats a player who arrives mid-hand as waiting for the next hand', async () => {
    const created = await createIntegrationRoom();
    await startPlay(created.roomId, created.state, created.participantId);
    const late = await integrationRepository.joinRoom({
      roomId: created.roomId, name: 'Late', participantId: crypto.randomUUID(),
    });
    expect(late).toMatchObject({ ok: true, value: { player: { status: 'waiting_next_hand' } } });
  });

  it('records a presence heartbeat without touching the game revision', async () => {
    const created = await createIntegrationRoom();
    const before = await integrationRepository.getRoom(created.roomId);
    const beat = await integrationRepository.setPresence({
      roomId: created.roomId, participantId: created.participantId, connected: true,
    });
    expect(beat).toMatchObject({ ok: true, value: { connected: true } });
    if (beat.ok) expect(Date.parse(beat.value.lastSeenAt)).not.toBeNaN();

    // Presence is not a game command, so it must not spend a revision.
    const after = await integrationRepository.getRoom(created.roomId);
    expect(before.ok && after.ok && before.value.stateVersion === after.value.stateVersion).toBe(true);
  });

  it('marks a participant away and lets them come back', async () => {
    const created = await createIntegrationRoom();
    const away = await integrationRepository.setPresence({
      roomId: created.roomId, participantId: created.participantId, connected: false,
    });
    expect(away).toMatchObject({ ok: true, value: { connected: false } });

    // Nothing is deleted while a player is away, which is the whole point of
    // the grace window. The seat is still theirs when they return.
    const { data } = await integrationClient
      .from('game_players').select('seat').eq('room_id', created.roomId).eq('id', created.participantId);
    expect(data).toEqual([{ seat: 0 }]);
    const back = await integrationRepository.setPresence({
      roomId: created.roomId, participantId: created.participantId, connected: true,
    });
    expect(back).toMatchObject({ ok: true, value: { connected: true, seat: 0 } });
  });

  it('refuses undo to anybody but the host', async () => {
    const created = await createIntegrationRoom();
    const guest = await integrationRepository.joinRoom({
      roomId: created.roomId, name: 'Guest', participantId: crypto.randomUUID(),
    });
    expect(guest.ok).toBe(true);
    if (!guest.ok) return;
    const latest = await integrationRepository.getRoom(created.roomId);
    expect(latest.ok).toBe(true);
    if (!latest.ok) return;

    const refused = await integrationRepository.undoLastCommand({
      roomId: created.roomId,
      expectedVersion: latest.value.stateVersion,
      commandId: `guest-undo-${created.roomId}`,
      playerId: guest.value.player.id,
    });
    expect(refused).toMatchObject({ ok: false, error: { code: 'HOST_ONLY' } });
  });

  it('refuses undo once the latest change is not a player action', async () => {
    const created = await createIntegrationRoom();
    const state = await startPlay(created.roomId, created.state, created.participantId);
    const refused = await integrationRepository.undoLastCommand({
      roomId: created.roomId,
      expectedVersion: state.stateVersion,
      commandId: `deal-undo-${created.roomId}`,
      playerId: created.participantId,
    });
    expect(refused).toMatchObject({ ok: false, error: { code: 'UNDO_NOT_ALLOWED' } });
  });
});
