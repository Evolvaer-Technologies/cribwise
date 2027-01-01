begin;

create table public.cribwise_pulse_seen (
  account_id uuid not null references auth.users(id) on delete cascade,
  property_key uuid not null,
  status_id uuid not null references public.cribwise_property_statuses(id) on delete cascade,
  viewed_at timestamptz not null default clock_timestamp(),
  primary key(account_id,status_id)
);
create index cribwise_pulse_seen_account on public.cribwise_pulse_seen(account_id,viewed_at desc);

alter table public.cribwise_pulse_seen enable row level security;
revoke all on public.cribwise_pulse_seen from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.cribwise_pulse_seen to authenticated;
create policy pulse_seen_owner on public.cribwise_pulse_seen
  for all to authenticated
  using(account_id=(select auth.uid()))
  with check(account_id=(select auth.uid()));

create table public.cribwise_pulse_feedback (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  property_key uuid not null,
  status_id uuid references public.cribwise_property_statuses(id) on delete set null,
  reason text not null check(reason in (
    'too_expensive','wrong_location','insufficient_bedrooms','wrong_property_type',
    'unsuitable_availability','already_seen','not_interested_update','not_interested_property','misleading'
  )),
  created_at timestamptz not null default clock_timestamp()
);
create index cribwise_pulse_feedback_account on public.cribwise_pulse_feedback(account_id,created_at desc);

alter table public.cribwise_pulse_feedback enable row level security;
revoke all on public.cribwise_pulse_feedback from public,anon,authenticated,service_role;
grant select,insert on public.cribwise_pulse_feedback to authenticated;
create policy pulse_feedback_owner on public.cribwise_pulse_feedback
  for all to authenticated
  using(account_id=(select auth.uid()))
  with check(account_id=(select auth.uid()));

create schema if not exists kw_matching;
revoke all on schema kw_matching from public;

create table kw_matching.ranking_versions (
  id uuid primary key default gen_random_uuid(),
  version text not null unique,
  active boolean not null default false,
  configuration jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  check(jsonb_typeof(configuration)='object')
);
create unique index kw_matching_one_active_ranking
  on kw_matching.ranking_versions(active) where active;
insert into kw_matching.ranking_versions(version,active,configuration)
values('deterministic-v1',true,jsonb_build_object(
  'strictLocation', true,
  'strictBudget', true,
  'strictBedrooms', true,
  'unknownRequiredAttributesUnmatched', false,
  'seenBoost', false,
  'publisherDiversity', true
));

create function public.list_cribwise_housing_intents()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id',i.id,'profileId',i.profile_id,'groupId',i.group_id,'name',i.name,
      'state',i.state,'step',i.step,'goal',i.goal,'urgency',i.urgency,
      'moveIn',i.move_in,'reviewDate',i.review_date,'notifications',i.notifications,
      'location',i.location,'budget',i.budget,'requirements',i.requirements,'version',i.version
    ) order by i.updated_at desc
  ),'[]'::jsonb)
  from public.cribwise_housing_intents i
  where i.account_id=auth.uid()
     or (i.group_id is not null and i.group_id in (select private.cribwise_member_group_ids()));
$$;

revoke all on function public.list_cribwise_housing_intents() from public,anon;
grant execute on function public.list_cribwise_housing_intents() to authenticated;

create function public.mark_cribwise_pulse_seen(p_property_key uuid,p_status_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  insert into public.cribwise_pulse_seen(account_id,property_key,status_id)
  values(auth.uid(),p_property_key,p_status_id)
  on conflict(account_id,status_id) do update set property_key=excluded.property_key,viewed_at=clock_timestamp();
end $$;

create function public.save_cribwise_pulse_feedback(
  p_property_key uuid,p_status_id uuid,p_reason text
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  target_status uuid:=p_status_id;
  feedback_id uuid;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_property_key is null or p_reason not in (
    'too_expensive','wrong_location','insufficient_bedrooms','wrong_property_type',
    'unsuitable_availability','already_seen','not_interested_update','not_interested_property','misleading'
  ) then raise exception 'Invalid Pulse feedback'; end if;
  if target_status is not null and not exists(
    select 1 from public.cribwise_property_statuses s where s.id=target_status
  ) then target_status:=null; end if;
  insert into public.cribwise_pulse_feedback(account_id,property_key,status_id,reason)
  values(who,p_property_key,target_status,p_reason)
  returning id into feedback_id;
  return feedback_id;
end $$;

revoke all on function public.mark_cribwise_pulse_seen(uuid,uuid),
  public.save_cribwise_pulse_feedback(uuid,uuid,text) from public,anon;
grant execute on function public.mark_cribwise_pulse_seen(uuid,uuid),
  public.save_cribwise_pulse_feedback(uuid,uuid,text) to authenticated;

drop function if exists public.cribwise_pulse_discovery(uuid,text,uuid,integer);

create function public.cribwise_pulse_discovery(
  p_intention_id uuid default null,
  p_filter text default 'for-you',
  p_cursor uuid default null,
  p_limit integer default 12,
  p_saved_ids text[] default '{}'::text[]
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  ranking text;
  result jsonb;
begin
  if p_filter not in ('for-you','saved','price','availability','viewing') then
    raise exception 'Invalid Pulse filter';
  end if;
  if p_limit not between 1 and 50 then raise exception 'Invalid Pulse limit'; end if;
  select version into ranking from kw_matching.ranking_versions where active=true;
  ranking:=coalesce(ranking,'deterministic-v1');

  with active_intents as (
    select i.*
    from public.cribwise_housing_intents i
    where i.state='active'
      and (who is null or i.account_id=who)
      and (p_intention_id is null or i.id=p_intention_id)
  ),
  candidates as (
    select l.*,
      coalesce(
        (select ro.property_id from public.cribwise_rental_offers ro
         where ro.listing_id=l.id and ro.valid_until is null
         order by ro.created_at desc limit 1),
        s.property_id
      ) as canonical_property_id,
      s.id as status_id,
      s.category,s.detail,s.caption,s.tags,s.published_at,s.expires_at,s.publisher_account,
      r.role as publisher_role,r.verification_status as publisher_verification,
      exists(select 1 from public.cribwise_pulse_seen ps
             where ps.account_id=who and ps.status_id=s.id) as seen
    from public.cribwise_listings l
    join public.cribwise_property_statuses s
      on s.listing_id=l.id
    left join public.cribwise_rental_offers ro on ro.listing_id=l.id
    left join kw_community.listing_contributor_claims c
      on c.listing_id=l.id and c.status='verified' and c.authority_status='verified'
    left join kw_community.contributor_roles r
      on r.account=c.account
    where l.published
      and s.state='published'
      and s.published_at is not null
      and s.expires_at>clock_timestamp()
      and r.role in ('landlord','agent')
      and r.verification_status='verified'
      and (p_filter<>'price' or s.category='Price reduction')
      and (p_filter<>'availability' or s.category in ('New availability','Future availability'))
      and (p_filter<>'viewing' or s.category='Viewing opportunity')
      and (p_filter<>'saved' or exists(
        select 1 from public.cribwise_library lib
        where lib.user_id=who and lib.kind='house'
          and lib.item_id=l.id::text
      ) or l.id::text=any(p_saved_ids))
  ),
  grouped as (
    select c.id as listing_id,
      (array_agg(c.canonical_property_id order by c.published_at desc))[1] as property_id,
      jsonb_agg(jsonb_build_object(
        'id',c.status_id,'listingId',c.id,'propertyId',c.canonical_property_id,
        'state','active','category',c.category,'detail',c.detail,'caption',c.caption,'tags',c.tags,
        'publishedAt',c.published_at,'expiresAt',c.expires_at,
        'publisher',jsonb_build_object(
          'id',coalesce(c.publisher_account::text,'unknown'),
          'label','Verified professional',
          'role',c.publisher_role,
          'verification',c.publisher_verification
        ),
        'media','[]'::jsonb,'synthetic',false
      ) order by c.published_at desc) as statuses,
      max(c.published_at) as updated_at,
      bool_or(c.seen) as seen
    from candidates c
    group by c.id
  ),
  matched as (
    select g.*,
      ai.id as intention_id,
      ai.name as intention_name,
      l.area,
      l.rent,
      l.beds,
      l.garden,
      ai.location,
      ai.budget,
      ai.requirements,
      (
        ai.location->>'primary' is null
        or btrim(ai.location->>'primary')=''
        or l.area ilike '%'||btrim(ai.location->>'primary')||'%'
        or exists(select 1 from jsonb_array_elements_text(coalesce(ai.location->'alternatives','[]')) alt
                  where l.area ilike '%'||btrim(alt)||'%')
      ) as location_match,
      (
        ai.budget->>'rentMinor' is null
        or (ai.budget->>'limit')='Flexible'
        or l.rent*433.3 <= ((ai.budget->>'rentMinor')::numeric)
      ) as budget_match,
      (
        ai.requirements->'bedrooms' is null
        or ai.requirements->'bedrooms'->>'priority'='Preferred'
        or l.beds>=((ai.requirements->'bedrooms'->>'value')::integer)
      ) as bedroom_match,
      (
        ai.requirements->'garden' is null
        or ai.requirements->'garden'->>'priority'='Preferred'
        or (ai.requirements->'garden'->>'value'='Yes' and l.garden)
        or (ai.requirements->'garden'->>'value'='No' and not l.garden)
      ) as garden_match
    from grouped g
    join public.cribwise_listings l on l.id=g.listing_id
    left join lateral (
      select ai.* from active_intents ai
      where ai.state='active'
      order by ai.updated_at desc
      limit 1
    ) ai on true
  ),
  eligible as (
    select m.*,
      case when m.intention_id is null then
        jsonb_build_object(
          'intentionId',null,'intentionName',null,
          'matched',jsonb_build_array('Public discovery'),
          'preferred','[]'::jsonb,'unmatched','[]'::jsonb,
          'unknown','["Housing intention not selected"]'::jsonb,
          'budget','unknown','location','unknown','availability','suitable','commute','unknown'
        )
      else jsonb_build_object(
        'intentionId',m.intention_id,'intentionName',coalesce(m.intention_name,'Housing intention'),
        'matched',jsonb_strip_nulls(jsonb_build_array(
          case when m.location_match then 'Location' end,
          case when m.budget_match then 'Budget' end,
          case when m.bedroom_match then 'Bedrooms' end
        )),
        'preferred','[]'::jsonb,
        'unmatched',jsonb_strip_nulls(jsonb_build_array(
          case when not m.location_match then 'Location' end,
          case when not m.budget_match then 'Budget' end,
          case when not m.bedroom_match then 'Bedrooms' end,
          case when not m.garden_match then 'Garden' end
        )),
        'unknown',jsonb_build_array(
          'Property type','Furnished','Parking','Bills','Pets','Step-free access'
        ),
        'budget',case when m.budget_match then 'suitable' else 'over' end,
        'location',case when m.location_match then 'suitable' else 'unmatched' end,
        'availability','suitable',
        'commute',case when btrim(coalesce(m.location->>'destination',''))='' then 'unavailable' else 'unknown' end
      )
      end as explanation
    from matched m
    where m.intention_id is null
       or (m.location_match and m.budget_match and m.bedroom_match and m.garden_match)
  ),
  paged as (
    select e.* from eligible e
    where p_cursor is null or e.listing_id>p_cursor
    order by e.seen asc, e.updated_at desc, e.listing_id
    limit p_limit+1
  )
  select jsonb_build_object(
    'items',coalesce(jsonb_agg(
      jsonb_build_object(
        'propertyKey',p.listing_id,'propertyId',p.property_id,'listingId',p.listing_id,
        'statuses',p.statuses,'explanation',p.explanation,'unseen',case when p.seen then 0 else jsonb_array_length(p.statuses) end,
        'updatedAt',p.updated_at
      ) order by p.seen asc,p.updated_at desc,p.listing_id
    ) filter(where row_number()<=(p_limit)), '[]'::jsonb),
    'nextCursor',(
      select (array_agg(p.listing_id::text order by p.updated_at desc,p.listing_id))[p_limit+1]
      from paged p
    ),
    'explanation',jsonb_build_object('version',ranking,'mode','deterministic')
  )
  into result
  from paged p
  cross join lateral (select row_number() over() as row_number) n;

  return result;
end $$;

revoke all on function public.cribwise_pulse_discovery(uuid,text,uuid,integer,text[]) from public,anon;
grant execute on function public.cribwise_pulse_discovery(uuid,text,uuid,integer,text[]) to anon,authenticated;

commit;
