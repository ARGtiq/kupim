alter table lists add column if not exists servings integer not null default 2;
alter table items add column if not exists at_home boolean not null default false;

create table if not exists steps (
  id text primary key,
  list_id text not null references lists (id) on delete cascade,
  body text not null,
  position integer not null default 0
);

create index if not exists steps_list_id_idx on steps (list_id);
