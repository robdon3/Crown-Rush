create table if not exists player_skill (
  user_sub text primary key,
  rating double precision not null default 1000,
  strength double precision not null default 0.4,
  streak integer not null default 0,
  matches integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  history jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists player_skill_updated_at_idx on player_skill (updated_at desc);
