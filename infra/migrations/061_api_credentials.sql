begin;
create table cribwise_api.clients(
  org uuid primary key references cribwise_commerce.organizations on delete cascade,
  enabled boolean not null default false,
  expires_at timestamptz not null,
  scopes text[] not null check(scopes<@array['rents:list','rents:read'])
);
create table cribwise_api.credentials(
  id uuid primary key default gen_random_uuid(),
  org uuid not null references cribwise_api.clients on delete cascade,
  digest text unique not null check(digest ~ '^[0-9a-f]{64}$'),
  scopes text[] not null,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index api_keys_org on cribwise_api.credentials(org) where revoked_at is null;
alter table cribwise_api.clients enable row level security;
alter table cribwise_api.credentials enable row level security;
revoke all on cribwise_api.clients,cribwise_api.credentials from public,anon,authenticated,service_role;

create function public.issue_cribwise_api_key(p_org uuid,p_scopes text[],p_expiry timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  token text;
  key_id uuid;
  client cribwise_api.clients;
begin
  if not cribwise_business.has_role(p_org,array['owner']) then raise exception 'Unavailable'; end if;
  select * into client from cribwise_api.clients where org=p_org and enabled for update;
  if not found or p_expiry is null or p_expiry<=clock_timestamp() or p_expiry>client.expires_at
    or p_scopes is null or cardinality(p_scopes) not between 1 and 2
    or not p_scopes<@client.scopes or array_ndims(p_scopes)<>1
    or (select count(*) from cribwise_api.credentials where org=p_org and revoked_at is null
      and expires_at>clock_timestamp())>=10 then raise exception 'Unavailable'; end if;
  token:='kw_live_'||encode(public.gen_random_bytes(32),'hex');
  insert into cribwise_api.credentials(org,digest,scopes,expires_at)
    values(p_org,encode(public.digest(token,'sha256'),'hex'),p_scopes,p_expiry) returning id into key_id;
  insert into cribwise_business.audit_events(organization_id,actor_id,event) values(p_org,auth.uid(),'api.issue');
  return jsonb_build_object('id',key_id,'secret',token);
end $$;

create function public.list_cribwise_api_keys(p_org uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'scopes',scopes,'createdAt',created_at,
    'expiresAt',expires_at,'revokedAt',revoked_at) order by created_at desc),'[]')
  from cribwise_api.credentials where org=p_org and cribwise_business.has_role(p_org,array['owner'])
$$;

create function public.revoke_cribwise_api_key(p_org uuid,p_key uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if not cribwise_business.has_role(p_org,array['owner']) then raise exception 'Unavailable'; end if;
  update cribwise_api.credentials set revoked_at=clock_timestamp()
    where id=p_key and org=p_org and revoked_at is null;
  if not found then return false; end if;
  insert into cribwise_business.audit_events(organization_id,actor_id,event) values(p_org,auth.uid(),'api.revoke');
  return true;
end $$;

revoke all on function public.issue_cribwise_api_key(uuid,text[],timestamptz),
 public.list_cribwise_api_keys(uuid),public.revoke_cribwise_api_key(uuid,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.issue_cribwise_api_key(uuid,text[],timestamptz),
 public.list_cribwise_api_keys(uuid),public.revoke_cribwise_api_key(uuid,uuid) to authenticated;
commit;
