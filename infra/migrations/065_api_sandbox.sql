begin;
create table cribwise_api.sandbox_keys(
 org uuid primary key references cribwise_commerce.organizations on delete cascade,
 digest text unique not null,
 expires_at timestamptz not null,
 minute_start timestamptz, attempts integer not null default 0
);
create table cribwise_api.sandbox_attempts(
 org uuid references cribwise_api.sandbox_keys on delete cascade,
 request_id uuid, at_time timestamptz not null default now(), primary key(org,request_id)
);
alter table cribwise_api.sandbox_keys enable row level security;
alter table cribwise_api.sandbox_attempts enable row level security;
revoke all on cribwise_api.sandbox_keys,cribwise_api.sandbox_attempts from public,anon,authenticated,service_role;

create function public.manage_cribwise_sandbox_key(p_org uuid,p_create boolean)
returns text language plpgsql security definer set search_path='' as $$
declare token text;
begin
  if not cribwise_business.has_role(p_org,array['owner']) then raise exception 'Unavailable'; end if;
  if p_create then
    token:='kw_test_'||encode(public.gen_random_bytes(32),'hex');
    insert into cribwise_api.sandbox_keys(org,digest,expires_at)
      values(p_org,encode(public.digest(token,'sha256'),'hex'),now()+interval '7 days')
    on conflict(org) do update set digest=excluded.digest,expires_at=excluded.expires_at;
  else
    update cribwise_api.sandbox_keys set expires_at=now() where org=p_org;
  end if;
  return token;
end $$;
create function public.admit_cribwise_sandbox(p_digest text,p_request uuid)
returns text language plpgsql security definer set search_path='' as $$
declare k cribwise_api.sandbox_keys;
begin
  update cribwise_api.sandbox_keys s set minute_start=date_trunc('minute',now()),
    attempts=case when minute_start=date_trunc('minute',now()) then attempts+1 else 1 end
    where digest=p_digest and expires_at>clock_timestamp() and exists(
      select from cribwise_commerce.organizations where id=s.org and disabled_at is null)
    returning * into k;
  if not found then return 'unauthorized'; end if;
  if k.attempts>30 then return 'rate_limited'; end if;
  delete from cribwise_api.sandbox_attempts where org=k.org and at_time<now()-interval '1 hour';
  insert into cribwise_api.sandbox_attempts(org,request_id) values(k.org,p_request) on conflict do nothing;
  if not found then return 'duplicate'; end if;
  return 'ok';
end $$;
revoke all on function public.manage_cribwise_sandbox_key(uuid,boolean),public.admit_cribwise_sandbox(text,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.manage_cribwise_sandbox_key(uuid,boolean) to authenticated;
grant execute on function public.admit_cribwise_sandbox(text,uuid) to service_role;
commit;
