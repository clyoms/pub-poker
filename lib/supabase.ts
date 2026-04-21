import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Room, Player, Action, GamePhase } from '@/types';

// Lazily initialized — never runs during SSR/build, only in the browser
let _client: SupabaseClient | null = null;

export function getClient(): SupabaseClient {
  if (_client) return _client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Missing Supabase env vars. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local');
  _client = createClient(url, key);
  return _client;
}

// Convenience shorthand — same lazy init
export const supabase = {
  get from() { return getClient().from.bind(getClient()); },
  get channel() { return getClient().channel.bind(getClient()); },
  get removeChannel() { return getClient().removeChannel.bind(getClient()); },
  get auth() { return getClient().auth; },
};

// ---------------------------------------------------------------------------
// Room helpers
// ---------------------------------------------------------------------------

export async function updateRoom(id: string, patch: Partial<Room>): Promise<void> {
  const { error } = await getClient().from('rooms').update(patch).eq('id', id);
  if (error) throw new Error(`updateRoom: ${error.message}`);
}

export async function getRoom(id: string): Promise<Room | null> {
  const { data, error } = await getClient().from('rooms').select('*').eq('id', id).single();
  if (error) return null;
  return data as Room;
}

// ---------------------------------------------------------------------------
// Player helpers
// ---------------------------------------------------------------------------

export async function updatePlayer(id: string, patch: Partial<Player>): Promise<void> {
  const { error } = await getClient().from('players').update(patch).eq('id', id);
  if (error) throw new Error(`updatePlayer: ${error.message}`);
}

export async function updatePlayers(
  patches: (Partial<Player> & { id: string })[]
): Promise<void> {
  await Promise.all(patches.map((p) => updatePlayer(p.id, p)));
}

export async function getPlayers(roomId: string): Promise<Player[]> {
  const { data, error } = await getClient()
    .from('players')
    .select('*')
    .eq('room_id', roomId)
    .order('seat');
  if (error) throw new Error(`getPlayers: ${error.message}`);
  return (data ?? []) as Player[];
}

export async function removePlayer(id: string): Promise<void> {
  const { error } = await getClient().from('players').delete().eq('id', id);
  if (error) throw new Error(`removePlayer: ${error.message}`);
}

// ---------------------------------------------------------------------------
// Actions log
// ---------------------------------------------------------------------------

export async function logAction(entry: {
  room_id: string;
  player_id: string;
  action: Action['action'];
  amount: number;
  phase: GamePhase | null;
}): Promise<void> {
  const { error } = await getClient().from('actions').insert(entry);
  if (error) throw new Error(`logAction: ${error.message}`);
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
