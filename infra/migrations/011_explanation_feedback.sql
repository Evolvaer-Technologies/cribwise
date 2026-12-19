begin;
-- Reports are untrusted comments on an explanation. No property or evidence writes.
create table public.cribwise_explanation_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  area text not null check (area in ('homes','compare','budget','groups','community')),
  topic text not null check (topic in ('guide','checks','epc','energy','council-tax','bills','community','weekly','contract','deposit','journey')),
  target_id uuid,
  version integer not null check (version > 0),
  mode text not null check (mode in ('guide','deterministic','assisted')),
  reason text not null check (reason in ('incorrect','unclear','outdated','useful','not_useful')),
  note text check (length(btrim(note)) between 1 and 500),
  status text not null default 'pending' check (status in ('pending','reviewed','corrected','dismissed')),
  reviewed_at timestamptz,
  correction text check (length(btrim(correction)) between 1 and 1000),
  check ((status = 'pending') = (reviewed_at is null)),
  check ((status = 'corrected') = (correction is not null))
);
create index feedback_history on public.cribwise_explanation_feedback(user_id,area,topic,created_at desc);
create index feedback_queue on public.cribwise_explanation_feedback(created_at) where status='pending';
alter table public.cribwise_explanation_feedback enable row level security;
revoke all on public.cribwise_explanation_feedback from public,anon,authenticated;
grant select, insert(area,topic,target_id,version,mode,reason,note)
  on public.cribwise_explanation_feedback to authenticated;
create policy own_reports on public.cribwise_explanation_feedback for select to authenticated
  using (user_id=(select auth.uid()));
create policy submit_report on public.cribwise_explanation_feedback for insert to authenticated
  with check (user_id=(select auth.uid()) and status='pending');
commit;
