import { describe, expect, it } from 'vitest';
import { buildEvent, hashRoomId, redact, scrubMessage } from '@/lib/telemetry';

describe('telemetry never carries anything private', () => {
  it('replaces every forbidden field by name', () => {
    const payload = redact({
      handNumber: 4,
      name: 'Ciarán',
      playerId: 'a1b2c3',
      holeCards: [{ rank: 'A', suit: 's' }],
      deck: new Array(52).fill({ rank: '2', suit: 'h' }),
      board: [{ rank: 'K', suit: 'd' }],
      nested: { participantId: 'uuid-here', stack: 2_000 },
    }) as Record<string, unknown>;

    expect(payload.handNumber).toBe(4);
    expect(payload.name).toBe('[redacted]');
    expect(payload.playerId).toBe('[redacted]');
    expect(payload.holeCards).toBe('[redacted]');
    expect(payload.deck).toBe('[redacted]');
    expect(payload.board).toBe('[redacted]');
    expect((payload.nested as Record<string, unknown>).participantId).toBe('[redacted]');
    expect((payload.nested as Record<string, unknown>).stack).toBe(2_000);
  });

  it('never lets a serialised payload contain a card or a name', () => {
    const serialised = JSON.stringify(redact({
      players: [{ name: 'Aoife', holeCards: [{ rank: 'Q', suit: 'c' }], stack: 500 }],
    }));
    expect(serialised).not.toContain('Aoife');
    expect(serialised).not.toContain('"rank"');
  });

  it('stops runaway nesting rather than walking a whole game state', () => {
    const deep = { a: { b: { c: { d: { e: { f: 'too far' } } } } } };
    expect(JSON.stringify(redact(deep))).toContain('[deep]');
  });
});

describe('room codes', () => {
  it('are hashed, and the same code always gives the same hash', () => {
    expect(hashRoomId('ABCDE')).toBe(hashRoomId('abcde'));
    expect(hashRoomId('ABCDE')).not.toBe(hashRoomId('ABCDF'));
    expect(hashRoomId('ABCDE')).toMatch(/^[0-9a-f]{8}$/);
    expect(hashRoomId('ABCDE')).not.toContain('ABCDE');
  });

  it('are hashed inside a message as well as in a field', () => {
    const scrubbed = scrubMessage('Failed to load /room/QWERT after 8000ms');
    expect(scrubbed).not.toContain('QWERT');
    expect(scrubbed).toContain(hashRoomId('QWERT'));
  });

  it('are hashed on the event itself', () => {
    const event = buildEvent({
      kind: 'error',
      name: 'TypeError',
      message: 'boom at /room/QWERT',
      roomId: 'QWERT',
      nowIso: '2026-09-08T12:00:00.000Z',
    });
    expect(event.roomHash).toBe(hashRoomId('QWERT'));
    expect(event.message).not.toContain('QWERT');
    expect(event.at).toBe('2026-09-08T12:00:00.000Z');
  });

  it('keeps a message short enough to be a message', () => {
    expect(scrubMessage('x'.repeat(2_000))).toHaveLength(500);
  });
});
