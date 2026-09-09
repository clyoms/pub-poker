import { describe, expect, it, vi } from 'vitest';
import { classifyTransportError, toUserFacingError } from '@/lib/errors';

describe('typed recoverable errors', () => {
  it.each([
    ['ROOM_NOT_FOUND', 'Room unavailable'],
    ['SERVICE_UNAVAILABLE', 'Service unavailable'],
    ['REVISION_CONFLICT', 'Game moved on'],
    ['ROOM_FULL', 'Room full'],
    ['ROOM_ENDED', 'Game ended'],
  ] as const)('maps %s to distinct copy', (code, title) => {
    expect(toUserFacingError({ code, message: '' }).title).toBe(title);
  });

  it('does not mislabel a service outage as a missing room', () => {
    const copy = toUserFacingError(classifyTransportError(new TypeError('Failed to fetch')));
    expect(copy.title).toBe('Service unavailable');
    expect(copy.title).not.toMatch(/room unavailable/i);
  });

  it('classifies an AbortError as a request timeout', () => {
    const error = new DOMException('Timed out', 'AbortError');
    expect(classifyTransportError(error).code).toBe('REQUEST_TIMEOUT');
  });

  it('classifies the explicit offline browser state', () => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    expect(classifyTransportError(new TypeError('Failed to fetch')).code).toBe('NETWORK_OFFLINE');
  });
});
