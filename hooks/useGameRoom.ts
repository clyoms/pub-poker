'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { shuffledDeckForPlay } from '@/lib/poker/deck';
import { applyCommand } from '@/lib/poker/engine';
import { reconcileRevision } from '@/lib/persistence/revision-stream';
import type {
  CommitResult,
  GameRepository,
  RepositoryError,
  RepositoryResult,
  RoomSnapshot,
} from '@/lib/persistence/game-repository';
import type { GameCommand } from '@/lib/poker/types';

/** How often the table is read when the realtime channel says nothing. */
export const POLL_MS = 5_000;

export function useGameRoom(repository: GameRepository, roomId: string) {
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const snapshotRef = useRef<RoomSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<RepositoryError | null>(null);

  const publish = useCallback((next: RoomSnapshot | null) => {
    snapshotRef.current = next;
    setSnapshot(next);
  }, []);

  const reload = useCallback(async () => {
    const result = await repository.getRoom(roomId);
    if (result.ok) {
      publish(result.value);
      setError(null);
    } else setError(result.error);
    setLoading(false);
    return result;
  }, [publish, repository, roomId]);

  useEffect(() => {
    let active = true;
    void repository.getRoom(roomId).then((result) => {
      if (!active) return;
      if (result.ok) publish(result.value);
      else setError(result.error);
      setLoading(false);
    });
    const unsubscribe = repository.subscribeRoom(roomId, (incoming) => {
      const current = snapshotRef.current;
      // A realtime payload without a game state is not a table. Publishing one
      // blanked the room and crashed the watchdog every two seconds.
      if (!incoming?.state?.players) { void reload(); return; }
      if (!current) { publish(incoming); return; }
      const decision = reconcileRevision(current, incoming);
      if (decision.type === 'accept') publish(decision.snapshot);
      if (decision.type === 'reload') void reload();
    }, setError, () => {
      // The channel is live now. Anything committed while it was connecting
      // was never delivered, so read the table once more.
      void reload();
    });

    // A safety net under realtime, not a replacement for it.
    //
    // The socket is the fast path and usually the only one that fires. It can
    // also drop, error, or hand over a record it could not deliver, and a
    // table frozen on an old revision is the worst failure this app has: every
    // player sits waiting on somebody who already acted. A read every five
    // seconds costs one small request and makes a dropped socket invisible.
    const poll = window.setInterval(() => {
      void repository.getRoom(roomId).then((result) => {
        if (!active || !result.ok) return;
        const current = snapshotRef.current;
        if (!current || result.value.stateVersion > current.stateVersion) publish(result.value);
      });
    }, POLL_MS);

    return () => { active = false; window.clearInterval(poll); unsubscribe(); };
  }, [publish, reload, repository, roomId]);

  const submit = useCallback(async (
    command: GameCommand,
  ): Promise<RepositoryResult<CommitResult>> => {
    const current = snapshotRef.current;
    if (!current) return { ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'Room is not loaded' } };
    const context = {
      nowIso: new Date().toISOString(),
      shuffledDeck: command.type === 'START_HAND' || command.type === 'NEXT_HAND'
        ? shuffledDeckForPlay()
        : undefined,
    };
    const engine = applyCommand(current.state, command, context);
    if (!engine.ok) {
      // A rejection by the rules is still something the player must see. This
      // used to return quietly, so a refused action looked like a dead button.
      const rejected: RepositoryError = {
        code: engine.error.code === 'REVISION_CONFLICT' ? 'REVISION_CONFLICT'
          : engine.error.code === 'HOST_ONLY' ? 'HOST_ONLY'
            : 'VALIDATION_ERROR',
        message: engine.error.message,
      };
      setError(rejected);
      return { ok: false, error: rejected };
    }
    setCommitting(true);
    const result = await repository.commitCommand({
      roomId,
      expectedVersion: command.expectedVersion,
      commandId: command.commandId,
      commandType: command.type,
      playerId: 'playerId' in command ? command.playerId : undefined,
      nextState: engine.state,
      events: engine.events,
    });
    setCommitting(false);
    if (result.ok) {
      publish({ ...current, state: result.value.state, stateVersion: result.value.version });
      setError(null);
    } else {
      setError(result.error);
      if (result.error.code === 'REVISION_CONFLICT') await reload();
    }
    return result;
  }, [publish, reload, repository, roomId]);

  return { snapshot, loading, committing, error, reload, submit };
}
