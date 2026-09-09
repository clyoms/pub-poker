import { createClient } from '@supabase/supabase-js';
import { createInitialGameState } from '@/lib/poker/engine';
import { defaultTableSettings } from '@/lib/poker/settings';
import { SupabaseGameRepository } from '@/lib/persistence/supabase-game-repository';
import { makeHandPlayer } from '@/test/fixtures/poker-scenarios';
import type { Database } from '@/types/database';

const url = process.env.SUPABASE_TEST_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.SUPABASE_TEST_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceRoleKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY;
const key = anonKey ?? serviceRoleKey;

if (!url || !key) {
  throw new Error('Integration tests require a Supabase URL and SUPABASE_TEST_ANON_KEY, NEXT_PUBLIC_SUPABASE_ANON_KEY, or SUPABASE_TEST_SERVICE_ROLE_KEY');
}

export const integrationUsesServiceRole = !anonKey && Boolean(serviceRoleKey);

export const integrationClient = createClient<Database>(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
  realtime: { params: { eventsPerSecond: 100 } },
});

export const integrationRepository = new SupabaseGameRepository(integrationClient);

const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function uniqueRoomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return Array.from(bytes, (value) => ROOM_ALPHABET[value % ROOM_ALPHABET.length]).join('');
}

export function initialRoom(roomId: string, participantId: string, name = 'Host') {
  const settings = defaultTableSettings();
  const initialState = createInitialGameState({
    roomId,
    hostId: participantId,
    settings,
    players: [makeHandPlayer(participantId, 0, settings.buyIn, { name })],
  });
  return { settings, initialState };
}

export async function createIntegrationRoom(name = 'Host') {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const roomId = uniqueRoomCode();
    const participantId = crypto.randomUUID();
    const { settings, initialState } = initialRoom(roomId, participantId, name);
    const result = await integrationRepository.createRoom({ roomId, name, participantId, settings, initialState });
    if (result.ok) return { roomId, participantId, state: initialState, result };
    if (result.error.code !== 'ROOM_EXISTS') throw new Error(`${result.error.code}: ${result.error.message}`);
  }
  throw new Error('Could not allocate a unique integration room code');
}
