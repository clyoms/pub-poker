-- Rooms table
create table rooms (
  id text primary key,
  host_id text not null,
  buy_in numeric not null,
  preset jsonb not null,
  status text default 'waiting', -- waiting | active | finished
  dealer_seat integer default 0,
  pot numeric default 0,
  community_cards jsonb default '[]',
  current_phase text default 'waiting', -- waiting | preflop | flop | turn | river | showdown
  current_actor text,
  last_aggressor text,
  deck jsonb default '[]',
  deck_index integer default 0,
  created_at timestamp default now()
);

-- Players table
create table players (
  id text primary key,
  room_id text references rooms(id),
  name text not null,
  seat integer not null,
  chips numeric not null,
  buy_ins integer default 1,
  hole_cards jsonb default '[]',
  current_bet numeric default 0,
  total_bet_this_hand numeric default 0,
  status text default 'active', -- active | folded | all_in | sitting_out
  revealed boolean default false,
  joined_at timestamp default now()
);

-- Actions log table
create table actions (
  id uuid primary key default gen_random_uuid(),
  room_id text references rooms(id),
  player_id text references players(id),
  action text not null, -- fold | call | raise | check | bet | all_in | rebuy
  amount numeric default 0,
  phase text,
  created_at timestamp default now()
);

-- Enable realtime on all tables
alter publication supabase_realtime add table rooms;
alter publication supabase_realtime add table players;
alter publication supabase_realtime add table actions;
