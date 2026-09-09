-- Rollback for the join_room seat-allocation fix applied on 06-09-2026.
-- This is the definition that was live before the fix. Run it to go back.
--
-- The bug: `generate_series(0, 5) as seat` aliases the table, so inside the
-- NOT EXISTS subquery the bare `seat` binds to game_players.seat rather than
-- the series value. The test becomes p.seat = p.seat, which is true for every
-- player in the room, so no seat is ever free and every join returns ROOM_FULL.

CREATE OR REPLACE FUNCTION public.join_room(p_room_id text, p_name text, p_participant_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_room public.game_rooms; v_existing public.game_players; v_player public.game_players; v_seat integer; v_status text; v_buy_in bigint; v_version bigint; v_player_state jsonb; v_state jsonb;
begin
  perform pg_advisory_xact_lock(hashtext(p_room_id)); select * into v_room from public.game_rooms where id=p_room_id for update;
  if not found then return jsonb_build_object('ok',false,'code','ROOM_NOT_FOUND','message','Room does not exist'); end if;
  if v_room.status='finished' then return jsonb_build_object('ok',false,'code','ROOM_ENDED','message','This game has ended'); end if;
  if coalesce((v_room.settings->>'registrationOpen')::boolean,true) is false then return jsonb_build_object('ok',false,'code','REGISTRATION_CLOSED','message','Registration is closed'); end if;
  select * into v_existing from public.game_players where room_id=p_room_id and id=p_participant_id;
  if found then return jsonb_build_object('ok',true,'room',to_jsonb(v_room),'player',to_jsonb(v_existing),'reconnected',true); end if;
  if char_length(btrim(p_name)) not between 1 and 40 or p_participant_id='' then return jsonb_build_object('ok',false,'code','VALIDATION_ERROR','message','Name and participant ID are required'); end if;
  select seat into v_seat from generate_series(0,5) as seat where not exists (select 1 from public.game_players p where p.room_id=p_room_id and p.seat=seat) order by seat limit 1;
  if v_seat is null then return jsonb_build_object('ok',false,'code','ROOM_FULL','message','This room already has six players'); end if;
  v_status := case when v_room.game_state->>'phase' in ('lobby','settled','paused_waiting_for_players') then 'active' else 'waiting_next_hand' end;
  v_buy_in := (v_room.settings->>'buyIn')::bigint;
  insert into public.game_players(id,room_id,name,seat,status,total_buy_in) values(p_participant_id,p_room_id,btrim(p_name),v_seat,v_status,v_buy_in) returning * into v_player;
  v_player_state := jsonb_build_object('id',v_player.id,'name',v_player.name,'seat',v_player.seat,'stack',v_buy_in,'buyIns',1,'totalBuyIn',v_buy_in,'status',v_status,'ready',false,'connected',true,'lastSeenAt',v_player.last_seen_at,'holeCards','[]'::jsonb,'streetContribution',0,'handContribution',0,'lastActedBet',null);
  v_version:=v_room.state_version+1; v_state:=jsonb_set(v_room.game_state,'{players}',coalesce(v_room.game_state->'players','[]'::jsonb)||v_player_state,true); v_state:=jsonb_set(v_state,'{stateVersion}',to_jsonb(v_version),true);
  update public.game_rooms set game_state=v_state,state_version=v_version,updated_at=now(),last_activity_at=now(),expires_at=now()+interval '7 days' where id=p_room_id returning * into v_room;
  return jsonb_build_object('ok',true,'room',to_jsonb(v_room),'player',to_jsonb(v_player),'reconnected',false);
end; $function$;
