import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import type { Database } from '@/types/database';
import { createIntegrationRoom, integrationClient } from '@/test/helpers/live-supabase';

/**
 * Retention, against the real project.
 *
 * `delete_expired_rooms` is granted to `service_role` only, and backdating a
 * room's expiry is not something an ordinary player may do, so this suite
 * needs the service-role key. Without it the tests are skipped and say so,
 * rather than passing on nothing.
 */
const url = process.env.SUPABASE_TEST_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY;
const canRun = Boolean(url && serviceRoleKey);

const admin = canRun
  ? createClient<Database>(url as string, serviceRoleKey as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  : null;

describe.skipIf(!canRun)('retention', () => {
  it('deletes an expired room and everything hanging off it', async () => {
    const { roomId } = await createIntegrationRoom('Retention');

    const before = await integrationClient.from('game_players').select('id').eq('room_id', roomId);
    expect(before.error).toBeNull();
    expect(before.data?.length).toBeGreaterThan(0);

    const backdate = await admin!
      .from('game_rooms')
      // The generated database types do not describe an update shape for this
      // table, because nothing in the app is allowed to write it directly.
      .update({ expires_at: new Date(Date.now() - 86_400_000).toISOString() } as never)
      .eq('id', roomId);
    expect(backdate.error).toBeNull();

    const cleanup = await admin!.rpc('delete_expired_rooms' as never);
    expect(cleanup.error).toBeNull();

    const room = await integrationClient.from('game_rooms').select('id').eq('id', roomId).maybeSingle();
    expect(room.data).toBeNull();

    // The cascade is the point. A room that goes without its children leaves
    // player rows nobody can reach and nobody will ever clean up.
    const players = await integrationClient.from('game_players').select('id').eq('room_id', roomId);
    expect(players.data ?? []).toHaveLength(0);
  });

  it('leaves a room that has not expired alone', async () => {
    const { roomId } = await createIntegrationRoom('Still live');

    const cleanup = await admin!.rpc('delete_expired_rooms' as never);
    expect(cleanup.error).toBeNull();

    const room = await integrationClient.from('game_rooms').select('id').eq('id', roomId).maybeSingle();
    expect(room.data?.id).toBe(roomId);
  });
});

describe.skipIf(canRun)('retention (skipped)', () => {
  it('needs SUPABASE_TEST_SERVICE_ROLE_KEY to run', () => {
    expect(canRun).toBe(false);
  });
});
