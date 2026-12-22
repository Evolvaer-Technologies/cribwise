begin;
create table cribwise_admin.requests(
 id uuid primary key default gen_random_uuid(),account uuid not null references auth.users on delete cascade,
 kind text not null check(kind in ('access','correction','export','deletion','retention')),
 state text not null default 'requested' check(state in ('requested','reviewing','fulfilled','declined','cancelled')),
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 ticket text check(ticket ~ '^[A-Z]{2,8}-[0-9]{1,12}$'),
 reason text check(length(reason) between 5 and 300)
);
create unique index ops_open_request on cribwise_admin.requests(account,kind) where state in ('requested','reviewing');
alter table cribwise_admin.requests enable row level security;
revoke all on cribwise_admin.requests from public,anon,authenticated,service_role;
create function public.cribwise_privacy_requests(p_kind text default null,p_cancel uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=kw_community.viewer();
begin
 if who is null then raise insufficient_privilege; end if;
 if p_cancel is not null then
   update cribwise_admin.requests set state='cancelled',updated_at=now()
     where id=p_cancel and account=who and state in ('requested','reviewing');
   if not found then raise exception 'Unavailable'; end if;
 elsif p_kind is not null then
   perform from auth.users where id=who for update;
   if (select count(*) from cribwise_admin.requests where account=who and created_at>now()-interval '1 day')>=10
     then raise exception 'Request limit'; end if;
   insert into cribwise_admin.requests(account,kind) values(who,p_kind) on conflict do nothing;
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (select id,kind,state,reason,created_at,updated_at
   from cribwise_admin.requests where account=who order by created_at desc limit 50) x);
end $$;
revoke all on function public.cribwise_privacy_requests(text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_privacy_requests(text,uuid) to authenticated;

create function cribwise_admin.privacy(op text,p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare item cribwise_admin.requests; next_state text:=p->>'decision';
begin
 if op='privacy' then
   return (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (select r.id,r.kind,r.state,r.ticket,r.created_at,
     case when r.kind='deletion' then d.status end as account_deletion
     from cribwise_admin.requests r left join private.cribwise_account_deletion_requests d on d.account=r.account
     where r.state in ('requested','reviewing') and r.account<>auth.uid()
     order by r.created_at,r.id limit 25 offset (p->>'offset')::integer) x);
 end if;
 select * into strict item from cribwise_admin.requests where id=(p->>'id')::uuid and account<>auth.uid() for update;
 if next_state is null or not ((item.state='requested' and next_state='reviewing')
    or (item.state='reviewing' and next_state in ('declined','fulfilled') and item.ticket=p->>'ticket'))
    or (next_state<>'reviewing' and nullif(btrim(p->>'reason'),'') is null)
    then raise exception 'Invalid transition'; end if;
 update cribwise_admin.requests set state=next_state,ticket=p->>'ticket',updated_at=clock_timestamp(),
   reason=case when next_state<>'reviewing' then btrim(p->>'reason') end where id=item.id;
 perform cribwise_admin.log_action(op,item.id,p->>'ticket',next_state);
 return jsonb_build_object('request',item.id,'state',next_state);
end $$;
revoke all on all functions in schema cribwise_admin from public,anon,authenticated,service_role;
commit;
