-- Retention: a room is deleted seven days after its last activity.
--
-- The contract is that nothing about a game outlives the game by more than a
-- week. `game_rooms.expires_at` already carries the deadline, so this is one
-- function that deletes what has passed it, plus a daily job to call it.
--
-- Deletion cascades from the room. Every child table declares
-- `on delete cascade` against `game_rooms(id)`, so removing the room removes
-- its players, commands, hands and events in the same statement. That is why
-- there is no per-table delete here: adding one would be a second place to
-- forget a table.

create or replace function public.delete_expired_rooms()
returns table (deleted_rooms integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  with gone as (
    delete from public.game_rooms
    where expires_at < now()
    returning id
  )
  select count(*) into removed from gone;

  return query select removed;
end;
$$;

comment on function public.delete_expired_rooms() is
  'Deletes every room past its expires_at, cascading to players, commands, hands and events. Called daily by cron job poker-retention.';

grant execute on function public.delete_expired_rooms() to service_role;

-- The daily job. pg_cron may not be available on every plan, so this block is
-- written to succeed either way: if the extension is missing the function is
-- still installed and can be called by hand or from a scheduled HTTP request.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;

    if exists (select 1 from cron.job where jobname = 'poker-retention') then
      perform cron.unschedule('poker-retention');
    end if;

    perform cron.schedule(
      'poker-retention',
      '17 4 * * *',
      $job$select public.delete_expired_rooms();$job$
    );
  else
    raise notice 'pg_cron is not available; call public.delete_expired_rooms() from an external scheduler instead.';
  end if;
end;
$$;
