-- Hotseat only. No access to the learning app's login records or Auth configuration.
create table hotseat_private.accounts (
  handle text primary key check (handle ~ '^[0-9a-f]{64}$'),
  verifier text not null check (verifier ~ '^[0-9a-f]{64}$'),
  vault text not null check (octet_length(vault) between 64 and 2048),
  owner_hash text unique not null references public.hotseat_progress(owner_hash) on delete cascade,
  failures integer not null default 0,
  blocked_until timestamptz
);
alter table hotseat_private.accounts enable row level security;
revoke all on hotseat_private.accounts from public, anon, authenticated;

create function public.hotseat_account(secret_tag text, new_vault text default null,
  new_owner text default null, initial_copy text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  identity_hash text := hotseat_private.request_owner();
  account hotseat_private.accounts%rowtype;
begin
  if identity_hash is null or secret_tag is null or secret_tag !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('state','denied');
  end if;
  if new_vault is not null then
    begin
      insert into public.hotseat_progress(owner_hash, version, ciphertext)
        values(new_owner, gen_random_uuid(), initial_copy);
      insert into hotseat_private.accounts(handle,verifier,vault,owner_hash)
        values(identity_hash,secret_tag,new_vault,new_owner);
      return jsonb_build_object('state','ok','vault',new_vault);
    exception when unique_violation then
      return jsonb_build_object('state','unavailable');
    end;
  end if;
  select * into account from hotseat_private.accounts where handle=identity_hash for update;
  if not found or account.blocked_until > now() then
    return jsonb_build_object('state','denied');
  end if;
  if account.verifier <> secret_tag then
    update hotseat_private.accounts set
      failures = (failures + 1) % 5,
      blocked_until = case when failures >= 4 then now() + interval '15 minutes' end
      where handle=identity_hash;
    return jsonb_build_object('state','denied');
  end if;
  update hotseat_private.accounts set failures=0, blocked_until=null where handle=identity_hash;
  return jsonb_build_object('state','ok','vault',account.vault);
end;
$$;
revoke all on function public.hotseat_account(text,text,text,text) from public, anon, authenticated;
grant execute on function public.hotseat_account(text,text,text,text) to anon;

create function public.hotseat_probe() returns boolean language sql stable security invoker
set search_path = '' as $$
  select hotseat_private.request_owner() is not null
    and (select count(*) from (select version from public.hotseat_progress limit 0) as sample) = 0;
$$;
revoke all on function public.hotseat_probe() from public, anon, authenticated;
grant execute on function public.hotseat_probe() to anon;
