import { describe, expect, it } from 'vitest';
import { integrationClient, integrationUsesServiceRole } from '@/test/helpers/live-supabase';

describe.skipIf(integrationUsesServiceRole)('database privilege boundary', () => {
  it('does not expose the internal snapshot synchroniser to an anonymous client', async () => {
    const response = await integrationClient.rpc('sync_room_from_snapshot' as never, {
      p_room_id: 'AAAAA',
      p_next_state: { players: [] },
    } as never);

    expect(response.error?.code).toBe('42501');
  });
});

describe.skipIf(!integrationUsesServiceRole)('database privilege boundary (skipped)', () => {
  it('needs an anonymous key to verify anonymous access', () => {
    expect(integrationUsesServiceRole).toBe(true);
  });
});
