create extension if not exists pgcrypto with schema extensions;

create table public.game_rooms (
  id text primary key check (id ~ '^[A-Z2-9]{5}$'),
  host_id text not null,
  settings jsonb not null,
  game_state jsonb not null,
  state_version bigint not null default 0 check (state_version >= 0),
  status text not null default 'lobby' check (status in ('lobby', 'active', 'paused', 'finished')),
  last_activity_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.game_players (
  id text primary key,
  room_id text not null references public.game_rooms(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  seat smallint not null check (seat between 0 and 5),
  status text not null default 'active' check (status in ('active', 'folded', 'all_in', 'sitting_out', 'waiting_next_hand', 'eliminated')),
  connected boolean not null default true,
  last_seen_at timestamptz not null default now(),
  buy_ins integer not null default 1 check (buy_ins >= 1),
  total_buy_in bigint not null check (total_buy_in >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (room_id, seat),
  unique (room_id, id)
);

create table public.game_commands (
  command_id text primary key,
  room_id text not null references public.game_rooms(id) on delete cascade,
  player_id text,
  command_type text not null,
  expected_version bigint not null check (expected_version >= 0),
  committed_version bigint not null check (committed_version > expected_version),
  previous_state jsonb not null,
  result_state jsonb not null,
  events jsonb not null default '[]'::jsonb check (jsonb_typeof(events) = 'array'),
  created_at timestamptz not null default now()
);

create table public.game_action_events (
  id bigint generated always as identity primary key,
  room_id text not null references public.game_rooms(id) on delete cascade,
  hand_number integer not null check (hand_number >= 0),
  sequence bigint not null check (sequence > 0),
  state_version bigint not null check (state_version > 0),
  event jsonb not null,
  created_at timestamptz not null default now(),
  unique (room_id, sequence)
);

create table public.game_hands (
  id bigint generated always as identity primary key,
  room_id text not null references public.game_rooms(id) on delete cascade,
  hand_number integer not null check (hand_number > 0),
  summary jsonb not null,
  settled_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (room_id, hand_number)
);

create index game_players_room_id_idx on public.game_players(room_id);
create index game_commands_room_version_idx on public.game_commands(room_id, committed_version desc);
create index game_action_events_room_hand_idx on public.game_action_events(room_id, hand_number, sequence);
create index game_hands_room_number_idx on public.game_hands(room_id, hand_number desc);
create index game_rooms_expiry_idx on public.game_rooms(expires_at);

alter table public.game_rooms enable row level security;
alter table public.game_players enable row level security;
alter table public.game_commands enable row level security;
alter table public.game_action_events enable row level security;
alter table public.game_hands enable row level security;

create policy "trusted rooms are readable" on public.game_rooms for select to anon, authenticated using (true);
create policy "trusted players are readable" on public.game_players for select to anon, authenticated using (true);
create policy "trusted events are readable" on public.game_action_events for select to anon, authenticated using (true);
create policy "trusted hands are readable" on public.game_hands for select to anon, authenticated using (true);

revoke insert, update, delete on public.game_rooms, public.game_players, public.game_commands, public.game_action_events, public.game_hands from anon, authenticated;
grant select on public.game_rooms, public.game_players, public.game_action_events, public.game_hands to anon, authenticated;

create or replace function public.create_room(
  p_room_id text,
  p_name text,
  p_participant_id text,
  p_settings jsonb,
  p_initial_state jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_buy_in bigint;
  v_room public.game_rooms;
  v_player public.game_players;
begin
  if p_room_id !~ '^[A-Z2-9]{5}$' then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Room code must contain five supported characters');
  end if;
  if char_length(btrim(p_name)) not between 1 and 40 or p_participant_id = '' then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Name and participant ID are required');
  end if;
  v_buy_in := (p_settings ->> 'buyIn')::bigint;
  if v_buy_in < 100 or v_buy_in > 1000000 then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Buy-in is outside the supported range');
  end if;

  insert into public.game_rooms(id, host_id, settings, game_state, state_version, status)
  values (p_room_id, p_participant_id, p_settings, p_initial_state, 0, 'lobby')
  returning * into v_room;

  insert into public.game_players(id, room_id, name, seat, status, total_buy_in)
  values (p_participant_id, p_room_id, btrim(p_name), 0, 'active', v_buy_in)
  returning * into v_player;

  return jsonb_build_object('ok', true, 'room', to_jsonb(v_room), 'player', to_jsonb(v_player));
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'ROOM_EXISTS', 'message', 'That room code is already in use');
end;
$$;

create or replace function public.join_room(
  p_room_id text,
  p_name text,
  p_participant_id text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_room public.game_rooms;
  v_existing public.game_players;
  v_player public.game_players;
  v_seat integer;
  v_status text;
  v_buy_in bigint;
  v_version bigint;
  v_player_state jsonb;
  v_state jsonb;
begin
  perform pg_advisory_xact_lock(hashtext(p_room_id));
  select * into v_room from public.game_rooms where id = p_room_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND', 'message', 'Room does not exist');
  end if;
  if v_room.status = 'finished' then
    return jsonb_build_object('ok', false, 'code', 'ROOM_ENDED', 'message', 'This game has ended');
  end if;
  if coalesce((v_room.settings ->> 'registrationOpen')::boolean, true) is false then
    return jsonb_build_object('ok', false, 'code', 'REGISTRATION_CLOSED', 'message', 'Registration is closed');
  end if;
  select * into v_existing from public.game_players where room_id = p_room_id and id = p_participant_id;
  if found then
    return jsonb_build_object('ok', true, 'room', to_jsonb(v_room), 'player', to_jsonb(v_existing), 'reconnected', true);
  end if;
  if char_length(btrim(p_name)) not between 1 and 40 or p_participant_id = '' then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Name and participant ID are required');
  end if;
  select candidate.seat into v_seat
  from generate_series(0, 5) as candidate(seat)
  where not exists (
    select 1
    from public.game_players player
    where player.room_id = v_room.id and player.seat = candidate.seat
  )
  order by candidate.seat
  limit 1;
  if v_seat is null then
    return jsonb_build_object('ok', false, 'code', 'ROOM_FULL', 'message', 'This room already has six players');
  end if;
  v_status := case when v_room.game_state ->> 'phase' in ('lobby', 'settled', 'paused_waiting_for_players') then 'active' else 'waiting_next_hand' end;
  v_buy_in := (v_room.settings ->> 'buyIn')::bigint;
  insert into public.game_players(id, room_id, name, seat, status, total_buy_in)
  values (p_participant_id, p_room_id, btrim(p_name), v_seat, v_status, v_buy_in)
  returning * into v_player;

  v_player_state := jsonb_build_object(
    'id', v_player.id, 'name', v_player.name, 'seat', v_player.seat,
    'stack', v_buy_in, 'buyIns', 1, 'totalBuyIn', v_buy_in,
    -- Seated means ready. The opt-out toggle is Phase 3 Step 12; until it
    -- exists, false here means no hand can ever start.
    'status', v_status, 'ready', true, 'connected', true,
    'lastSeenAt', v_player.last_seen_at, 'holeCards', '[]'::jsonb,
    'streetContribution', 0, 'handContribution', 0, 'lastActedBet', null
  );
  v_version := v_room.state_version + 1;
  v_state := jsonb_set(v_room.game_state, '{players}', coalesce(v_room.game_state -> 'players', '[]'::jsonb) || v_player_state, true);
  v_state := jsonb_set(v_state, '{stateVersion}', to_jsonb(v_version), true);
  update public.game_rooms
  set game_state = v_state, state_version = v_version, updated_at = now(),
      last_activity_at = now(), expires_at = now() + interval '7 days'
  where id = p_room_id
  returning * into v_room;
  return jsonb_build_object('ok', true, 'room', to_jsonb(v_room), 'player', to_jsonb(v_player), 'reconnected', false);
end;
$$;

create or replace function public.commit_game_command(
  p_room_id text,
  p_expected_version bigint,
  p_command_id text,
  p_command_type text,
  p_player_id text,
  p_next_state jsonb,
  p_events jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_room public.game_rooms;
  v_existing public.game_commands;
  v_version bigint;
  v_sequence bigint;
  v_event record;
  v_hand_number integer;
  v_result jsonb;
  v_summary jsonb;
begin
  if jsonb_typeof(p_events) <> 'array' then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Events must be an array');
  end if;
  select * into v_existing from public.game_commands where command_id = p_command_id;
  if found then
    if v_existing.room_id <> p_room_id then
      return jsonb_build_object('ok', false, 'code', 'COMMAND_ID_CONFLICT', 'message', 'Command ID belongs to another room');
    end if;
    return v_existing.result_state || jsonb_build_object('duplicate', true);
  end if;

  select * into v_room from public.game_rooms where id = p_room_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND', 'message', 'Room does not exist');
  end if;
  if v_room.state_version <> p_expected_version then
    return jsonb_build_object('ok', false, 'code', 'REVISION_CONFLICT', 'message', 'Room revision changed', 'currentVersion', v_room.state_version);
  end if;
  v_version := v_room.state_version + 1;
  if coalesce((p_next_state ->> 'stateVersion')::bigint, -1) <> v_version then
    return jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Next state revision is not exactly one greater');
  end if;
  v_hand_number := coalesce((p_next_state ->> 'handNumber')::integer, 0);
  v_result := jsonb_build_object('ok', true, 'state', p_next_state, 'version', v_version, 'events', p_events, 'duplicate', false);

  insert into public.game_commands(command_id, room_id, player_id, command_type, expected_version, committed_version, previous_state, result_state, events)
  values (p_command_id, p_room_id, nullif(p_player_id, ''), p_command_type, p_expected_version, v_version, v_room.game_state, v_result, p_events);

  update public.game_rooms
  set game_state = p_next_state, state_version = v_version,
      status = coalesce(p_next_state ->> 'status', status),
      ended_at = case when p_next_state ->> 'phase' = 'finished' then now() else ended_at end,
      updated_at = now(), last_activity_at = now(), expires_at = now() + interval '7 days'
  where id = p_room_id;

  select coalesce(max(sequence), 0) into v_sequence from public.game_action_events where room_id = p_room_id;
  for v_event in select value, ordinality from jsonb_array_elements(p_events) with ordinality loop
    insert into public.game_action_events(room_id, hand_number, sequence, state_version, event)
    values (p_room_id, v_hand_number, v_sequence + v_event.ordinality, v_version, v_event.value);
  end loop;

  if p_next_state ->> 'phase' = 'settled' then
    v_summary := p_next_state -> 'handHistory' -> -1;
    if v_summary is not null then
      insert into public.game_hands(room_id, hand_number, summary, settled_at)
      values (p_room_id, v_hand_number, v_summary, coalesce((p_next_state -> 'settlement' ->> 'settledAt')::timestamptz, now()))
      on conflict (room_id, hand_number) do update set summary = excluded.summary, settled_at = excluded.settled_at;
    end if;
  end if;
  return v_result;
exception
  when unique_violation then
    select * into v_existing from public.game_commands where command_id = p_command_id;
    if found and v_existing.room_id = p_room_id then return v_existing.result_state || jsonb_build_object('duplicate', true); end if;
    raise;
end;
$$;

create or replace function public.undo_last_command(
  p_room_id text,
  p_expected_version bigint,
  p_command_id text,
  p_player_id text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_room public.game_rooms;
  v_last public.game_commands;
  v_version bigint;
  v_restored jsonb;
  v_event jsonb;
  v_result jsonb;
begin
  select * into v_room from public.game_rooms where id = p_room_id for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND', 'message', 'Room does not exist'); end if;
  if v_room.host_id <> p_player_id then return jsonb_build_object('ok', false, 'code', 'HOST_ONLY', 'message', 'Only the host can undo'); end if;
  if v_room.state_version <> p_expected_version then return jsonb_build_object('ok', false, 'code', 'REVISION_CONFLICT', 'currentVersion', v_room.state_version); end if;
  select * into v_last from public.game_commands where room_id = p_room_id and committed_version = v_room.state_version for update;
  if not found or v_last.command_type <> 'PLAYER_ACTION' or v_last.events @> '[{"type":"street_dealt"}]'::jsonb then
    return jsonb_build_object('ok', false, 'code', 'UNDO_NOT_ALLOWED', 'message', 'Only the latest player action before a deal can be undone');
  end if;
  v_version := v_room.state_version + 1;
  v_restored := jsonb_set(v_last.previous_state, '{stateVersion}', to_jsonb(v_version), true);
  v_event := jsonb_build_array(jsonb_build_object('type', 'undo', 'phase', v_restored ->> 'phase', 'timestamp', now(), 'playerId', p_player_id));
  v_result := jsonb_build_object('ok', true, 'state', v_restored, 'version', v_version, 'events', v_event, 'duplicate', false);
  insert into public.game_commands(command_id, room_id, player_id, command_type, expected_version, committed_version, previous_state, result_state, events)
  values (p_command_id, p_room_id, p_player_id, 'UNDO', p_expected_version, v_version, v_room.game_state, v_result, v_event);
  update public.game_rooms set game_state = v_restored, state_version = v_version, updated_at = now(), last_activity_at = now(), expires_at = now() + interval '7 days' where id = p_room_id;
  return v_result;
end;
$$;

create or replace function public.set_participant_presence(
  p_room_id text,
  p_participant_id text,
  p_connected boolean
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_player public.game_players;
begin
  update public.game_players set connected = p_connected, last_seen_at = now(), updated_at = now()
  where room_id = p_room_id and id = p_participant_id returning * into v_player;
  if not found then return jsonb_build_object('ok', false, 'code', 'PARTICIPANT_NOT_RECOGNIZED'); end if;
  return jsonb_build_object('ok', true, 'player', to_jsonb(v_player));
end;
$$;

grant execute on function public.create_room(text, text, text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.join_room(text, text, text) to anon, authenticated;
grant execute on function public.commit_game_command(text, bigint, text, text, text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.undo_last_command(text, bigint, text, text) to anon, authenticated;
grant execute on function public.set_participant_presence(text, text, boolean) to anon, authenticated;

do $$
begin
  alter publication supabase_realtime add table public.game_rooms;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.game_players;
exception when duplicate_object then null;
end $$;
