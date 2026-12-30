alter table lists add column if not exists slug text;
alter table lists add column if not exists kind text not null default 'shop';

create unique index if not exists lists_slug_unique on lists (slug) where slug is not null;
