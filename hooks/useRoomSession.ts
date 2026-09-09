'use client';

import { useCallback, useState } from 'react';
import {
  clearParticipantSession,
  createParticipantSession,
  loadParticipantSession,
  saveParticipantSession,
  type ParticipantSession,
} from '@/lib/session/participant-session';

export function useRoomSession(roomId: string) {
  const [session, setSession] = useState<ParticipantSession | null>(() => loadParticipantSession(roomId));
  const create = useCallback((name: string) => {
    const next = createParticipantSession(roomId, name);
    saveParticipantSession(next);
    setSession(next);
    return next;
  }, [roomId]);
  /**
   * Takes on an identity only once the table has accepted it.
   *
   * `create` saves straight away, which starts the presence heartbeat for a
   * participant who has no seat yet. Build the candidate first, take the seat,
   * then adopt it here.
   */
  const adopt = useCallback((next: ParticipantSession) => {
    saveParticipantSession(next);
    setSession(next);
    return next;
  }, []);
  const clear = useCallback(() => {
    clearParticipantSession(roomId);
    setSession(null);
  }, [roomId]);
  return { session, create, adopt, clear };
}
