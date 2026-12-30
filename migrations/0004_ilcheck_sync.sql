-- Additive migration. Existing ids, slugs and items are unchanged.
alter table lists add column if not exists ilcheck_creation_id text;
alter table lists add column if not exists ilcheck_creation_payload jsonb;
create table if not exists ilcheck_ops (
  list_id text not null references lists(id) on delete cascade,
  op_id text not null,
  operation jsonb not null,
  applied_at timestamptz not null default now(),
  primary key(list_id, op_id)
);
-- Keep only the creation capability/op id after deletion: an old create retry
-- cannot resurrect a list removed from the PWA. No title/items in tombstone.
create table if not exists ilcheck_creations (
  list_id text primary key,
  op_id text not null,
  created_at timestamptz not null default now()
);
-- One SQL transaction per request, including the idempotency ledger.
create or replace function ilcheck_create(p_id text, p_op text, p_title text, p_kind text)
returns boolean language plpgsql as $$
declare existing_op text; existing_payload jsonb;
  request_payload jsonb := jsonb_build_object('title',p_title,'kind',p_kind);
begin
  insert into ilcheck_creations(list_id,op_id) values(p_id,p_op)
    on conflict(list_id) do nothing;
  if not found then
    select ilcheck_creation_id,ilcheck_creation_payload into existing_op,existing_payload from lists where id=p_id;
    return coalesce(existing_op=p_op and existing_payload=request_payload,false);
  end if;
  insert into lists(id,title,kind,ilcheck_creation_id,ilcheck_creation_payload) values(p_id,p_title,p_kind,p_op,request_payload)
    on conflict(id) do nothing;
  if not found then return false; end if;
  return true;
end;
$$;
create or replace function ilcheck_apply(p_id text, p_op text, p_operation jsonb)
returns text language plpgsql as $$
declare
  list_kind text;
  previous jsonb;
  item_id text := p_operation->>'itemId';
  action text := p_operation->>'type';
  pos integer;
begin
  select kind into list_kind from lists where id=p_id for no key update;
  if not found then return 'missing'; end if;
  select operation into previous from ilcheck_ops where list_id=p_id and op_id=p_op;
  if found then
    if previous=p_operation then return 'ok'; else return 'conflict'; end if;
  end if;
  if action='rename' then
    update lists set title=p_operation->>'title' where id=p_id;
  elsif action='add' then
    select coalesce(max(position),0)+1 into pos from items where list_id=p_id;
    insert into items(id,list_id,name,aisle,qty,unit,checked,position)
      values(item_id,p_id,p_operation->>'name','other',
        case when list_kind='shop' then nullif(p_operation->>'qty','') else null end,
        case when list_kind='shop' then nullif(p_operation->>'unit','') else null end,
        (p_operation->>'checked')::boolean,pos)
      on conflict(id) do nothing;
    if not found then return 'conflict'; end if;
  elsif action='edit' then
    update items set name=p_operation->>'name',
      qty=case when list_kind='shop' then nullif(p_operation->>'qty','') else null end,
      unit=case when list_kind='shop' then nullif(p_operation->>'unit','') else null end
      where id=item_id and list_id=p_id;
  elsif action='check' then
    update items set checked=(p_operation->>'checked')::boolean where id=item_id and list_id=p_id;
  elsif action='remove' then
    delete from items where id=item_id and list_id=p_id;
  else
    return 'conflict';
  end if;
  -- Deleted item wins over a concurrent edit/check; the following GET imports
  -- the canonical state. Retried operations never apply twice.
  insert into ilcheck_ops(list_id,op_id,operation) values(p_id,p_op,p_operation);
  update lists set updated_at=now() where id=p_id;
  return 'ok';
end;
$$;
