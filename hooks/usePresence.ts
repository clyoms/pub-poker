'use client';

import { useEffect, useState } from 'react';
import type { GameRepository, ParticipantRecord, RepositoryError } from '@/lib/persistence/game-repository';
import type { ParticipantSession } from '@/lib/session/participant-session';

export type PresenceConnection = 'connecting' | 'connected' | 'offline' | 'error';

const HEARTBEAT_MS = 20_000;
const ROSTER_MS = 10_000;

export function usePresence(repository: GameRepository, session: ParticipantSession | null) {
  const [connection, setConnection] = useState<PresenceConnection>('connecting');
  const [error, setError] = useState<RepositoryError | null>(null);
  const [participants, setParticipants] = useState<ParticipantRecord[]>([]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    const heartbeat = async () => {
      if (!navigator.onLine) {
        if (active) setConnection('offline');
        return;
      }
      const result = await repository.setPresence({
        roomId: session.roomId,
        participantId: session.participantId,
        connected: true,
      });
      if (!active) return;
      if (result.ok) {
        setConnection('connected');
        setError(null);
      } else if (result.error.code === 'PARTICIPANT_NOT_RECOGNIZED') {
        // No seat yet, or the seat is gone. That is not a broken connection,
        // and calling it one told people the table was unreachable when it
        // was answering perfectly well.
        setConnection('connecting');
        setError(result.error);
      } else {
        setConnection('error');
        setError(result.error);
      }
    };
    void heartbeat();
    const timer = window.setInterval(() => void heartbeat(), HEARTBEAT_MS);
    const online = () => void heartbeat();
    const offline = () => setConnection('offline');
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, [repository, session]);

  // Who else is still here. The game snapshot cannot answer this: a heartbeat
  // must not bump the revision, so the snapshot's presence fields are frozen
  // at the moment each player joined. This polls faster than the heartbeat so
  // a sixty-second absence is noticed close to the sixty-second mark.
  useEffect(() => {
    if (!session) return;
    let active = true;
    const roster = async () => {
      if (!navigator.onLine) return;
      const result = await repository.listParticipants(session.roomId);
      if (active && result.ok) setParticipants(result.value);
    };
    void roster();
    const timer = window.setInterval(() => void roster(), ROSTER_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [repository, session]);

  return { connection, error, participants };
}
