begin;

-- KW-805: attachment metadata only. Storage objects live in private buckets.
-- Original documents are never projected into public Passport or intelligence views.
create table kw_community.attachments (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references kw_community.entries on delete cascade,
  kind text not null check(kind in ('property_photo','supporting_document','utility_bill','contract','other')),
  bucket text not null check(bucket in ('community-property-photos','community-supporting-documents')),
  object_key text not null check(length(object_key) between 1 and 500),
  mime_type text not null check(mime_type in (
    'image/jpeg','image/png','image/webp','image/avif','application/pdf')),
  size_bytes integer not null check(size_bytes between 1 and 8388608),
  visibility text not null default 'private'
    check(visibility in ('private','group','public','withdrawn')),
  review_state text not null default 'pending'
    check(review_state in ('pending','reviewed','pii_detected','rejected','withdrawn')),
  metadata_removed boolean not null default false,
  uploaded_by uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  withdrawn_at timestamptz,
  unique(entry_id,object_key)
);
create index community_attachment_entry on kw_community.attachments(entry_id,created_at desc);
revoke all on kw_community.attachments from public,anon,authenticated;
alter table kw_community.attachments enable row level security;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
      values
        ('community-property-photos','community-property-photos',false,8388608,
          array['image/jpeg','image/png','image/webp','image/avif']),
        ('community-supporting-documents','community-supporting-documents',false,8388608,
          array['application/pdf','image/jpeg','image/png','image/webp','image/avif'])
      on conflict(id) do update set
        public=false,file_size_limit=8388608,
        allowed_mime_types=excluded.allowed_mime_types;
  end if;
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "community attachment insert" on storage.objects';
    execute 'create policy "community attachment insert" on storage.objects for insert to authenticated
      with check(bucket_id in (''community-property-photos'',''community-supporting-documents'')
        and owner_id=(select auth.uid()::text))';
    execute 'drop policy if exists "community attachment read" on storage.objects';
    execute 'create policy "community attachment read" on storage.objects for select to authenticated
      using(bucket_id in (''community-property-photos'',''community-supporting-documents'')
        and (owner_id=(select auth.uid()::text)
          or exists(select from kw_community.members m where m.account=(select auth.uid()) and m.moderator)))';
    execute 'drop policy if exists "community attachment delete" on storage.objects';
    execute 'create policy "community attachment delete" on storage.objects for delete to authenticated
      using(bucket_id in (''community-property-photos'',''community-supporting-documents'')
        and owner_id=(select auth.uid()::text))';
  end if;
end $$;

-- KW-806: abuse and anonymity controls remain independent of public display aliases.
create table kw_community.abuse_controls (
  account uuid primary key references auth.users on delete cascade,
  public_identity_visible boolean not null default true,
  posting_blocked_until timestamptz,
  reporting_restricted_until timestamptz,
  strike_count integer not null default 0 check(strike_count between 0 and 100),
  updated_at timestamptz not null default clock_timestamp()
);
create table kw_community.identity_audit (
  account uuid not null references auth.users on delete cascade,
  action text not null check(action in ('public_identity_hidden','public_identity_shown','posting_blocked','posting_unblocked')),
  actor uuid references auth.users on delete set null,
  reason text check(length(btrim(reason)) between 1 and 500),
  created_at timestamptz not null default clock_timestamp(),
  primary key(account,created_at)
);
revoke all on kw_community.abuse_controls,kw_community.identity_audit from public,anon,authenticated;
alter table kw_community.abuse_controls enable row level security;
alter table kw_community.identity_audit enable row level security;

-- KW-807: reports, review, appeals and corrections use a durable audit trail.
create table kw_community.reports (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references kw_community.entries on delete cascade,
  reporter uuid not null references auth.users on delete cascade,
  category text not null check(category in (
    'harassment','personal_information','discrimination','fabricated_observation',
    'spam','defamatory_allegation','other')),
  reason text not null check(length(btrim(reason)) between 1 and 600),
  status text not null default 'pending'
    check(status in ('pending','reviewing','actioned','dismissed','appealed')),
  assigned_moderator uuid references auth.users on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz,
  resolution text check(length(btrim(resolution)) between 1 and 600),
  unique(entry_id,reporter)
);
create table kw_community.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references kw_community.entries on delete cascade,
  report_id uuid references kw_community.reports on delete set null,
  moderator uuid not null references auth.users,
  action text not null check(action in (
    'hide','restore','remove','reject_intelligence','correct','dismiss',
    'withdraw_attachment','block_identity','lift_block')),
  rationale text not null check(length(btrim(rationale)) between 1 and 600),
  revision integer not null check(revision>0),
  created_at timestamptz not null default clock_timestamp()
);
create table kw_community.appeals (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references kw_community.reports on delete cascade,
  appellant uuid not null references auth.users on delete cascade,
  reason text not null check(length(btrim(reason)) between 1 and 600),
  status text not null default 'pending'
    check(status in ('pending','accepted','rejected')),
  reviewer uuid references auth.users on delete set null,
  reviewed_at timestamptz,
  decision text check(length(btrim(decision)) between 1 and 600),
  created_at timestamptz not null default clock_timestamp(),
  unique(report_id,appellant)
);
create index community_report_queue on kw_community.reports(status,created_at);
create index community_moderation_entry on kw_community.moderation_actions(entry_id,created_at desc);
revoke all on kw_community.reports,kw_community.moderation_actions,kw_community.appeals
  from public,anon,authenticated;
alter table kw_community.reports enable row level security;
alter table kw_community.moderation_actions enable row level security;
alter table kw_community.appeals enable row level security;

-- KW-808: explicit, separate publication and intelligence permissions.
create table kw_community.processing_permissions (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references kw_community.entries on delete cascade,
  account uuid not null references auth.users on delete cascade,
  publish_permission boolean not null default false,
  intelligence_permission boolean not null default false,
  purpose text not null check(purpose in ('community_publication','property_intelligence','moderation','correction')),
  policy_version text not null check(policy_version ~ '^[a-zA-Z0-9._-]{1,64}$'),
  granted_at timestamptz not null default clock_timestamp(),
  withdrawn_at timestamptz,
  correction text check(length(btrim(correction)) between 1 and 600),
  unique(entry_id,account,purpose,policy_version)
);
create index community_permission_active
  on kw_community.processing_permissions(entry_id,account,purpose)
  where withdrawn_at is null;
revoke all on kw_community.processing_permissions from public,anon,authenticated;
alter table kw_community.processing_permissions enable row level security;

alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v15;
alter function public.cribwise_community_read_v15(jsonb) set schema kw_community;
alter function public.cribwise_community_write(jsonb) rename to cribwise_community_write_v15;
alter function public.cribwise_community_write_v15(jsonb) set schema kw_community;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  result jsonb;
  who uuid := kw_community.viewer();
begin
  if p_query->>'tab'='Reports' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at,r.id),'[]')
      from kw_community.reports r where r.status in ('pending','reviewing','appealed'));
  end if;
  result:=kw_community.cribwise_community_read_v15(p_query);
  if jsonb_typeof(result->'items')='array' then
    select jsonb_set(result,'{items}',coalesce(jsonb_agg(
      j.item||jsonb_build_object('attachments',
        coalesce((select jsonb_agg(jsonb_build_object(
          'id',a.id,'kind',a.kind,'mimeType',a.mime_type,'sizeBytes',a.size_bytes,
          'visibility',a.visibility,'reviewState',a.review_state)
          order by a.created_at)
          from kw_community.attachments a
          where a.entry_id=(j.item->>'id')::uuid
            and a.withdrawn_at is null
            and ((j.item->>'mine')::boolean or a.visibility='public')),'[]'))
      order by j.pos),'[]'))
    into result
    from jsonb_array_elements(result->'items') with ordinality j(item,pos);
  end if;
  return result;
end $$;

create or replace function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  op text := p_action->>'op';
  who uuid := kw_community.viewer();
  eid uuid;
  entry kw_community.entries;
  report kw_community.reports;
  control kw_community.abuse_controls;
  attachment kw_community.attachments;
  category text;
begin
  if op='report' then
    if who is null then raise exception 'Unavailable'; end if;
    select * into entry from kw_community.entries where id=(p_action->>'id')::uuid;
    category:=p_action->>'category';
    if not found or category not in ('harassment','personal_information','discrimination',
      'fabricated_observation','spam','defamatory_allegation','other')
      or length(btrim(p_action->>'reason')) not between 1 and 600
      then raise exception 'Invalid report'; end if;
    insert into kw_community.reports(entry_id,reporter,category,reason)
      values(entry.id,who,category,btrim(p_action->>'reason'))
      on conflict(entry_id,reporter) do update set
        category=excluded.category,reason=excluded.reason,status='pending',
        resolved_at=null,resolution=null;
    return entry.id;
  elsif op='appeal' then
    if who is null then raise exception 'Unavailable'; end if;
    select * into report from kw_community.reports where id=(p_action->>'reportId')::uuid;
    if not found or not exists(select from kw_community.entries e
      where e.id=report.entry_id and e.author=who)
      or length(btrim(p_action->>'reason')) not between 1 and 600
      then raise exception 'Unavailable'; end if;
    insert into kw_community.appeals(report_id,appellant,reason)
      values(report.id,who,btrim(p_action->>'reason'));
    update kw_community.reports set status='appealed' where id=report.id;
    return report.entry_id;
  elsif op='attachment' then
    if who is null then raise exception 'Unavailable'; end if;
    select * into entry from kw_community.entries
      where id=(p_action->>'entryId')::uuid and author=who for update;
    if not found or (p_action->>'bucket') not in ('community-property-photos','community-supporting-documents')
      or (p_action->>'mimeType') not in ('image/jpeg','image/png','image/webp','image/avif','application/pdf')
      or (p_action->>'sizeBytes')::int not between 1 and 8388608
      or length(p_action->>'objectKey') not between 1 and 500
      then raise exception 'Invalid attachment'; end if;
    insert into kw_community.attachments(
      entry_id,kind,bucket,object_key,mime_type,size_bytes,visibility,metadata_removed,uploaded_by)
      values(entry.id,
        p_action->>'kind',
        p_action->>'bucket',p_action->>'objectKey',p_action->>'mimeType',
        (p_action->>'sizeBytes')::int,
        case when (p_action->>'kind') in ('utility_bill','contract','supporting_document') then 'private'
          else coalesce(p_action->>'visibility','private') end,
        coalesce((p_action->>'metadataRemoved')::boolean,false),who)
      on conflict(entry_id,object_key) do update set
        kind=excluded.kind,bucket=excluded.bucket,mime_type=excluded.mime_type,
        size_bytes=excluded.size_bytes,visibility=excluded.visibility,
        metadata_removed=excluded.metadata_removed,withdrawn_at=null;
    select * into attachment from kw_community.attachments
      where entry_id=entry.id and object_key=p_action->>'objectKey';
    return entry.id;
  elsif op='permission' then
    if who is null then raise exception 'Unavailable'; end if;
    select * into entry from kw_community.entries
      where id=(p_action->>'entryId')::uuid and author=who;
    if not found or (p_action->>'purpose') not in ('community_publication','property_intelligence','moderation','correction')
      or length(p_action->>'policyVersion') not between 1 and 64
      then raise exception 'Unavailable'; end if;
    insert into kw_community.processing_permissions(
      entry_id,account,publish_permission,intelligence_permission,purpose,policy_version)
      values(entry.id,who,
        coalesce((p_action->>'publish')::boolean,false),
        coalesce((p_action->>'intelligence')::boolean,false),
        p_action->>'purpose',p_action->>'policyVersion')
      on conflict(entry_id,account,purpose,policy_version) do update set
        publish_permission=excluded.publish_permission,
        intelligence_permission=excluded.intelligence_permission,
        withdrawn_at=null,
        granted_at=clock_timestamp();
    return entry.id;
  elsif op='withdraw_permission' or op='delete_permission' then
    if who is null then raise exception 'Unavailable'; end if;
    update kw_community.processing_permissions set
      withdrawn_at=coalesce(withdrawn_at,clock_timestamp()),
      publish_permission=false,intelligence_permission=false,
      correction=coalesce(p_action->>'correction',correction)
      where entry_id=(p_action->>'entryId')::uuid and account=who and withdrawn_at is null;
    if not found then raise exception 'Unavailable'; end if;
    update kw_community.structured_observations set status='withdrawn',updated_at=clock_timestamp()
      where entry_id=(p_action->>'entryId')::uuid;
    eid:=(p_action->>'entryId')::uuid;
    return eid;
  elsif op='hide_identity' or op='show_identity' then
    if who is null then raise exception 'Unavailable'; end if;
    insert into kw_community.abuse_controls(account,public_identity_visible)
      values(who,op='show_identity')
      on conflict(account) do update set
        public_identity_visible=excluded.public_identity_visible,
        updated_at=clock_timestamp();
    insert into kw_community.identity_audit(account,action,actor,reason)
      values(who,
        case op when 'hide_identity' then 'public_identity_hidden' else 'public_identity_shown' end,
        who,p_action->>'reason');
    return gen_random_uuid();
  elsif op='moderate' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      or p_action->>'action' not in ('hide','restore','remove','reject_intelligence','correct',
        'withdraw_attachment','block_identity','lift_block','dismiss')
      or length(btrim(p_action->>'rationale')) not between 1 and 600
      then raise exception 'Unavailable'; end if;
    eid:=(p_action->>'entryId')::uuid;
    select * into entry from kw_community.entries where id=eid;
    if not found then raise exception 'Unavailable'; end if;
    insert into kw_community.moderation_actions(entry_id,report_id,moderator,action,rationale,revision)
      values(eid,(p_action->>'reportId')::uuid,who,p_action->>'action',
        btrim(p_action->>'rationale'),entry.revision);
    if p_action->>'action' in ('hide','remove') then
      eid:=kw_community.cribwise_community_write_v15(jsonb_build_object(
        'op',p_action->>'action','id',eid,'revision',entry.revision,'groupId',entry.group_id,
        'expectedUser',who));
    elsif p_action->>'action'='restore' then
      eid:=kw_community.cribwise_community_write_v15(jsonb_build_object(
        'op','restore','id',eid,'revision',entry.revision,'groupId',entry.group_id,'expectedUser',who));
    elsif p_action->>'action'='reject_intelligence' then
      update kw_community.structured_observations set status='rejected',updated_at=clock_timestamp()
        where entry_id=eid;
    elsif p_action->>'action'='withdraw_attachment' then
      update kw_community.attachments set review_state='withdrawn',visibility='withdrawn',
        withdrawn_at=clock_timestamp() where entry_id=eid;
    elsif p_action->>'action'='block_identity' then
      insert into kw_community.abuse_controls(account,public_identity_visible,posting_blocked_until,strike_count)
        values(entry.author,false,coalesce((p_action->>'blockedUntil')::timestamptz,clock_timestamp()+interval '7 days'),1)
        on conflict(account) do update set public_identity_visible=false,
          posting_blocked_until=greatest(coalesce(abuse_controls.posting_blocked_until,clock_timestamp()),
            excluded.posting_blocked_until),strike_count=abuse_controls.strike_count+1,
          updated_at=clock_timestamp();
    end if;
    if p_action->>'reportId' is not null then
      update kw_community.reports set status='actioned',assigned_moderator=who,
        resolved_at=clock_timestamp(),resolution=p_action->>'rationale'
        where id=(p_action->>'reportId')::uuid;
    end if;
    return eid;
  else
    if op='create' and who is not null then
      select * into control from kw_community.abuse_controls where account=who;
      if found and (control.posting_blocked_until is not null and control.posting_blocked_until>clock_timestamp())
        then raise exception 'Posting unavailable'; end if;
    end if;
    eid:=kw_community.cribwise_community_write_v15(p_action);
    if op='create' and p_action->>'policyVersion' is not null then
      insert into kw_community.processing_permissions(
        entry_id,account,publish_permission,intelligence_permission,purpose,policy_version)
      values(eid,who,
        coalesce((p_action->>'publish')::boolean,true),
        coalesce((p_action->>'intelligence')::boolean,false),
        coalesce(p_action->>'purpose','community_publication'),
        p_action->>'policyVersion');
    end if;
  end if;
  return eid;
end $$;

revoke all on function public.cribwise_community_read(jsonb),public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;
commit;
