-- Hotseat uses a separate server credential and device capabilities, independent
-- of the host project's Auth providers. No existing grants or tables change.
create schema hotseat_private;
revoke all on schema hotseat_private from public, anon, authenticated;
create table hotseat_private.gateway (
  singleton boolean primary key default true check (singleton),
  secret_hash text not null check (secret_hash ~ '^[a-f0-9]{64}$')
);
revoke all on hotseat_private.gateway from public, anon, authenticated;

-- Fail closed until a gateway credential has been provisioned. Only its digest
-- belongs in gateway. The raw device encryption key never leaves the browser.
create function hotseat_private.request_owner() returns text
language sql stable security definer set search_path = '' as $$
  with headers as (select nullif(current_setting('request.headers',true),'')::jsonb as h)
  select h->>'x-hotseat-owner' from headers, hotseat_private.gateway
  where h->>'x-hotseat-owner' ~ '^[a-f0-9]{64}$'
    and h->>'x-hotseat-gateway' ~ '^[a-f0-9]{64}$'
    and encode(sha256(convert_to(h->>'x-hotseat-gateway','UTF8')),'hex') = secret_hash
$$;
revoke all on function hotseat_private.request_owner() from public, anon, authenticated;
grant usage on schema hotseat_private to anon;
grant execute on function hotseat_private.request_owner() to anon;

create table public.hotseat_progress (
  owner_hash text primary key check (owner_hash ~ '^[a-f0-9]{64}$'),
  version uuid not null,
  ciphertext text not null check (octet_length(ciphertext) between 40 and 131072)
);
alter table public.hotseat_progress enable row level security;
revoke all on public.hotseat_progress from public, anon, authenticated;
grant select, insert, delete on public.hotseat_progress to anon;
grant update(version, ciphertext) on public.hotseat_progress to anon;
create policy hotseat_device on public.hotseat_progress for all to anon
  using (owner_hash = (select hotseat_private.request_owner()))
  with check (owner_hash = (select hotseat_private.request_owner()));
