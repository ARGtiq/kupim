-- Alpha04: separate opaque vault log. No links to ordinary lists or items.
create table if not exists ilcheck_vault_lists (
  id text primary key check (length(id)=32 and id ~ '^[0-9a-f]{32}$')
);
create table if not exists ilcheck_vault_ops (
  list_id text not null references ilcheck_vault_lists(id),
  seq integer not null check (seq between 1 and 1500),
  op_id text not null check (length(op_id)=32 and op_id ~ '^[0-9a-f]{32}$'),
  nonce text not null check (length(nonce)=16 and nonce ~ '^[A-Za-z0-9_-]{16}$'),
  cipher text not null check (
    length(cipher) between 22 and 2048 and cipher !~ '[^A-Za-z0-9_-]' and
    (length(cipher)%4=0 or
     (length(cipher)%4=2 and right(cipher,1) ~ '^[AQgw]$') or
     (length(cipher)%4=3 and right(cipher,1) ~ '^[AEIMQUYcgkosw048]$'))
  ),
  primary key (list_id, seq),
  unique (list_id, op_id)
);
-- Serialize writers on the per-list parent row. Create and first operation
-- happen in a single transaction. Losing concurrent creators compare seq 1.
create or replace function ilcheck_vault_create(p_id text, p_op text, p_nonce text, p_cipher text)
returns text language plpgsql as $$
declare previous ilcheck_vault_ops%rowtype;
begin
  insert into ilcheck_vault_lists(id) values(p_id) on conflict(id) do nothing;
  perform 1 from ilcheck_vault_lists where id=p_id for no key update;
  select * into previous from ilcheck_vault_ops where list_id=p_id and seq=1;
  if found then
    if previous.op_id=p_op and previous.nonce=p_nonce and previous.cipher=p_cipher then
      return 'ok';
    end if;
    return 'conflict';
  end if;
  insert into ilcheck_vault_ops(list_id,seq,op_id,nonce,cipher)
    values(p_id,1,p_op,p_nonce,p_cipher);
  return 'ok';
end;
$$;
create or replace function ilcheck_vault_append(p_id text, p_op text, p_nonce text, p_cipher text)
returns text language plpgsql as $$
declare previous ilcheck_vault_ops%rowtype;
        last_seq integer;
begin
  perform 1 from ilcheck_vault_lists where id=p_id for no key update;
  if not found then return 'missing'; end if;
  select * into previous from ilcheck_vault_ops where list_id=p_id and op_id=p_op;
  if found then
    if previous.nonce=p_nonce and previous.cipher=p_cipher then return 'ok'; end if;
    return 'conflict';
  end if;
  select max(seq) into last_seq from ilcheck_vault_ops where list_id=p_id;
  if last_seq is null then raise exception 'Vault missing creation'; end if;
  if last_seq >= 1500 then return 'limit'; end if;
  insert into ilcheck_vault_ops(list_id,seq,op_id,nonce,cipher)
    values(p_id,last_seq+1,p_op,p_nonce,p_cipher);
  return 'ok';
end;
$$;
