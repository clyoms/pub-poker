-- The live definition of commit_game_command as it stood before the roster
-- sync was added on 07-09-2026. Captured with pg_get_functiondef. Apply this
-- file to put the previous behaviour back.
CREATE OR REPLACE FUNCTION public.commit_game_command(p_room_id text, p_expected_version bigint, p_command_id text, p_command_type text, p_player_id text, p_next_state jsonb, p_events jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_room public.game_rooms; v_existing public.game_commands; v_version bigint; v_sequence bigint; v_event record; v_hand_number integer; v_result jsonb; v_summary jsonb;
begin
  if jsonb_typeof(p_events)<>'array' then return jsonb_build_object('ok',false,'code','VALIDATION_ERROR','message','Events must be an array'); end if;
  select * into v_existing from public.game_commands where command_id=p_command_id;
  if found then if v_existing.room_id<>p_room_id then return jsonb_build_object('ok',false,'code','COMMAND_ID_CONFLICT','message','Command ID belongs to another room'); end if; return v_existing.result_state||jsonb_build_object('duplicate',true); end if;
  select * into v_room from public.game_rooms where id=p_room_id for update;
  if not found then return jsonb_build_object('ok',false,'code','ROOM_NOT_FOUND','message','Room does not exist'); end if;
  if v_room.state_version<>p_expected_version then return jsonb_build_object('ok',false,'code','REVISION_CONFLICT','message','Room revision changed','currentVersion',v_room.state_version); end if;
  v_version:=v_room.state_version+1;
  if coalesce((p_next_state->>'stateVersion')::bigint,-1)<>v_version then return jsonb_build_object('ok',false,'code','VALIDATION_ERROR','message','Next state revision is not exactly one greater'); end if;
  v_hand_number:=coalesce((p_next_state->>'handNumber')::integer,0); v_result:=jsonb_build_object('ok',true,'state',p_next_state,'version',v_version,'events',p_events,'duplicate',false);
  insert into public.game_commands(command_id,room_id,player_id,command_type,expected_version,committed_version,previous_state,result_state,events) values(p_command_id,p_room_id,nullif(p_player_id,''),p_command_type,p_expected_version,v_version,v_room.game_state,v_result,p_events);
  update public.game_rooms set game_state=p_next_state,state_version=v_version,status=coalesce(p_next_state->>'status',status),ended_at=case when p_next_state->>'phase'='finished' then now() else ended_at end,updated_at=now(),last_activity_at=now(),expires_at=now()+interval '7 days' where id=p_room_id;
  select coalesce(max(sequence),0) into v_sequence from public.game_action_events where room_id=p_room_id;
  for v_event in select value,ordinality from jsonb_array_elements(p_events) with ordinality loop insert into public.game_action_events(room_id,hand_number,sequence,state_version,event) values(p_room_id,v_hand_number,v_sequence+v_event.ordinality,v_version,v_event.value); end loop;
  if p_next_state->>'phase'='settled' then v_summary:=p_next_state->'handHistory'->-1; if v_summary is not null then insert into public.game_hands(room_id,hand_number,summary,settled_at) values(p_room_id,v_hand_number,v_summary,coalesce((p_next_state->'settlement'->>'settledAt')::timestamptz,now())) on conflict(room_id,hand_number) do update set summary=excluded.summary,settled_at=excluded.settled_at; end if; end if;
  return v_result;
exception when unique_violation then select * into v_existing from public.game_commands where command_id=p_command_id; if found and v_existing.room_id=p_room_id then return v_existing.result_state||jsonb_build_object('duplicate',true); end if; raise;
end; $function$
