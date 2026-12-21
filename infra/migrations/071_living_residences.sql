begin;

create schema cribwise_living;
revoke all on schema cribwise_living from public,anon,authenticated,service_role;

create table cribwise_living.homes(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users on delete cascade,
 listing_id uuid references public.cribwise_listings on delete set null,
 name text not null check(length(btrim(name)) between 1 and 100),
 currency text not null default 'GBP' check(currency='GBP'),
 starts date not null check(starts between '1900-01-01' and '2200-12-31'),
 ends date check(ends>=starts and ends<='2200-12-31'),
 renewal date check(renewal>=starts and renewal<=coalesce(ends,'2200-12-31')),
 created_at timestamptz not null default now(),
 unique(owner_id,listing_id)
);
create table cribwise_living.members(
 id uuid primary key default gen_random_uuid(),
 home uuid not null references cribwise_living.homes on delete cascade,
 account uuid references auth.users on delete set null,
 nickname text not null check(length(btrim(nickname)) between 1 and 60),
 removed_at timestamptz,
 unique(home,id)
);
-- Account deletion keeps the household's expense arithmetic without retaining an alias.
create function cribwise_living.detach_member() returns trigger language plpgsql set search_path='' as $$
begin
 if new.account is null then
   new.nickname:='Former member';
   new.removed_at:=coalesce(new.removed_at,clock_timestamp());
 end if;
 return new;
end $$;
revoke all on function cribwise_living.detach_member() from public;
create trigger detach_member before update of account on cribwise_living.members
 for each row execute function cribwise_living.detach_member();

create unique index living_active on cribwise_living.members(account,home) where removed_at is null;
create table cribwise_living.invites(
 home uuid primary key references cribwise_living.homes on delete cascade,
 digest text unique not null,
 expires_at timestamptz not null
);

create function cribwise_living.actor() returns uuid language sql stable set search_path='' as $$
 select case when coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false')='false'
   then auth.uid() end
$$;
revoke all on function cribwise_living.actor() from public;

create function public.create_cribwise_residence(p_name text,p_start date,p_listing uuid default null,
 p_end date default null,p_renewal date default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid:=cribwise_living.actor(); result uuid;
begin
 if who is null or (p_listing is not null and not exists(
   select from public.cribwise_listings where id=p_listing and published))
   then raise exception 'Residence unavailable'; end if;
 insert into cribwise_living.homes(owner_id,listing_id,name,starts,ends,renewal)
   values(who,p_listing,btrim(p_name),p_start,p_end,p_renewal) returning id into result;
 insert into cribwise_living.members(home,account,nickname) values(result,who,'Workspace owner');
 return result;
end $$;
revoke all on function public.create_cribwise_residence(text,date,uuid,date,date) from public,anon,authenticated,service_role;
grant execute on function public.create_cribwise_residence(text,date,uuid,date,date) to authenticated;

create function public.list_cribwise_residences()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'name',h.name,'currency',h.currency,
   'role',case when h.owner_id=m.account then 'owner' else 'member' end,'memberId',m.id,
   'tenancy',case when h.owner_id=m.account then jsonb_build_object('start',h.starts,'end',h.ends,'renewal',h.renewal) end,
   'members',(select jsonb_agg(jsonb_build_object('id',x.id,'name',x.nickname) order by x.nickname,x.id)
     from cribwise_living.members x where x.home=h.id and x.account is not null and x.removed_at is null))
   order by h.created_at desc,h.id),'[]')
 from cribwise_living.homes h join cribwise_living.members m on m.home=h.id
 where m.account=cribwise_living.actor() and m.removed_at is null
$$;
revoke all on function public.list_cribwise_residences() from public,anon,authenticated,service_role;
grant execute on function public.list_cribwise_residences() to authenticated;

create function public.invite_cribwise_resident(p_home uuid,p_create boolean)
returns text language plpgsql security definer set search_path='' as $$
declare token text;
begin
 perform 1 from cribwise_living.homes where id=p_home and owner_id=cribwise_living.actor() for update;
 if not found then raise exception 'Residence unavailable'; end if;
 delete from cribwise_living.invites where home=p_home;
 if p_create then
   token:=encode(public.gen_random_bytes(32),'hex');
   insert into cribwise_living.invites values(p_home,encode(public.digest(token,'sha256'),'hex'),now()+interval '24 hours');
 end if;
 return token;
end $$;
revoke all on function public.invite_cribwise_resident(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.invite_cribwise_resident(uuid,boolean) to authenticated;

create function public.join_cribwise_residence(p_token text,p_nickname text)
returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid:=cribwise_living.actor(); target uuid;
begin
 if who is null or p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'Invitation unavailable'; end if;
 select h.id into target from cribwise_living.homes h join cribwise_living.invites i on i.home=h.id
   where i.digest=encode(public.digest(p_token,'sha256'),'hex') for update of h;
 delete from cribwise_living.invites where home=target and digest=encode(public.digest(p_token,'sha256'),'hex')
   and expires_at>clock_timestamp();
 if not found or (select count(*) from cribwise_living.members where home=target and account is not null
   and removed_at is null)>=20 then raise exception 'Invitation unavailable'; end if;
 insert into cribwise_living.members(home,account,nickname) values(target,who,btrim(p_nickname));
 return target;
end $$;
revoke all on function public.join_cribwise_residence(text,text) from public,anon,authenticated,service_role;
grant execute on function public.join_cribwise_residence(text,text) to authenticated;

create function public.remove_cribwise_resident(p_home uuid,p_member uuid)
returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=cribwise_living.actor(); manager uuid;
begin
 select owner_id into manager from cribwise_living.homes where id=p_home for update;
 update cribwise_living.members set removed_at=clock_timestamp(),account=null,nickname='Former member'
 where home=p_home and id=p_member and account<>manager and (manager=who or account=who);
 if not found then raise exception 'Membership unavailable'; end if;
 delete from cribwise_living.invites where home=p_home;
end $$;
revoke all on function public.remove_cribwise_resident(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.remove_cribwise_resident(uuid,uuid) to authenticated;

create function public.delete_cribwise_residence(p_home uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 delete from cribwise_living.homes where id=p_home and owner_id=cribwise_living.actor();
 if not found then raise exception 'Residence unavailable'; end if;
end $$;
revoke all on function public.delete_cribwise_residence(uuid) from public,anon,authenticated,service_role;
grant execute on function public.delete_cribwise_residence(uuid) to authenticated;

alter table cribwise_living.homes enable row level security;
alter table cribwise_living.members enable row level security;
alter table cribwise_living.invites enable row level security;
revoke all on all tables in schema cribwise_living from public,anon,authenticated,service_role;
commit;
