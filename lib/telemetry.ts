/**
 * The smallest amount of information that still explains a failure.
 *
 * A poker table holds two things worth protecting: what people are called, and
 * what cards they hold. Neither is ever useful for diagnosing an outage, so
 * neither is ever collected. Room codes are hashed, because they are the key
 * to somebody else's game, and a hash still lets two reports be matched to the
 * same table.
 */

export type TelemetryKind = 'error' | 'web-vital';

export interface TelemetryEvent {
  kind: TelemetryKind;
  name: string;
  message?: string;
  value?: number;
  roomHash?: string;
  route?: string;
  at: string;
}

/** Fields that must never leave the browser, whatever shape they arrive in. */
const FORBIDDEN_KEYS = [
  'holecards', 'holecard', 'cards', 'card', 'deck', 'board', 'burnedcards',
  'name', 'names', 'playername', 'participantid', 'playerid', 'hostid',
  'token', 'key', 'apikey', 'authorization', 'password', 'session', 'email',
];

/** A five-character room code, in a form that cannot be turned back. */
export function hashRoomId(roomId: string): string {
  let hash = 0x811c9dc5;
  for (const character of roomId.toUpperCase()) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Strip anything private out of a value before it is reported.
 *
 * Deny by name, not by shape. A future field called `holeCards` is caught by
 * the list; a future field called `secretSauce` is not, which is why the list
 * is short and the payload is small by design.
 */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[deep]';
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, 10).map((item) => redact(item, depth + 1));
  const output: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.includes(key.toLowerCase())) {
      output[key] = '[redacted]';
      continue;
    }
    output[key] = redact(item, depth + 1);
  }
  return output;
}

/** A room code anywhere in a string becomes its hash. */
export function scrubMessage(message: string): string {
  return message
    .replace(/\/room\/([A-Z0-9]{5})/g, (_, code: string) => `/room/${hashRoomId(code)}`)
    .replace(/\b([A-Z0-9]{5})\b(?=\s*(room|table))/gi, (match) => hashRoomId(match))
    .slice(0, 500);
}

export function buildEvent(input: {
  kind: TelemetryKind;
  name: string;
  message?: string;
  value?: number;
  roomId?: string;
  route?: string;
  nowIso?: string;
}): TelemetryEvent {
  return {
    kind: input.kind,
    name: input.name,
    message: input.message ? scrubMessage(input.message) : undefined,
    value: input.value,
    roomHash: input.roomId ? hashRoomId(input.roomId) : undefined,
    route: input.route ? scrubMessage(input.route) : undefined,
    at: input.nowIso ?? new Date().toISOString(),
  };
}

/**
 * Send one event, or do nothing at all.
 *
 * With no NEXT_PUBLIC_TELEMETRY_URL set there is no collector, so nothing
 * leaves the browser. That is the default, and it is the right default for an
 * app a group of friends runs for themselves.
 */
export function report(event: TelemetryEvent): void {
  const endpoint = process.env.NEXT_PUBLIC_TELEMETRY_URL;
  if (!endpoint || typeof navigator === 'undefined') return;
  const body = JSON.stringify(redact(event));
  try {
    if (typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon(endpoint, new Blob([body], { type: 'application/json' }));
      return;
    }
    void fetch(endpoint, { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true });
  } catch {
    // Telemetry must never be the reason a hand cannot be played.
  }
}

export function reportError(error: unknown, context: { roomId?: string; route?: string } = {}): void {
  report(buildEvent({
    kind: 'error',
    name: error instanceof Error ? error.name : 'UnknownError',
    message: error instanceof Error ? error.message : String(error),
    ...context,
  }));
}

export function reportWebVital(metric: { name: string; value: number }, context: { route?: string } = {}): void {
  report(buildEvent({ kind: 'web-vital', name: metric.name, value: Math.round(metric.value), ...context }));
}
