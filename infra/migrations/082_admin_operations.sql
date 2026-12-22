begin;
create table cribwise_admin.cases(
 ticket text primary key check(ticket ~ '^[A-Z]{2,8}-[0-9]{1,12}$'),
 account uuid not null references auth.users on delete cascade,
 state text not null check(state in ('open','escalated','resolved')),
 updated_at timestamptz not null default clock_timestamp()
);
alter table cribwise_admin.cases enable row level security;
revoke all on cribwise_admin.cases from public,anon,authenticated,service_role;

create function public.cribwise_admin_overview(p_view text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare env text; result jsonb;
begin
 if p_view='session' then
   select capability into env from cribwise_admin.permissions where account=auth.uid()
     and expires_at>clock_timestamp() order by capability limit 1;
   env:=cribwise_admin.authorize(env);
   select jsonb_agg(capability order by capability) into result from cribwise_admin.permissions
     where account=auth.uid() and expires_at>clock_timestamp();
 elsif p_view='dashboard' then
   env:=cribwise_admin.authorize('dashboard');
   select jsonb_build_object('database','reachable','sampled_at',clock_timestamp(),
     'accounts',(select count(*) from auth.users),
     'public_properties',(select count(*) from public.cribwise_properties p join public.cribwise_property_scopes s
       on s.id=p.scope_id where s.visibility='public' and p.retired_at is null),
     'support_waiting',(select count(*) from cribwise_admin.cases where state<>'resolved'),
     'identity_waiting',(select count(*) from private.cribwise_duplicate_queue q join public.cribwise_property_scopes s
       on s.id=q.scope_id where s.visibility='public'),
     'enrichment_waiting',count(*) filter(where status in ('queued','retry')),
     'enrichment_failed',count(*) filter(where status='failed'),
     'expired_worker_leases',count(*) filter(where status='running' and lease_until<now()),
     'last_success',max(updated_at) filter(where status='succeeded')) into result from cribwise_jobs.queue;
 elsif p_view='audit' then
   env:=cribwise_admin.authorize('audit');
   select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from
     (select * from cribwise_admin.events order by id desc limit 100) x;
 else raise insufficient_privilege; end if;
 insert into cribwise_admin.events(actor,operation) values(auth.uid(),p_view);
 return jsonb_build_object('environment',env,'data',result);
end $$;

create function public.cribwise_admin_support(p_account uuid,p_ticket text,p_action text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result text; deletion text;
begin
 perform cribwise_admin.authorize('support');
 if p_ticket is null or p_ticket !~ '^[A-Z]{2,8}-[0-9]{1,12}$' or p_account is null
   or p_action is null or p_action not in ('open','inspect','escalate','resolve') then raise exception 'Invalid case'; end if;
 insert into cribwise_admin.events(actor,operation,target,ticket) values(auth.uid(),'support.'||p_action,p_account,p_ticket);
 if p_action='open' then
   insert into cribwise_admin.cases(ticket,account,state)
     select p_ticket,id,'open' from auth.users where id=p_account on conflict do nothing;
 elsif p_action<>'inspect' then
   update cribwise_admin.cases set state=case p_action when 'resolve' then 'resolved' else 'escalated' end,
     updated_at=clock_timestamp() where account=p_account and ticket=p_ticket and state<>'resolved';
 end if;
 select state into result from cribwise_admin.cases where ticket=p_ticket and account=p_account;
 if not found then return jsonb_build_object('case','unavailable'); end if;
 select status into deletion from private.cribwise_account_deletion_requests where account=p_account;
 return jsonb_build_object('case',result,'deletion',coalesce(deletion,'none'));
end $$;
revoke all on function public.cribwise_admin_overview(text),public.cribwise_admin_support(uuid,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.cribwise_admin_overview(text),public.cribwise_admin_support(uuid,text,text) to authenticated;
commit;
