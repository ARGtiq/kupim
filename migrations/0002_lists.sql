create table if not exists lists (
  id text primary key,
  title text not null,
  group_by_aisle boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists items (
  id text primary key,
  list_id text not null references lists (id) on delete cascade,
  name text not null,
  aisle text not null default 'other',
  qty text,
  unit text,
  checked boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists items_list_id_idx on items (list_id);
