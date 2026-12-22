begin;
alter table cribwise_admin.permissions drop constraint permissions_capability_check;
alter table cribwise_admin.permissions add constraint permissions_capability_check check(capability in
 ('dashboard','support','catalogue','review','merge','reverse','evidence','correct','expire','dispute','reprocess','audit',
 'moderation','appeals','jobs','retry','providers','ai','billing','entitlements','organisations','partners','flags','privacy'));
alter table cribwise_admin.events add column outcome text check(length(outcome)<=64);
create index ops_event_lookup on cribwise_admin.events(target,operation,occurred_at);
-- Provisioned operators cannot silently erase grant history by truncating the source tables.
create trigger prevent_truncate before truncate on cribwise_admin.permissions for each statement execute function cribwise_admin.protect();
create trigger prevent_truncate before truncate on cribwise_admin.deployment for each statement execute function cribwise_admin.protect();
create function cribwise_admin.log_action(op text,target_id uuid,ticket_id text,result_code text,version integer default null)
returns void language sql set search_path='' as $$
 insert into cribwise_admin.events(actor,operation,target,ticket,outcome,revision)
 values(auth.uid(),op,target_id,ticket_id,result_code,version)
$$;
revoke all on function cribwise_admin.log_action(text,uuid,text,text,integer) from public,anon,authenticated,service_role;
commit;
