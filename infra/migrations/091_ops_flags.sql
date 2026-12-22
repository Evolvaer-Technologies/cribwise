begin;
create table cribwise_admin.rollouts(
 feature text primary key check(feature in ('moderation','appeals','jobs','retry','providers','ai','billing',
   'entitlements','organisations','partners','privacy')),
 percentage integer not null default 0 check(percentage between 0 and 100),
 disabled boolean not null default true,
 revision integer not null default 1 check(revision>0)
);
insert into cribwise_admin.rollouts(feature) values ('moderation'),('appeals'),('jobs'),('retry'),('providers'),
 ('ai'),('billing'),('entitlements'),('organisations'),('partners'),('privacy');
alter table cribwise_admin.rollouts enable row level security;
revoke all on cribwise_admin.rollouts from public,anon,authenticated,service_role;
create function cribwise_admin.check_rollout(cap text) returns void language plpgsql set search_path='' as $$
begin
 perform from cribwise_admin.rollouts where feature=cap and not disabled
   and mod(hashtextextended(feature||auth.uid()::text,0) & 9223372036854775807,100)<percentage for share;
 if not found then raise insufficient_privilege; end if;
end $$;
create function cribwise_admin.flags(op text,p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare f cribwise_admin.rollouts;
begin
 if op='flags' then return (select jsonb_agg(to_jsonb(x) order by feature) from cribwise_admin.rollouts x); end if;
 if op='disable' then
   update cribwise_admin.rollouts set disabled=true,revision=revision+1 where feature=p->>'feature' returning * into f;
 else
   update cribwise_admin.rollouts set disabled=false,percentage=(p->>'percentage')::integer,revision=revision+1
     where feature=p->>'feature' and revision=(p->>'revision')::integer returning * into f;
 end if;
 if not found then raise exception 'Refresh flags'; end if;
 perform cribwise_admin.log_action(op,null,p->>'ticket',f.feature||'/'||f.percentage,f.revision);
 return to_jsonb(f);
end $$;
revoke all on all functions in schema cribwise_admin from public,anon,authenticated,service_role;
commit;
