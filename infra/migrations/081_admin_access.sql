begin;
create schema cribwise_admin;
revoke all on schema cribwise_admin from public,anon,authenticated,service_role;
-- Provision only through a trusted database operator. No row means locked.
create table cribwise_admin.deployment(
 singleton boolean primary key default true check(singleton),
 environment text not null check(environment in ('fixture','live'))
);
create table cribwise_admin.permissions(
 account uuid references auth.users on delete cascade,
 capability text check(capability in ('dashboard','support','catalogue','review','merge','reverse',
   'evidence','correct','expire','dispute','reprocess','audit')),
 expires_at timestamptz not null check(isfinite(expires_at)),
 primary key(account,capability)
);
create table cribwise_admin.events(
 id bigint generated always as identity primary key,
 occurred_at timestamptz not null default clock_timestamp(),
 actor uuid, operator_name name not null default session_user,
 operation text not null, target uuid, reference uuid, revision integer,
 ticket text check(ticket ~ '^[A-Z]{2,8}-[0-9]{1,12}$')
);
create function cribwise_admin.protect() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Immutable event'; end $$;
create trigger immutable before update or delete or truncate on cribwise_admin.events
 for each statement execute function cribwise_admin.protect();
create function cribwise_admin.changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='permissions' then
   if tg_op='UPDATE' and (new.account,new.capability) is distinct from (old.account,old.capability)
     then raise exception 'Revoke and regrant'; end if;
   insert into cribwise_admin.events(operation,target) values(tg_op||' '||coalesce(new.capability,old.capability),
     coalesce(new.account,old.account));
 else
   insert into cribwise_admin.events(operation) values(tg_op||' deployment '||coalesce(new.environment,old.environment));
 end if;
 return null;
end $$;
create trigger track after insert or update or delete on cribwise_admin.permissions
 for each row execute function cribwise_admin.changed();
create trigger track after insert or update or delete on cribwise_admin.deployment
 for each row execute function cribwise_admin.changed();

create function cribwise_admin.authorize(required text) returns text language plpgsql set search_path='' as $$
declare claims jsonb:=current_setting('request.jwt.claims',true)::jsonb; env text;
begin
 select environment into env from cribwise_admin.deployment for share;
 if env is null or claims->>'role' is distinct from 'authenticated'
   or claims->>'sub' is distinct from auth.uid()::text
   or claims->>'aal' is distinct from 'aal2' or claims->>'is_anonymous' is distinct from 'false'
   or not exists(select from jsonb_array_elements(claims->'amr') m
      where m->>'method'='totp' and (m->>'timestamp')::numeric between
        extract(epoch from clock_timestamp())-600 and extract(epoch from clock_timestamp()))
   then raise insufficient_privilege; end if;
 perform from cribwise_admin.permissions where account=auth.uid() and capability=required
   and expires_at>clock_timestamp() for share;
 if not found then raise insufficient_privilege; end if;
 return env;
end $$;
alter table cribwise_admin.permissions enable row level security;
alter table cribwise_admin.events enable row level security;
alter table cribwise_admin.deployment enable row level security;
revoke all on all tables in schema cribwise_admin from public,anon,authenticated,service_role;
revoke all on all functions in schema cribwise_admin from public,anon,authenticated,service_role;
commit;
