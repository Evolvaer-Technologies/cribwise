begin;

create table cribwise_living.entries(
 id uuid primary key default gen_random_uuid(),
 home uuid not null references cribwise_living.homes on delete cascade,
 kind text not null check(kind in ('maintenance','move-in','move-out')),
 title text not null check(length(btrim(title)) between 1 and 140),
 day date not null check(day between '1900-01-01' and '2200-12-31'),
 correspondence text check(length(correspondence)<=4000),
 document uuid references public.cribwise_tenancy_documents on delete set null,
 done boolean not null default false,
 check(kind='maintenance' or (correspondence is null and document is null))
);
create index living_journal on cribwise_living.entries(home,day);

create function public.save_cribwise_home_entry(p_home uuid,p_kind text,p_title text,p_day date,p_done boolean,
 p_id uuid default null,p_notes text default null,p_document uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 perform cribwise_living.require_owner(p_home);
 if p_document is not null and not exists(
   select from cribwise_living.documents l join public.cribwise_tenancy_documents d on d.id=l.document
   where l.home=p_home and d.id=p_document and d.user_id=cribwise_living.actor() and d.expires_at>now())
 then raise exception 'Attachment unavailable'; end if;
 if p_id is null then
   insert into cribwise_living.entries(home,kind,title,day,done,correspondence,document)
   values(p_home,p_kind,btrim(p_title),p_day,p_done,p_notes,p_document) returning id into result;
 else
   update cribwise_living.entries set title=btrim(p_title),day=p_day,done=p_done,
     correspondence=p_notes,document=p_document where home=p_home and id=p_id and kind=p_kind
     returning id into result;
   if not found then raise exception 'Record unavailable'; end if;
 end if;
 return result;
end $$;
revoke all on function public.save_cribwise_home_entry(uuid,text,text,date,boolean,uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.save_cribwise_home_entry(uuid,text,text,date,boolean,uuid,text,uuid) to authenticated;

create function public.delete_cribwise_home_entry(p_home uuid,p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform cribwise_living.require_owner(p_home,false);
 delete from cribwise_living.entries where home=p_home and id=p_id;
 if not found then raise exception 'Record unavailable'; end if;
end $$;
revoke all on function public.delete_cribwise_home_entry(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.delete_cribwise_home_entry(uuid,uuid) to authenticated;

create function public.cribwise_home_journal(p_home uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform cribwise_living.require_owner(p_home,false);
 return jsonb_build_object('entries',(
   select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'kind',e.kind,'title',e.title,
     'day',e.day,'done',e.done,'notes',e.correspondence,'document',d.id)
     order by e.done,e.day,e.id),'[]')
   from cribwise_living.entries e left join public.cribwise_tenancy_documents d on d.id=e.document
     and d.user_id=cribwise_living.actor() and d.expires_at>now()
   where e.home=p_home),'documents',(
   select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.filename,'expires',d.expires_at)),'[]')
   from cribwise_living.documents l join public.cribwise_tenancy_documents d on d.id=l.document
   where l.home=p_home and d.user_id=cribwise_living.actor() and d.expires_at>now()));
end $$;
revoke all on function public.cribwise_home_journal(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_home_journal(uuid) to authenticated;

alter table cribwise_living.entries enable row level security;
revoke all on all tables in schema cribwise_living from public,anon,authenticated,service_role;
commit;
