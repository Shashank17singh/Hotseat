-- Personal recovery and aggregate usage belong to Hotseat alone.
alter table hotseat_private.accounts
  add column recovery_tag text,
  add column recovery_box text,
  add column recovery_expires timestamptz;

create table hotseat_private.daily_activity (
  day date primary key default (now() at time zone 'UTC')::date,
  registrations bigint not null default 0,
  sync_writes bigint not null default 0,
  recoveries bigint not null default 0
);
alter table hotseat_private.daily_activity enable row level security;
revoke all on hotseat_private.daily_activity from public, anon, authenticated;

create function hotseat_private.count_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into hotseat_private.daily_activity(registrations, sync_writes, recoveries)
  values ((tg_op = 'INSERT')::int, (tg_table_name = 'hotseat_progress')::int,
    (tg_table_name = 'accounts' and tg_op = 'UPDATE')::int)
  on conflict (day) do update set
    registrations = daily_activity.registrations + excluded.registrations,
    sync_writes = daily_activity.sync_writes + excluded.sync_writes,
    recoveries = daily_activity.recoveries + excluded.recoveries;
  return null;
end;
$$;
revoke all on function hotseat_private.count_activity() from public, anon, authenticated;
create trigger hotseat_count_registration after insert or update of owner_hash on hotseat_private.accounts
for each row execute function hotseat_private.count_activity();
create trigger hotseat_count_sync after update of ciphertext on public.hotseat_progress
for each row execute function hotseat_private.count_activity();

create function public.hotseat_recovery(action_name text, token_tag text, args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  h text := hotseat_private.request_owner();
  a hotseat_private.accounts%rowtype;
  expiry timestamptz := now() + interval '180 days';
  denied jsonb := jsonb_build_object('state','denied');
begin
  if h is null or token_tag is null or token_tag !~ '^[0-9a-f]{64}$' then return denied; end if;
  if action_name = 'issue' then
    if (public.hotseat_account(args->>'verifier')->>'state') is distinct from 'ok' then return denied; end if;
    update hotseat_private.accounts set recovery_tag=token_tag, recovery_box=args->>'box',
      recovery_expires=expiry where handle=h and owner_hash=args->>'owner';
    if not found then return denied; end if;
    return jsonb_build_object('state','ok','expires',expiry);
  end if;
  select * into a from hotseat_private.accounts where handle=h and recovery_tag=token_tag
    and recovery_expires>now() for update;
  if not found then return denied; end if;
  if action_name = 'open' then
    return jsonb_build_object('state','ok','box',a.recovery_box);
  end if;
  if action_name is distinct from 'reset' then return denied; end if;
  perform 1 from public.hotseat_progress where owner_hash=a.owner_hash
    and version=(args->>'version')::uuid for update;
  if not found then return jsonb_build_object('state','conflict'); end if;
  -- Rotate the sync key atomically, invalidating the old capability.
  insert into public.hotseat_progress(owner_hash,version,ciphertext)
    values(args->>'owner',gen_random_uuid(),args->>'copy');
  update hotseat_private.accounts set verifier=args->>'verifier', vault=args->>'vault',
    owner_hash=args->>'owner', failures=0, blocked_until=null,
    recovery_tag=null,recovery_box=null,recovery_expires=null where handle=h;
  delete from public.hotseat_progress where owner_hash=a.owner_hash;
  return jsonb_build_object('state','ok');
end;
$$;
revoke all on function public.hotseat_recovery(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.hotseat_recovery(text,text,jsonb) to anon;

-- Only a project owner with SQL access can mint a short-lived dashboard code.
create table hotseat_private.dashboard_access(
  code_hash text primary key,
  expires_at timestamptz not null
);
alter table hotseat_private.dashboard_access enable row level security;
revoke all on hotseat_private.dashboard_access from public, anon, authenticated;
create function hotseat_private.issue_dashboard_code() returns text
language plpgsql security invoker set search_path = '' as $$
declare secret text := replace(gen_random_uuid()::text,'-','');
begin
  delete from hotseat_private.dashboard_access where expires_at <= now();
  insert into hotseat_private.dashboard_access values
    (encode(sha256(convert_to(secret,'UTF8')),'hex'), now()+interval '10 minutes');
  return secret;
end;
$$;
revoke all on function hotseat_private.issue_dashboard_code() from public, anon, authenticated;
create function public.hotseat_dashboard(ticket text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d date := (now() at time zone 'UTC')::date;
begin
  if hotseat_private.request_owner() is null then return null; end if;
  delete from hotseat_private.dashboard_access where code_hash=ticket and expires_at > now();
  if not found then return null; end if;
  return jsonb_build_object(
    'accounts', (select count(*) from hotseat_private.accounts),
    'protected', (select count(*) from hotseat_private.accounts where recovery_expires>now()),
    'groups', (select count(*) from public.hotseat_progress),
    'bytes', pg_total_relation_size('public.hotseat_progress')+pg_total_relation_size('hotseat_private.accounts'),
    'daily', (select jsonb_agg(jsonb_build_object('day',d-n,'registrations',coalesce(registrations,0),
       'writes',coalesce(sync_writes,0),'resets',coalesce(recoveries,0)) order by n desc)
      from generate_series(0,29) as n left join hotseat_private.daily_activity on day=d-n)
  );
end;
$$;
revoke all on function public.hotseat_dashboard(text) from public, anon, authenticated;
grant execute on function public.hotseat_dashboard(text) to anon;
