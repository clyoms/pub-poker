import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SupabaseGameRepository } from './persistence/supabase-game-repository';
import type { Database } from '@/types/database';

// Lazily initialized — never runs during SSR/build, only in the browser
let _client: SupabaseClient | null = null;
let _gameRepository: SupabaseGameRepository | null = null;

export function getClient(): SupabaseClient {
  if (_client) return _client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Missing Supabase env vars. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local');
  _client = createClient(url, key);
  return _client;
}

/**
 * The only door to the database.
 *
 * Every read and write goes through the repository, which goes through the
 * revisioned SQL functions. The old direct table helpers are gone: they wrote
 * room and player rows separately, which is exactly how two honest clients
 * used to lose each other's chips.
 */
export function getGameRepository(): SupabaseGameRepository {
  if (!_gameRepository) {
    _gameRepository = new SupabaseGameRepository(getClient() as SupabaseClient<Database>);
  }
  return _gameRepository;
}

// ---------------------------------------------------------------------------
// Room code generator — 5 uppercase chars, no 0/O/1/I/L
// ---------------------------------------------------------------------------

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}
