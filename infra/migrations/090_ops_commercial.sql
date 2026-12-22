begin;
create function cribwise_admin.commercial(op text,p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare ref uuid:=(p->>'id')::uuid; result jsonb; changed uuid;
begin
 if op='billing' then
   select jsonb_build_object('purchase',id,'price',price_id,'status',status,'amount_minor',amount_minor,
     'refunded_minor',refunded_minor,'currency',currency,'interval',billing_interval,
     'subscription',(select status from cribwise_commerce.subscriptions where purchase_id=ref order by id limit 1))
     into result from cribwise_commerce.purchases where id=ref;
 elsif op='price' then
   select jsonb_build_object('price',id,'active',active,'currency',currency,'amount_minor',amount_minor,'interval',billing_interval)
     into result from cribwise_commerce.prices where id=ref;
 elsif op='pause_price' then
   update cribwise_commerce.prices set active=false,updated_at=clock_timestamp() where id=ref and active returning id into changed;
 elsif op='entitlements' then
   select jsonb_build_object('grant',id,'capability',capability,'source',source,'expires_at',expires_at,'revoked_at',revoked_at)
     into result from cribwise_commerce.entitlement_grants where id=ref;
 elsif op='revoke_grant' then
   if public.revoke_cribwise_entitlement(ref) then changed:=ref; end if;
 elsif op='organisations' then
   select jsonb_build_object('organisation',id,'name',name,'disabled_at',disabled_at)
     into result from cribwise_commerce.organizations where id=ref;
 elsif op='suspend_org' then
   update cribwise_commerce.organizations set disabled_at=clock_timestamp() where id=ref and disabled_at is null returning id into changed;
 elsif op='partners' then
   select jsonb_build_object('partner',id,'name',name,'status',status,'review_expires',review_expires)
     into result from cribwise_partners.partners where id=ref;
 elsif op='suspend_partner' then
   update cribwise_partners.partners set status='suspended' where id=ref and status='approved' returning id into changed;
 elsif op='withdraw_offer' then
   update cribwise_partners.offers set withdrawn_at=clock_timestamp() where id=ref and withdrawn_at is null returning id into changed;
 end if;
 if changed is not null then
   perform cribwise_admin.log_action(op,changed,p->>'ticket','applied');
   return jsonb_build_object('applied',op,'id',changed);
 end if;
 if result is null then raise exception 'Record unavailable'; end if;
 return result;
end $$;
revoke all on all functions in schema cribwise_admin from public,anon,authenticated,service_role;
commit;
