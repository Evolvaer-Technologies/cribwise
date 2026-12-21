begin;

create table cribwise_living.documents(
 document uuid primary key references public.cribwise_tenancy_documents on delete cascade,
 home uuid not null references cribwise_living.homes on delete cascade
);

create function public.cribwise_home_documents(p_home uuid,p_document uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=cribwise_living.actor();
begin
 if not exists(select from cribwise_living.homes where id=p_home and owner_id=who)
   then raise exception 'Private vault unavailable'; end if;
 if p_document is not null then
   insert into cribwise_living.documents(document,home)
   select id,p_home from public.cribwise_tenancy_documents where id=p_document
     and user_id=who and expires_at>clock_timestamp();
   if not found then raise exception 'Document unavailable'; end if;
 end if;
 return (select coalesce(jsonb_agg(d.id),'[]') from cribwise_living.documents l
   join public.cribwise_tenancy_documents d on l.document=d.id
   where l.home=p_home and d.user_id=who and d.expires_at>clock_timestamp());
end $$;
revoke all on function public.cribwise_home_documents(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_home_documents(uuid,uuid) to authenticated;

alter table cribwise_living.documents enable row level security;
revoke all on all tables in schema cribwise_living from public,anon,authenticated,service_role;
commit;
