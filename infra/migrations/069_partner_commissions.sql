begin;
-- One fixed GBP commission per referral. Corrections append an equal, opposite entry.
create table cribwise_partners.ledger(
 partner_id uuid not null references cribwise_partners.partners,
 event_id uuid not null,
 order_id uuid not null,
 kind text not null check(kind in ('conversion','reversal')),
 referral_id uuid not null references cribwise_partners.referrals,
 amount_pence integer not null,
 recorded_at timestamptz not null default clock_timestamp(),
 primary key(partner_id,event_id),
 unique(partner_id,order_id,kind),
 unique(referral_id,kind),
 check((kind='conversion' and amount_pence>0) or (kind='reversal' and amount_pence<0))
);
create table cribwise_partners.statements(
 partner_id uuid references cribwise_partners.partners,
 order_id uuid,
 net_pence integer not null check(net_pence>=0),
 statement_at timestamptz not null,
 primary key(partner_id,order_id)
);
alter table cribwise_partners.ledger enable row level security;
alter table cribwise_partners.statements enable row level security;
revoke all on cribwise_partners.ledger,cribwise_partners.statements from public,anon,authenticated,service_role;

create function public.record_cribwise_partner_event(
 p_partner uuid,p_event uuid,p_order uuid,p_kind text,p_digest text default null
) returns text language plpgsql security definer set search_path='' as $$
declare
 previous cribwise_partners.ledger;
 rid uuid;
 amount integer;
 partner_status text;
 review_deadline timestamptz;
begin
 if p_event is null or p_order is null or p_kind is null or p_kind not in ('conversion','reversal')
   or (p_kind='conversion' and (p_digest is null or p_digest !~ '^[a-f0-9]{64}$'))
   or (p_kind='reversal' and p_digest is not null) then return 'rejected'; end if;
 -- Serialise retries and competing order IDs across delivery workers for this partner.
 select status,review_expires into partner_status,review_deadline from cribwise_partners.partners
 where id=p_partner for update;
 if not found then return 'rejected'; end if;
 select * into previous from cribwise_partners.ledger where partner_id=p_partner and event_id=p_event;
 if found then
   if previous.order_id=p_order and previous.kind=p_kind then return 'duplicate'; end if;
   return 'conflict';
 end if;
 if p_kind='conversion' then
   if partner_status<>'approved' or review_deadline<=clock_timestamp() then return 'rejected'; end if;
   select r.id,o.commission_pence into rid,amount
   from cribwise_partners.permissions a join cribwise_partners.referrals r on r.id=a.referral_id
   join cribwise_partners.offers o on o.id=r.offer_id
   where a.digest=p_digest and o.partner_id=p_partner and a.expires_at>clock_timestamp()
     and r.withdrawn_at is null and o.withdrawn_at is null
   for update of a for share of o;
   if not found then return 'rejected'; end if;
   if exists(select from cribwise_partners.ledger where referral_id=rid and kind='conversion'
       and partner_id=p_partner and order_id=p_order) then return 'duplicate'; end if;
 else
   -- Refunds remain available even after withdrawal, expiry or suspension.
   select referral_id,-amount_pence into rid,amount from cribwise_partners.ledger
     where partner_id=p_partner and order_id=p_order and kind='conversion';
   if not found then return 'conflict'; end if;
   if exists(select from cribwise_partners.ledger where referral_id=rid and kind='reversal')
     then return 'duplicate'; end if;
 end if;
 insert into cribwise_partners.ledger(partner_id,event_id,order_id,kind,referral_id,amount_pence)
   values(p_partner,p_event,p_order,p_kind,rid,amount) on conflict do nothing;
 if not found then return 'conflict'; end if;
 return 'recorded';
end $$;
revoke all on function public.record_cribwise_partner_event(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_cribwise_partner_event(uuid,uuid,uuid,text,text) to service_role;
commit;
