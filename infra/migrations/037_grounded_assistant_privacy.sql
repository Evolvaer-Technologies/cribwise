begin;

create table public.cribwise_ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  group_id uuid,
  context_key text not null check(char_length(context_key) between 1 and 300),
  messages jsonb not null default '[]'::jsonb
    check(jsonb_typeof(messages)='array' and jsonb_array_length(messages)<=20
      and octet_length(messages::text)<=60000),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp()+interval '30 days'),
  foreign key(group_id,user_id)
    references public.cribwise_group_members(group_id,user_id) on delete cascade
);
create index ai_conversations_retention on public.cribwise_ai_conversations(expires_at);
alter table public.cribwise_ai_conversations enable row level security;
revoke all on public.cribwise_ai_conversations from public,anon,authenticated;
grant select,insert,update,delete on public.cribwise_ai_conversations to authenticated;
create policy ai_conversations_read on public.cribwise_ai_conversations
  for select to authenticated using(
    user_id=(select auth.uid()) and expires_at>clock_timestamp() and
    (group_id is null or group_id in (select private.cribwise_member_group_ids()))
  );
create policy ai_conversations_insert on public.cribwise_ai_conversations
  for insert to authenticated with check(
    user_id=(select auth.uid()) and
    (group_id is null or group_id in (select private.cribwise_member_group_ids()))
  );
create policy ai_conversations_update on public.cribwise_ai_conversations
  for update to authenticated
  using(user_id=(select auth.uid()) and expires_at>clock_timestamp() and
    (group_id is null or group_id in (select private.cribwise_member_group_ids())))
  with check(user_id=(select auth.uid()) and
    (group_id is null or group_id in (select private.cribwise_member_group_ids())));
create policy ai_conversations_delete on public.cribwise_ai_conversations
  for delete to authenticated using(user_id=(select auth.uid()));

create function private.set_cribwise_ai_conversation_expiry()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if tg_op='UPDATE' and (new.user_id<>old.user_id or new.group_id is distinct from old.group_id) then
    raise exception 'Conversation ownership and context cannot be changed';
  end if;
  new.updated_at:=clock_timestamp();
  new.expires_at:=clock_timestamp()+interval '30 days';
  return new;
end;
$$;
revoke all on function private.set_cribwise_ai_conversation_expiry() from public,anon,authenticated;
create trigger ai_conversation_expiry
before insert or update on public.cribwise_ai_conversations
for each row execute function private.set_cribwise_ai_conversation_expiry();

create table public.cribwise_tenancy_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  filename text not null check(char_length(filename) between 1 and 160),
  content text not null check(char_length(content) between 1 and 50000
    and octet_length(content)<=100000),
  clauses jsonb not null default '[]'::jsonb
    check(jsonb_typeof(clauses)='array' and jsonb_array_length(clauses)<=32
      and octet_length(clauses::text)<=50000),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp()+interval '7 days')
);
create index tenancy_documents_retention on public.cribwise_tenancy_documents(expires_at);
alter table public.cribwise_tenancy_documents enable row level security;
revoke all on public.cribwise_tenancy_documents from public,anon,authenticated;
grant select,insert,delete on public.cribwise_tenancy_documents to authenticated;
create policy tenancy_documents_read on public.cribwise_tenancy_documents
  for select to authenticated using(user_id=(select auth.uid()) and expires_at>clock_timestamp());
create policy tenancy_documents_insert on public.cribwise_tenancy_documents
  for insert to authenticated with check(user_id=(select auth.uid()));
create policy tenancy_documents_delete on public.cribwise_tenancy_documents
  for delete to authenticated using(user_id=(select auth.uid()));

create function private.set_cribwise_tenancy_document_expiry()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  new.expires_at:=clock_timestamp()+interval '7 days';
  return new;
end;
$$;
revoke all on function private.set_cribwise_tenancy_document_expiry() from public,anon,authenticated;
create trigger tenancy_document_expiry
before insert on public.cribwise_tenancy_documents
for each row execute function private.set_cribwise_tenancy_document_expiry();

create function private.purge_cribwise_ai_data()
returns integer language plpgsql security definer set search_path=''
as $$
declare removed integer:=0;
declare affected integer;
begin
  delete from public.cribwise_ai_conversations where expires_at<=clock_timestamp();
  get diagnostics affected=row_count;
  removed:=removed+affected;
  delete from public.cribwise_tenancy_documents where expires_at<=clock_timestamp();
  get diagnostics affected=row_count;
  removed:=removed+affected;
  return removed;
end;
$$;
revoke all on function private.purge_cribwise_ai_data() from public,anon,authenticated;
grant execute on function private.purge_cribwise_ai_data() to service_role;

commit;
