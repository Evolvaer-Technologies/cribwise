begin;
create function public.cribwise_operations(p_action text,p_input jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare cap text; result jsonb; writes boolean;
begin
 cap:=case
   when p_action in ('reports','moderate') then 'moderation'
   when p_action in ('appeals','decide') then 'appeals'
   when p_action in ('rollout','disable','flags') then 'flags'
   when p_action in ('privacy','resolve') then 'privacy'
   when p_action in ('billing','price','pause_price') then 'billing'
   when p_action in ('entitlements','revoke_grant') then 'entitlements'
   when p_action in ('organisations','suspend_org') then 'organisations'
   when p_action in ('partners','suspend_partner','withdraw_offer') then 'partners'
   when p_action in ('jobs','retry','providers','ai') then p_action end;
 if cap is null then raise insufficient_privilege; end if;
 perform cribwise_admin.authorize(cap);
 if cap<>'flags' then perform cribwise_admin.check_rollout(cap); end if;
 writes:=p_action in ('moderate','decide','retry','pause_price','revoke_grant','suspend_org','suspend_partner',
   'withdraw_offer','rollout','disable','resolve');
 if jsonb_typeof(p_input) is distinct from 'object' or length(p_input::text)>4096
   or coalesce((p_input->>'offset')::integer,0) not between 0 and 10000
   or (writes and coalesce(p_input->>'ticket','') !~ '^[A-Z]{2,8}-[0-9]{1,12}$')
   then raise exception 'Invalid request'; end if;
 result:=case
   when cap in ('moderation','appeals') then cribwise_admin.moderate(p_action,p_input)
   when cap in ('jobs','retry') then cribwise_admin.jobs(p_action,p_input)
   when cap in ('providers','ai') then cribwise_admin.telemetry(p_action,p_input)
   when cap='flags' then cribwise_admin.flags(p_action,p_input)
   when cap='privacy' then cribwise_admin.privacy(p_action,p_input)
   else cribwise_admin.commercial(p_action,p_input) end;
 if not writes then perform cribwise_admin.log_action(p_action,case when cap in
    ('billing','partners','organisations','entitlements') then (p_input->>'id')::uuid end,null,'read'); end if;
 return result;
end $$;
revoke all on function public.cribwise_operations(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_operations(text,jsonb) to authenticated;
commit;
