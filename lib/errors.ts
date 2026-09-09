import type { RepositoryError, RepositoryErrorCode } from '@/lib/persistence/game-repository';

export interface UserFacingError {
  title: string;
  message: string;
  action: 'retry' | 'rejoin' | 'home' | 'refresh';
}

const COPY: Record<RepositoryErrorCode, UserFacingError> = {
  ROOM_NOT_FOUND: { title: 'Room unavailable', message: 'Check the room code or ask the host for a new link.', action: 'home' },
  ROOM_ENDED: { title: 'Game ended', message: 'This game has finished. Its final summary may still be available.', action: 'home' },
  ROOM_FULL: { title: 'Room full', message: 'All six seats are occupied.', action: 'home' },
  ROOM_EXISTS: { title: 'Room code in use', message: 'Create again to generate a different room code.', action: 'retry' },
  REGISTRATION_CLOSED: { title: 'Registration closed', message: 'The host is not accepting new players right now.', action: 'home' },
  PARTICIPANT_NOT_RECOGNIZED: { title: 'Player not recognized', message: 'Your saved seat is no longer available. You can rejoin if registration is open.', action: 'rejoin' },
  REVISION_CONFLICT: { title: 'Game moved on', message: 'Another action was saved first. The latest table state has been reloaded.', action: 'refresh' },
  COMMAND_ID_CONFLICT: { title: 'Action conflict', message: 'This action identifier was already used. Refresh before trying again.', action: 'refresh' },
  UNDO_NOT_ALLOWED: { title: 'Undo unavailable', message: 'Another action or a community-card deal has already happened.', action: 'refresh' },
  HOST_ONLY: { title: 'Host control', message: 'Only the current host can use this control.', action: 'refresh' },
  VALIDATION_ERROR: { title: 'Check the details', message: 'One or more values are outside the allowed range.', action: 'retry' },
  NETWORK_OFFLINE: { title: 'You are offline', message: 'Reconnect to the internet, then retry the same action.', action: 'retry' },
  REQUEST_TIMEOUT: { title: 'Request timed out', message: 'The service did not respond in time. Your action can be retried safely.', action: 'retry' },
  SERVICE_UNAVAILABLE: { title: 'Service unavailable', message: 'The game service cannot be reached right now. Your room may still exist.', action: 'retry' },
  UNKNOWN: { title: 'Something went wrong', message: 'Retry once. If it continues, return home and keep the room code.', action: 'retry' },
};

export function toUserFacingError(error: RepositoryError): UserFacingError {
  const copy = COPY[error.code] ?? COPY.UNKNOWN;
  return error.message ? { ...copy, message: error.message } : copy;
}

export function classifyTransportError(error: unknown): RepositoryError {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { code: 'NETWORK_OFFLINE', message: COPY.NETWORK_OFFLINE.message, cause: error };
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return { code: 'REQUEST_TIMEOUT', message: COPY.REQUEST_TIMEOUT.message, cause: error };
  }
  const message = error instanceof Error ? error.message : String(error);
  if (/fetch|network|dns|connection|unavailable/i.test(message)) {
    return { code: 'SERVICE_UNAVAILABLE', message: COPY.SERVICE_UNAVAILABLE.message, cause: error };
  }
  return { code: 'UNKNOWN', message: COPY.UNKNOWN.message, cause: error };
}
