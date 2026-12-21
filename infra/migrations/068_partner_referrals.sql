begin;
create table cribwise_partners.referrals(
 id uuid primary key default gen_random_uuid(),
 offer_id uuid not null references cribwise_partners.offers,
 context text not null check(context in ('housing','moving')),
 disclosure text not null check(disclosure='affiliate-v1'),
 created_at timestamptz not null default clock_timestamp(),
 withdrawn_at timestamptz
);
-- The short-lived account link is separate from accounting history.
create table cribwise_partners.permissions(
 referral_id uuid primary key references cribwise_partners.referrals,
 account_id uuid not null references auth.users on delete cascade,
 digest text not null unique,
 expires_at timestamptz not null
);
create index partner_permissions_owner on cribwise_partners.permissions(account_id,expires_at);
alter table cribwise_partners.referrals enable row level security;
alter table cribwise_partners.permissions enable row level security;
revoke all on cribwise_partners.referrals,cribwise_partners.permissions from public,anon,authenticated,service_role;

create function public.open_cribwise_partner_service(p_offer uuid,p_context text,p_disclosure text,p_consent boolean)
returns text language plpgsql security definer set search_path='' as $$
declare
 destination text;
 code text;
 rid uuid;
begin
 if p_disclosure is distinct from 'affiliate-v1' or p_consent is null
   then raise exception 'Disclosure required'; end if;
 select 'https://'||e.host||e.path into destination from cribwise_partners.eligible(p_context) e
   where e.offer_id=p_offer;
 if not found then raise exception 'Offer unavailable'; end if;
 if not p_consent then return destination; end if;
 perform pg_advisory_xact_lock(hashtext('partner-consent'),hashtext(auth.uid()::text));
 if (select count(*) from cribwise_partners.permissions where account_id=auth.uid() and expires_at>now())>=30
   then raise exception 'Referral limit reached'; end if;
 code:=encode(public.gen_random_bytes(32),'hex');
 insert into cribwise_partners.referrals(offer_id,context,disclosure)
   values(p_offer,p_context,p_disclosure) returning id into rid;
 insert into cribwise_partners.permissions values(rid,auth.uid(),encode(public.digest(code,'sha256'),'hex'),now()+interval '30 days');
 return destination||'?kw_ref='||code;
end $$;

create function public.cribwise_partner_permissions()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'partner',p.name,'title',o.title,'expiresAt',a.expires_at)
   order by r.created_at desc),'[]')
 from cribwise_partners.permissions a join cribwise_partners.referrals r on r.id=a.referral_id
 join cribwise_partners.offers o on o.id=r.offer_id join cribwise_partners.partners p on p.id=o.partner_id
 where a.account_id=auth.uid() and a.expires_at>now()
$$;

create function public.withdraw_cribwise_partner_consent(p_referral uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 delete from cribwise_partners.permissions where referral_id=p_referral and account_id=auth.uid();
 if not found then return false; end if;
 update cribwise_partners.referrals set withdrawn_at=clock_timestamp() where id=p_referral;
 return true;
end $$;
revoke all on function public.open_cribwise_partner_service(uuid,text,text,boolean),
 public.cribwise_partner_permissions(),public.withdraw_cribwise_partner_consent(uuid) from public,anon,service_role;
grant execute on function public.open_cribwise_partner_service(uuid,text,text,boolean),
 public.cribwise_partner_permissions(),public.withdraw_cribwise_partner_consent(uuid) to authenticated;
commit;
