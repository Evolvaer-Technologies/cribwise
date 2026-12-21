begin;
create schema cribwise_partners;
revoke all on schema cribwise_partners from public,anon,authenticated,service_role;

-- Registration and review belong to trusted operators. No self-approval API.
create table cribwise_partners.partners(
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(btrim(name)) between 1 and 100),
 host text unique not null check(length(host)<=253 and host ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,63}$'),
 status text not null default 'pending' check(status in ('pending','approved','suspended')),
 review_reference text check(length(btrim(review_reference)) between 1 and 120),
 review_expires timestamptz,
 registered_at timestamptz not null default clock_timestamp(),
 check(status<>'approved' or (review_reference is not null and review_expires is not null))
);
create table cribwise_partners.offers(
 id uuid primary key default gen_random_uuid(),
 partner_id uuid not null references cribwise_partners.partners,
 service text not null check(service in ('removals','storage','cleaning')),
 version integer not null check(version>0),
 unique(partner_id,service,version),
 title text not null check(length(btrim(title)) between 1 and 100),
 path text not null check(length(path)<=200 and path ~ '^/[a-zA-Z0-9_/-]*$' and path not like '%//%'),
 contexts text[] not null check(cardinality(contexts) between 1 and 2 and contexts<@array['housing','moving']),
 starts_at timestamptz not null,
 ends_at timestamptz not null check(ends_at>starts_at),
 commission_pence integer not null check(commission_pence between 1 and 1000000),
 review_reference text not null check(length(btrim(review_reference)) between 1 and 120),
 withdrawn_at timestamptz,
 check(service<>'cleaning' or contexts=array['moving'])
);
create function cribwise_partners.protect_catalogue() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='partners' then
   if (old.host,old.name) is distinct from (new.host,new.name) then raise exception 'Register a new partner'; end if;
 elsif (to_jsonb(old)-'withdrawn_at')<>(to_jsonb(new)-'withdrawn_at')
   or old.withdrawn_at is not null or new.withdrawn_at is null then
   raise exception 'Publish a new offer version';
 end if;
 return new;
end $$;
revoke all on function cribwise_partners.protect_catalogue() from public;
create trigger stable_partner before update on cribwise_partners.partners
 for each row execute function cribwise_partners.protect_catalogue();
create trigger immutable_offer before update on cribwise_partners.offers
 for each row execute function cribwise_partners.protect_catalogue();

alter table cribwise_partners.partners enable row level security;
alter table cribwise_partners.offers enable row level security;
revoke all on all tables in schema cribwise_partners from public,anon,authenticated,service_role;

create function cribwise_partners.eligible(ctx text)
returns table(offer_id uuid,partner text,host text,path text,service text,title text,version integer)
language sql stable set search_path='' as $$
 select o.id,p.name,p.host,o.path,o.service,o.title,o.version
 from cribwise_partners.offers o join cribwise_partners.partners p on p.id=o.partner_id
 where auth.uid() is not null and coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false')='false'
   and p.status='approved' and p.review_expires>now()
   and ctx=any(o.contexts) and o.starts_at<=now() and o.ends_at>now() and o.withdrawn_at is null
   and not exists(select from cribwise_partners.offers newer where newer.partner_id=o.partner_id
      and newer.service=o.service and newer.version>o.version and newer.starts_at<=now())
$$;
revoke all on function cribwise_partners.eligible(text) from public;

create function public.list_cribwise_partner_services(p_context text)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',offer_id,'partner',partner,'host',host,'title',title,
    'service',service,'version',version,'disclosure','affiliate-v1')
    order by service,partner,offer_id),'[]') from cribwise_partners.eligible(p_context)
$$;
revoke all on function public.list_cribwise_partner_services(text) from public,anon,service_role;
grant execute on function public.list_cribwise_partner_services(text) to authenticated;
commit;
