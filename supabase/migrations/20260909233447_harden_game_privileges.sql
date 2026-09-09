-- Keep browser roles on the deliberately small public surface.
--
-- Supabase grants several table privileges by default, and PostgreSQL grants
-- EXECUTE on new functions to PUBLIC by default. RLS prevented ordinary row
-- writes, but the broad grants were unnecessary; more importantly, they made
-- the two SECURITY DEFINER maintenance helpers callable by anonymous clients.

revoke all on table
  public.game_rooms,
  public.game_players,
  public.game_commands,
  public.game_action_events,
  public.game_hands
from anon, authenticated;

grant select on table
  public.game_rooms,
  public.game_players,
  public.game_action_events,
  public.game_hands
to anon, authenticated;

revoke execute on function public.create_room(text, text, text, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.join_room(text, text, text) from public, anon, authenticated;
revoke execute on function public.commit_game_command(text, bigint, text, text, text, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.undo_last_command(text, bigint, text, text) from public, anon, authenticated;
revoke execute on function public.set_participant_presence(text, text, boolean) from public, anon, authenticated;
revoke execute on function public.delete_expired_rooms() from public, anon, authenticated;
revoke execute on function public.sync_room_from_snapshot(text, jsonb) from public, anon, authenticated, service_role;

grant execute on function public.create_room(text, text, text, jsonb, jsonb) to anon, authenticated, service_role;
grant execute on function public.join_room(text, text, text) to anon, authenticated, service_role;
grant execute on function public.commit_game_command(text, bigint, text, text, text, jsonb, jsonb) to anon, authenticated, service_role;
grant execute on function public.undo_last_command(text, bigint, text, text) to anon, authenticated, service_role;
grant execute on function public.set_participant_presence(text, text, boolean) to anon, authenticated, service_role;
grant execute on function public.delete_expired_rooms() to service_role;

-- New objects must opt into their browser-facing permissions explicitly.
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema public revoke all on tables from anon, authenticated;
