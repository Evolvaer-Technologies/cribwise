begin;
create table cribwise_partners.feedback(
 offer_id uuid references cribwise_partners.offers,
 account_id uuid references auth.users on delete cascade,
 relevant boolean not null,
 satisfaction integer check(satisfaction between 1 and 5),
 perceived_conflict boolean not null,
 reported_at timestamptz not null default clock_timestamp(),
 primary key(offer_id,account_id)
);
alter table cribwise_partners.feedback enable row level security;
revoke all on cribwise_partners.feedback from public,anon,authenticated,service_role;

create function public.cribwise_partner_feedback(p_offer uuid,p_context text,p_relevant boolean,
 p_conflict boolean,p_rating integer default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_relevant is null or p_conflict is null or not exists(
   select from cribwise_partners.eligible(p_context) where offer_id=p_offer)
   then raise exception 'Offer unavailable'; end if;
 insert into cribwise_partners.feedback values(p_offer,auth.uid(),p_relevant,p_rating,p_conflict,clock_timestamp())
 on conflict(offer_id,account_id) do update set relevant=excluded.relevant,satisfaction=excluded.satisfaction,
   perceived_conflict=excluded.perceived_conflict,reported_at=excluded.reported_at;
end $$;

create function public.clear_cribwise_partner_feedback()
returns void language sql security definer set search_path='' as $$
 delete from cribwise_partners.feedback where account_id=auth.uid()
$$;

create function public.purge_cribwise_partner_data()
returns void language sql security definer set search_path='' as $$
 delete from cribwise_partners.permissions where expires_at<=clock_timestamp();
 delete from cribwise_partners.feedback where reported_at<=clock_timestamp()-interval '90 days'
$$;
revoke all on function public.cribwise_partner_feedback(uuid,text,boolean,boolean,integer),
 public.clear_cribwise_partner_feedback(),public.purge_cribwise_partner_data() from public,anon,authenticated,service_role;
grant execute on function public.cribwise_partner_feedback(uuid,text,boolean,boolean,integer),
 public.clear_cribwise_partner_feedback() to authenticated;
grant execute on function public.purge_cribwise_partner_data() to service_role;
commit;
