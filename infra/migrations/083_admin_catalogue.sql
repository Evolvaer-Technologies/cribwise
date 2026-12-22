begin;
create function public.cribwise_admin_search(p_kind text,p_query text,p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; term text:=lower(btrim(p_query));
begin
 if term is null or length(term) not between 2 and 100 or p_offset is null or p_offset not between 0 and 10000
    then raise exception 'Invalid search'; end if;
 if p_kind='evidence' then
   perform cribwise_admin.authorize('evidence');
   select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (
     select e.id,e.revision,e.property_id,e.claim_key,e.verification,e.target_match,e.valid_from,e.valid_until,
       e.retrieved_at,e.observed_at,e.processing_version,e.source_id,s.source_type,s.origin,
       e.normalised->>'status' as status,
       case when jsonb_typeof(e.normalised->'value') in ('boolean','number') then e.normalised->'value' end as numeric_or_boolean,
       e.revision=(select max(n.revision) from public.cribwise_evidence_records n where n.id=e.id) as latest
     from public.cribwise_evidence_records e join public.cribwise_evidence_sources s on s.id=e.source_id
     where s.visibility='public' and strpos(lower(concat_ws(' ',e.id,e.property_id,e.source_id,e.claim_key,s.source_type)),term)>0
     order by e.id,e.revision desc limit 25 offset p_offset) x;
 elsif p_kind='offers' then
   perform cribwise_admin.authorize('catalogue');
   select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (
     select o.id,o.property_id,o.listing_id,o.offer_type,o.price_status,o.amount_minor,o.currency,o.period,o.basis,o.valid_until
     from public.cribwise_rental_offers o where o.visibility='public'
       and strpos(lower(concat_ws(' ',o.id,o.property_id,o.listing_id,o.offer_type)),term)>0
     order by o.id limit 25 offset p_offset) x;
 elsif p_kind in ('properties','units') then
   perform cribwise_admin.authorize('catalogue');
   select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (
     select p.id,p.parent_id,p.level,p.physical_type,p.retired_at,a.canonical_id,
       address.postcode,address.street,address.unit_identifier
     from public.cribwise_properties p join public.cribwise_property_scopes s on s.id=p.scope_id
     left join private.cribwise_property_aliases a on a.alias_id=p.id
     left join lateral (select postcode,street,unit_identifier from public.cribwise_property_addresses
       where property_id=p.id and (valid_until is null or valid_until>now()) order by created_at desc,id limit 1) address on true
     where s.visibility='public' and (p_kind='properties' or p.level<>'building')
       and strpos(lower(concat_ws(' ',p.id,p.parent_id,p.level,p.physical_type,address.postcode,address.street,address.unit_identifier)),term)>0
     order by p.id limit 25 offset p_offset) x;
 else raise insufficient_privilege; end if;
 insert into cribwise_admin.events(actor,operation) values(auth.uid(),'search.'||p_kind);
 return result;
end $$;
revoke all on function public.cribwise_admin_search(text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_admin_search(text,text,integer) to authenticated;
commit;
