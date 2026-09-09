export interface ParticipantSession {
  roomId: string;
  participantId: string;
  name: string;
  createdAt: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function participantStorageKey(roomId: string): string {
  return `poker:participant:${roomId.toUpperCase()}`;
}

function browserStorage(): StorageLike | null {
  return typeof window === 'undefined' ? null : window.localStorage;
}

export function createParticipantSession(roomId: string, name: string, nowIso = new Date().toISOString()): ParticipantSession {
  return {
    roomId: roomId.toUpperCase(),
    participantId: crypto.randomUUID(),
    name: name.trim(),
    createdAt: nowIso,
  };
}

export function saveParticipantSession(session: ParticipantSession, storage: StorageLike | null = browserStorage()): void {
  if (!storage) return;
  storage.setItem(participantStorageKey(session.roomId), JSON.stringify(session));
}

export function loadParticipantSession(roomId: string, storage: StorageLike | null = browserStorage()): ParticipantSession | null {
  if (!storage) return null;
  const raw = storage.getItem(participantStorageKey(roomId));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<ParticipantSession>;
    if (
      value.roomId !== roomId.toUpperCase()
      || typeof value.participantId !== 'string'
      || value.participantId.length < 8
      || typeof value.name !== 'string'
      || typeof value.createdAt !== 'string'
    ) return null;
    return value as ParticipantSession;
  } catch {
    return null;
  }
}

export function clearParticipantSession(roomId: string, storage: StorageLike | null = browserStorage()): void {
  storage?.removeItem(participantStorageKey(roomId));
}
