begin;

-- Normalize only the recovered partial-105 state. Any failure later in this
-- transaction rolls back these changes together with the rest of migration 105.
do $reconcile$
declare
  prior pg_catalog.pg_proc;
  current_reader pg_catalog.pg_proc;
  old_setter pg_catalog.pg_proc;
begin
  if to_regprocedure('kw_community.cribwise_community_read_v104(jsonb)') is not null
    or to_regprocedure('public.cribwise_set_contributor_role(text)') is not null
  then
    if to_regclass('kw_community.contributor_roles') is not null
      or to_regclass('kw_community.listing_contributor_claims') is not null
      or to_regclass('kw_community.contributor_role_requests') is not null
    then raise exception 'Unexpected contributor tables; stop and investigate'; end if;

    select * into prior from pg_catalog.pg_proc
      where oid=to_regprocedure('kw_community.cribwise_community_read_v104(jsonb)');
    if not found or not prior.prosecdef or prior.provolatile <> 's'
      or prior.proconfig is distinct from array['search_path=""']
      or btrim(regexp_replace(prior.prosrc, '\s+', ' ', 'g')) is distinct from
        'begin if p_query->>''tab''=''Reports'' then raise insufficient_privilege; end if; return cribwise_admin.cribwise_community_read(p_query); end'
    then raise exception 'Unexpected previous community reader; stop and investigate'; end if;

    select * into current_reader from pg_catalog.pg_proc
      where oid=to_regprocedure('public.cribwise_community_read(jsonb)');
    if not found or not current_reader.prosecdef or current_reader.provolatile <> 's'
      or current_reader.proowner <> prior.proowner
      or current_reader.proconfig is distinct from array['search_path=""']
      or btrim(regexp_replace(current_reader.prosrc, '\s+', ' ', 'g')) is distinct from
        'begin return kw_community.cribwise_community_read_v104(p_query); end'
    then raise exception 'Unexpected recovered community reader; stop and investigate'; end if;

    select * into old_setter from pg_catalog.pg_proc
      where oid=to_regprocedure('public.cribwise_set_contributor_role(text)');
    if not found or not old_setter.prosecdef or old_setter.proowner <> prior.proowner
      or old_setter.proconfig is distinct from array['search_path=""']
      or btrim(regexp_replace(old_setter.prosrc, '\s+', ' ', 'g')) is distinct from
        'declare who uuid := kw_community.viewer(); begin if who is null then raise exception ''Unavailable''; end if; if p_role not in (''renter'',''landlord'',''agent'') then raise exception ''Invalid role''; end if; insert into kw_community.contributor_roles(account,role) values(who,p_role) on conflict(account) do update set role=excluded.role,updated_at=clock_timestamp(); return p_role; end'
    then raise exception 'Unexpected old contributor role function; stop and investigate'; end if;

    execute $reader$
      create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
      language plpgsql stable security definer set search_path='' as $body$
      begin
        if p_query->>'tab'='Reports' then raise insufficient_privilege; end if;
        return cribwise_admin.cribwise_community_read(p_query);
      end $body$
    $reader$;
    drop function kw_community.cribwise_community_read_v104(jsonb);
    drop function public.cribwise_set_contributor_role(text);
  end if;
end $reconcile$;

create table kw_community.contributor_roles (
  account uuid primary key references auth.users on delete cascade,
  role text not null check(role in ('renter','landlord','agent')),
  verification_status text not null default 'unverified'
    check(verification_status in ('unverified','pending','verified','rejected','revoked')),
  verification_reference text,
  verified_at timestamptz,
  updated_at timestamptz not null default clock_timestamp()
);

create table kw_community.listing_contributor_claims (
  account uuid not null references auth.users on delete cascade,
  listing_id uuid not null references public.cribwise_listings on delete cascade,
  status text not null default 'pending'
    check(status in ('pending','verified','rejected','revoked')),
  authority_status text not null default 'unverified'
    check(authority_status in ('unverified','verified','revoked')),
  authority_reviewed_at timestamptz,
  authority_reviewer uuid references auth.users on delete set null,
  evidence_reference text,
  legal_name text check(legal_name is null or length(btrim(legal_name)) between 2 and 160),
  registration_number text check(registration_number is null or
    length(btrim(registration_number)) between 2 and 80),
  document_name text,
  document_mime text,
  document_size_bytes integer,
  document_object_key text,
  reviewed_at timestamptz,
  reviewer uuid references auth.users on delete set null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key(account,listing_id)
);

create table kw_community.contributor_role_requests (
  id uuid primary key default gen_random_uuid(),
  account uuid not null references auth.users on delete cascade,
  prior_role text not null check(prior_role in ('renter','landlord','agent')),
  requested_role text not null check(requested_role in ('renter','landlord','agent')),
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  created_at timestamptz not null default clock_timestamp(),
  reviewed_at timestamptz,
  reviewer uuid references auth.users on delete set null,
  check(prior_role <> requested_role)
);
create unique index contributor_role_one_pending
  on kw_community.contributor_role_requests(account) where status='pending';

revoke all on kw_community.contributor_roles from public,anon,authenticated;
revoke all on kw_community.listing_contributor_claims from public,anon,authenticated;
revoke all on kw_community.contributor_role_requests from public,anon,authenticated;
alter table kw_community.contributor_roles enable row level security;
alter table kw_community.listing_contributor_claims enable row level security;
alter table kw_community.contributor_role_requests enable row level security;

create function kw_community.capture_signup_contributor_role() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  signup_role text := new.raw_user_meta_data->>'cribwise_contributor_role';
begin
  if new.raw_user_meta_data ? 'cribwise_contributor_role' then
    if jsonb_typeof(new.raw_user_meta_data->'cribwise_contributor_role') <> 'string'
      or signup_role not in ('renter','landlord','agent')
    then raise exception 'Invalid contributor signup role'; end if;
    insert into kw_community.contributor_roles(account,role) values(new.id,signup_role);
  end if;
  return new;
end $$;
revoke all on function kw_community.capture_signup_contributor_role()
  from public,anon,authenticated,service_role;
create trigger capture_signup_contributor_role after insert on auth.users
  for each row execute function kw_community.capture_signup_contributor_role();

create function kw_community.guard_contributor_document_reference() returns trigger
language plpgsql set search_path='' as $$
begin
  if old.document_object_key is not null then
    if tg_op='DELETE' then
      raise exception 'Verification document cleanup required before claim deletion';
    end if;
    if (new.account,new.listing_id,new.document_object_key,new.document_name,
        new.document_mime,new.document_size_bytes)
      is distinct from
      (old.account,old.listing_id,old.document_object_key,old.document_name,
        old.document_mime,old.document_size_bytes)
    then raise exception 'Verification document cleanup required before changing its reference'; end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function kw_community.guard_contributor_document_reference()
  from public,anon,authenticated,service_role;
create trigger guard_contributor_document_reference
  before update or delete on kw_community.listing_contributor_claims
  for each row execute function kw_community.guard_contributor_document_reference();

create function public.cribwise_set_contributor_role(p_role text,p_expected_account uuid) returns text
language plpgsql security definer set search_path='' as $$
declare
  who uuid := kw_community.viewer();
begin
  if who is null then raise exception 'Unavailable'; end if;
  if p_expected_account is distinct from who then raise exception 'Account changed'; end if;
  if p_role is null or p_role not in ('renter','landlord','agent') then raise exception 'Invalid role'; end if;
  insert into kw_community.contributor_roles as existing_role(account,role)
    values(who,p_role)
  on conflict(account) do update set updated_at=clock_timestamp()
    where existing_role.role=excluded.role;
  if not found then raise exception 'Role changes require staff review'; end if;
  return p_role;
end $$;

revoke all on function public.cribwise_set_contributor_role(text,uuid) from public,anon,authenticated;
grant execute on function public.cribwise_set_contributor_role(text,uuid) to authenticated;

create function public.cribwise_contributor_profile() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  who uuid := kw_community.viewer();
  result jsonb;
begin
  if who is null then raise exception 'Unavailable'; end if;
  select jsonb_build_object(
    'role',coalesce(r.role,'renter'),
    'verificationStatus',coalesce(r.verification_status,'unverified'),
    'verifiedAt',r.verified_at,
    'roleRequest',(
      select jsonb_build_object('requestedRole',q.requested_role,'status',q.status)
      from kw_community.contributor_role_requests q where q.account=who
      order by q.created_at desc,q.id desc limit 1
    ),
    'claims',coalesce((
      select jsonb_agg(jsonb_build_object(
        'listingId',c.listing_id,'status',c.status,'reviewedAt',c.reviewed_at
      ) order by c.updated_at desc)
      from kw_community.listing_contributor_claims c
      where c.account=who
    ),'[]')
  ) into result
  from (select 1) base
  left join kw_community.contributor_roles r on r.account=who;
  return result;
end $$;

create function public.cribwise_request_contributor_role(
  p_role text,p_expected_account uuid,p_expected_role text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid := kw_community.viewer();
  stored_role text;
begin
  if who is null then raise exception 'Unavailable'; end if;
  if p_expected_account is distinct from who then raise exception 'Account changed'; end if;
  if p_role is null or p_role not in ('renter','landlord','agent')
    then raise exception 'Invalid role'; end if;
  insert into kw_community.contributor_roles(account,role) values(who,'renter')
    on conflict(account) do nothing;
  select role into stored_role from kw_community.contributor_roles where account=who for update;
  if p_expected_role is distinct from stored_role then raise exception 'Role changed; refresh'; end if;
  if p_role=stored_role then raise exception 'Role is unchanged'; end if;
  if exists(select from kw_community.contributor_role_requests where account=who and status='pending')
    then raise exception 'A role change is already pending'; end if;
  insert into kw_community.contributor_role_requests(account,prior_role,requested_role)
    values(who,stored_role,p_role);
  return public.cribwise_contributor_profile();
end $$;
revoke all on function public.cribwise_request_contributor_role(text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_request_contributor_role(text,uuid,text) to authenticated;

create function public.cribwise_request_contributor_verification(
  p_listing_id uuid,p_evidence text,p_legal_name text default null,
  p_registration_number text default null,p_document jsonb default null
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  who uuid := kw_community.viewer();
  evidence text := btrim(p_evidence);
  legal_name text := nullif(btrim(p_legal_name),'');
  registration_number text := nullif(btrim(p_registration_number),'');
begin
  if who is null then raise exception 'Unavailable'; end if;
  if p_listing_id is null then raise exception 'Listing unavailable'; end if;
  if evidence is not null and (length(evidence) not between 8 and 500 or evidence !~ '^https://')
    then raise exception 'Invalid evidence URL'; end if;
  if legal_name is not null and length(legal_name) not between 2 and 160
    then raise exception 'Invalid legal name'; end if;
  if registration_number is not null and length(registration_number) not between 2 and 80
    then raise exception 'Invalid registration number'; end if;
  if p_document is not null then
    raise exception 'Verification document uploads are not available';
  end if;
  perform from kw_community.contributor_roles
    where account=who and role in ('landlord','agent') for update;
  if not found then raise exception 'Landlord or agent role required'; end if;
  if exists(select from kw_community.listing_contributor_claims
    where account=who and listing_id=p_listing_id and document_object_key is not null)
    then raise exception 'Verification document cleanup required'; end if;
  if not exists(select from public.cribwise_listings l
    where l.id=p_listing_id and l.published)
    then raise exception 'Listing unavailable'; end if;
  insert into kw_community.listing_contributor_claims(
    account,listing_id,status,evidence_reference,legal_name,registration_number,
    document_name,document_mime,document_size_bytes,document_object_key
  )
    values(who,p_listing_id,'pending',evidence,legal_name,registration_number,
      p_document->>'name',p_document->>'mimeType',(p_document->>'sizeBytes')::integer,
      p_document->>'objectKey')
  on conflict(account,listing_id) do update
    set status='pending',evidence_reference=excluded.evidence_reference,
      authority_status='unverified',authority_reviewed_at=null,authority_reviewer=null,
      legal_name=excluded.legal_name,registration_number=excluded.registration_number,
      document_name=excluded.document_name,document_mime=excluded.document_mime,
      document_size_bytes=excluded.document_size_bytes,document_object_key=excluded.document_object_key,
      reviewed_at=null,reviewer=null,updated_at=clock_timestamp();
  insert into kw_community.contributor_roles(account,role,verification_status,verification_reference)
    values(who,'renter','pending',evidence)
  on conflict(account) do update
    set verification_status='pending',verification_reference=excluded.verification_reference,
      verified_at=null,updated_at=clock_timestamp();
  return public.cribwise_contributor_profile();
end $$;

create function public.cribwise_verified_listing_ids() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(id),'[]')
  from (
    select distinct c.listing_id::text id
    from kw_community.listing_contributor_claims c
    join kw_community.contributor_roles r on r.account=c.account
    join public.cribwise_listings l on l.id=c.listing_id and l.published
    where c.status='verified' and c.authority_status='verified'
      and r.verification_status='verified' and r.role in ('landlord','agent')
    order by id
  ) ids
$$;

revoke all on function public.cribwise_contributor_profile(),public.cribwise_request_contributor_verification(uuid,text,text,text,jsonb),
  public.cribwise_verified_listing_ids() from public,anon,authenticated;
grant execute on function public.cribwise_contributor_profile(),public.cribwise_request_contributor_verification(uuid,text,text,text,jsonb) to authenticated;
grant execute on function public.cribwise_verified_listing_ids() to anon,authenticated;

create function public.cribwise_admin_contributor_verification(
  p_action text,p_ticket text,p_account uuid,p_listing_id uuid
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  claim kw_community.listing_contributor_claims;
begin
  if p_action is null or p_action not in ('queue','approve','reject','revoke','verify_authority','revoke_authority')
    or p_ticket is not null and p_ticket !~ '^[A-Z]{2,8}-[0-9]{1,12}$'
    then raise exception 'Invalid verification action'; end if;
  perform cribwise_admin.authorize('review');
  if p_action='queue' then
    insert into cribwise_admin.events(actor,operation) values(auth.uid(),'contributor_verification.queue');
    return coalesce((
      select jsonb_agg(jsonb_build_object(
        'account',c.account,'listingId',c.listing_id,'role',r.role,
        'status',c.status,'authorityStatus',c.authority_status,'evidenceReference',c.evidence_reference,
        'legalName',c.legal_name,'registrationNumber',c.registration_number,
        'documentName',c.document_name,'documentMime',c.document_mime,
        'documentSizeBytes',c.document_size_bytes,'documentObjectKey',c.document_object_key,
        'updatedAt',c.updated_at
      ) order by c.updated_at)
      from (
        select * from kw_community.listing_contributor_claims
        where status='pending' or status='verified'
        order by updated_at limit 25
      ) c
      left join kw_community.contributor_roles r on r.account=c.account
    ),'[]');
  end if;
  if p_ticket is null or p_account is null or p_listing_id is null
    then raise exception 'Ticket, account and listing are required'; end if;
  perform from kw_community.contributor_roles where account=p_account for update;
  if not found then raise exception 'Contributor unavailable'; end if;
  select * into claim
    from kw_community.listing_contributor_claims
    where account=p_account and listing_id=p_listing_id
    for update;
  if not found then raise exception 'Claim unavailable'; end if;
  if claim.document_object_key is not null
    then raise exception 'Verification document cleanup required'; end if;
  if p_action in ('verify_authority','revoke_authority') then
    if p_action='verify_authority' and (
      claim.status <> 'verified' or claim.authority_status='verified'
      or not exists(select from kw_community.contributor_roles
        where account=p_account and role in ('landlord','agent') and verification_status='verified')
    ) then raise exception 'Verified contributor identity required'; end if;
    if p_action='revoke_authority' and claim.authority_status <> 'verified'
      then raise exception 'Verified authority required'; end if;
    update kw_community.listing_contributor_claims
      set authority_status=case p_action when 'verify_authority' then 'verified' else 'revoked' end,
        authority_reviewed_at=clock_timestamp(),authority_reviewer=auth.uid(),updated_at=clock_timestamp()
      where account=p_account and listing_id=p_listing_id;
    insert into cribwise_admin.events(actor,operation,target,reference,ticket)
      values(auth.uid(),'contributor_verification.'||p_action,p_account,p_listing_id,p_ticket);
    return jsonb_build_object('account',p_account,'listingId',p_listing_id,'authorityStatus',
      case p_action when 'verify_authority' then 'verified' else 'revoked' end);
  end if;
  if (p_action in ('approve','reject') and claim.status <> 'pending')
    or (p_action='revoke' and claim.status <> 'verified')
    then raise exception 'Invalid verification transition'; end if;
  update kw_community.listing_contributor_claims
    set status=case p_action when 'approve' then 'verified' when 'revoke' then 'revoked' else 'rejected' end,
      authority_status='unverified',authority_reviewed_at=null,authority_reviewer=null,
      reviewed_at=clock_timestamp(),reviewer=auth.uid(),updated_at=clock_timestamp()
    where account=p_account and listing_id=p_listing_id;
  update kw_community.contributor_roles
    set verification_status=case
      when p_action='approve' then 'verified'
      when exists(select from kw_community.listing_contributor_claims
        where account=p_account and status='verified') then 'verified'
      when p_action='revoke' then 'revoked'
      else 'rejected' end,
      verified_at=case p_action when 'approve' then clock_timestamp() else null end,
      updated_at=clock_timestamp()
    where account=p_account;
  insert into cribwise_admin.events(actor,operation,target,reference,ticket)
    values(auth.uid(),'contributor_verification.'||p_action,p_account,p_listing_id,p_ticket);
  return jsonb_build_object('account',p_account,'listingId',p_listing_id,'status',
    case p_action when 'approve' then 'verified' when 'revoke' then 'revoked' else 'rejected' end);
end $$;

revoke all on function public.cribwise_admin_contributor_verification(text,text,uuid,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.cribwise_admin_contributor_verification(text,text,uuid,uuid) to authenticated;

create function public.cribwise_admin_contributor_role(
  p_action text,p_ticket text,p_request uuid,p_offset integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  request_row kw_community.contributor_role_requests;
  stored_role text;
begin
  if p_action is null or p_action not in ('queue','approve','reject')
    then raise exception 'Invalid role action'; end if;
  perform cribwise_admin.authorize('review');
  if p_action='queue' then
    if p_offset is null or p_offset < 0 or p_offset > 10000 then raise exception 'Invalid offset'; end if;
    insert into cribwise_admin.events(actor,operation) values(auth.uid(),'contributor_role.queue');
    return coalesce((
      select jsonb_agg(jsonb_build_object('requestId',q.id,'account',q.account,
        'currentRole',q.prior_role,'requestedRole',q.requested_role,'createdAt',q.created_at)
        order by q.created_at,q.id)
      from (select * from kw_community.contributor_role_requests where status='pending'
        order by created_at,id limit 25 offset p_offset) q
    ),'[]'::jsonb);
  end if;
  if p_ticket is null or p_ticket !~ '^[A-Z]{2,8}-[0-9]{1,12}$' or p_request is null
    then raise exception 'Ticket and request are required'; end if;
  select * into request_row from kw_community.contributor_role_requests where id=p_request;
  if not found then raise exception 'Request unavailable'; end if;
  if request_row.account=auth.uid() then raise exception 'Cannot review your own request'; end if;
  select role into stored_role from kw_community.contributor_roles
    where account=request_row.account for update;
  if not found then raise exception 'Contributor unavailable'; end if;
  select * into request_row from kw_community.contributor_role_requests where id=p_request for update;
  if not found or request_row.status <> 'pending' or stored_role <> request_row.prior_role
    then raise exception 'Request changed; refresh'; end if;
  if p_action='approve' then
    update kw_community.listing_contributor_claims
      set status='revoked',authority_status='unverified',authority_reviewed_at=null,
        authority_reviewer=null,reviewed_at=null,reviewer=null,updated_at=clock_timestamp()
      where account=request_row.account;
    update kw_community.contributor_roles
      set role=request_row.requested_role,verification_status='unverified',
        verification_reference=null,verified_at=null,updated_at=clock_timestamp()
      where account=request_row.account;
  end if;
  update kw_community.contributor_role_requests
    set status=case p_action when 'approve' then 'approved' else 'rejected' end,
      reviewer=auth.uid(),reviewed_at=clock_timestamp() where id=p_request;
  insert into cribwise_admin.events(actor,operation,target,reference,ticket)
    values(auth.uid(),'contributor_role.'||p_action,request_row.account,p_request,p_ticket);
  return jsonb_build_object('requestId',p_request,'status',
    case p_action when 'approve' then 'approved' else 'rejected' end);
end $$;
revoke all on function public.cribwise_admin_contributor_role(text,text,uuid,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.cribwise_admin_contributor_role(text,text,uuid,integer) to authenticated;

create function public.cribwise_can_review_contributor_documents() returns boolean
language plpgsql volatile security definer set search_path='' as $$
begin
  perform cribwise_admin.authorize('review');
  return true;
exception when insufficient_privilege then
  return false;
end $$;
revoke all on function public.cribwise_can_review_contributor_documents()
  from public,anon,authenticated,service_role;
grant execute on function public.cribwise_can_review_contributor_documents() to authenticated;

create function public.cribwise_is_community_moderator() returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists(
    select from kw_community.members m where m.account=auth.uid() and m.moderator
  )
$$;
revoke all on function public.cribwise_is_community_moderator()
  from public,anon,authenticated,service_role;
grant execute on function public.cribwise_is_community_moderator() to authenticated;

do $$
declare
  community_read_policy pg_catalog.pg_policies;
begin
  if to_regclass('storage.buckets') is not null then
    if exists(select from storage.buckets where id='contributor-verification')
      then raise exception 'Contributor verification bucket already exists; stop and investigate'; end if;
    if not exists(select from information_schema.columns
      where table_schema='storage' and table_name='buckets' and column_name='versioning_status')
      then raise exception 'Supabase Storage object versioning is required but unavailable'; end if;
    execute $bucket$
      insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types,versioning_status)
      values('contributor-verification','contributor-verification',false,8388608,
        array['application/pdf','image/jpeg','image/png','image/webp','image/avif'],'ENABLED')
    $bucket$;
  end if;
  if to_regclass('storage.objects') is not null then
    select * into community_read_policy from pg_catalog.pg_policies
      where schemaname='storage' and tablename='objects' and policyname='community attachment read';
    if found then
      if community_read_policy.roles <> array['authenticated']::name[]
        or community_read_policy.cmd <> 'SELECT'
        or community_read_policy.permissive <> 'PERMISSIVE'
        or regexp_replace(community_read_policy.qual,'\s+',' ','g') is distinct from
          '((bucket_id = ANY (ARRAY[''community-property-photos''::text, ''community-supporting-documents''::text])) AND ((owner_id = ( SELECT (auth.uid())::text AS uid)) OR (EXISTS ( SELECT FROM kw_community.members m WHERE ((m.account = ( SELECT auth.uid() AS uid)) AND m.moderator)))))'
      then raise exception 'Unexpected community attachment read policy; stop and investigate'; end if;
      execute 'drop policy "community attachment read" on storage.objects';
    end if;
    execute 'create policy "community attachment read" on storage.objects for select to authenticated
      using(bucket_id in (''community-property-photos'',''community-supporting-documents'')
        and (owner_id=(select auth.uid()::text)
          or public.cribwise_is_community_moderator()))';
    if exists(select from pg_catalog.pg_policies
      where schemaname='storage' and tablename='objects' and policyname in (
        'contributor verification insert','contributor verification uploads disabled','contributor verification read'))
      then raise exception 'Contributor verification storage policy already exists; stop and investigate'; end if;
    execute 'create policy "contributor verification uploads disabled" on storage.objects as restrictive
      for insert to public with check(bucket_id <> ''contributor-verification'')';
    execute 'create policy "contributor verification read" on storage.objects for select to authenticated
      using(bucket_id=''contributor-verification''
        and (owner_id=(select auth.uid()::text)
          or public.cribwise_can_review_contributor_documents()))';
  end if;
end $$;

create function kw_community.contributor_documents_block_deletion(p_account uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare
  has_objects boolean := false;
begin
  if exists(select from kw_community.listing_contributor_claims
    where account=p_account and document_object_key is not null)
    then return true; end if;
  if to_regclass('storage.objects') is not null then
    execute 'select exists(select from storage.objects where bucket_id=$1 and owner_id=$2)'
      into has_objects using 'contributor-verification',p_account::text;
  end if;
  return has_objects;
end $$;
revoke all on function kw_community.contributor_documents_block_deletion(uuid)
  from public,anon,authenticated,service_role;

create function kw_community.guard_contributor_document_deletion() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if kw_community.contributor_documents_block_deletion(old.id) then
    raise exception 'Verification document cleanup required before account deletion';
  end if;
  return old;
end $$;
revoke all on function kw_community.guard_contributor_document_deletion()
  from public,anon,authenticated,service_role;
create trigger guard_contributor_document_deletion before delete on auth.users
  for each row execute function kw_community.guard_contributor_document_deletion();

create or replace function private.process_cribwise_account_deletions(p_limit integer default 10)
returns uuid[] language plpgsql security definer set search_path='' as $$
declare
  targets uuid[];
  target uuid;
begin
  if p_limit is null or p_limit not between 1 and 100
    then raise exception 'Invalid deletion batch size'; end if;

  if exists (
    select from private.cribwise_account_deletion_requests
    where status='requested' and requested_at <= statement_timestamp() - interval '24 hours'
      and kw_community.contributor_documents_block_deletion(account)
  ) then
    raise warning 'Account deletion blocked: verification document cleanup required';
  end if;

  select coalesce(array_agg(r.account order by r.requested_at,r.account),array[]::uuid[])
    into targets
  from (
    select account,requested_at
    from private.cribwise_account_deletion_requests
    where status='requested' and requested_at <= statement_timestamp() - interval '24 hours'
      and not kw_community.contributor_documents_block_deletion(account)
    order by requested_at,account
    limit p_limit
    for update skip locked
  ) r;

  update private.cribwise_account_deletion_requests set status='processing'
    where account=any(targets) and status='requested';
  foreach target in array targets loop
    delete from auth.users where id=target;
  end loop;
  return targets;
end $$;

alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v104;
alter function public.cribwise_community_read_v104(jsonb) set schema kw_community;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  result jsonb := kw_community.cribwise_community_read_v104(p_query);
begin
  if jsonb_typeof(result->'items')='array' then
    select jsonb_set(result,'{items}',coalesce(jsonb_agg(
      j.item||jsonb_build_object(
        'contributorRole',coalesce((select r.role from kw_community.entries e
          join kw_community.contributor_roles r on r.account=e.author
          where e.id=(j.item->>'id')::uuid),'renter'),
        'contributorVerified',coalesce((select r.verification_status='verified'
          from kw_community.entries e
          join kw_community.contributor_roles r on r.account=e.author
          where e.id=(j.item->>'id')::uuid),false))
      order by j.pos),'[]'))
    into result
    from jsonb_array_elements(result->'items') with ordinality j(item,pos);
  end if;
  return result;
end $$;

revoke all on function public.cribwise_community_read(jsonb) from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;

commit;
