-- Each comparison includes its houses, notes and decision in one atomic record.
begin;
create table public.cribwise_library (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('comparison','house','example','tray')),
  item_id text not null check (length(item_id) between 1 and 200),
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, item_id),
  check (jsonb_typeof(payload) = 'object'),
  check (kind <> 'comparison' or (
    payload ? 'id' and payload->>'id' = item_id and
    payload ? 'options' and jsonb_typeof(payload->'options') = 'array' and
    jsonb_array_length(payload->'options') >= 2))
);
alter table public.cribwise_library enable row level security;
revoke all on public.cribwise_library from public, anon, authenticated;
grant select, insert, update, delete on public.cribwise_library to authenticated;
create policy personal_library on public.cribwise_library for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
commit;
