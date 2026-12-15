-- Only public catalogue information belongs here. New rows start as drafts.
create table public.cribwise_listings (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  area text not null check (length(trim(area)) between 1 and 100),
  rent numeric(8,2) not null check (rent > 0),
  bills numeric(8,2) not null check (bills >= 0),
  deposit numeric(8,2) check (deposit >= 0),
  weeks integer not null check (weeks between 1 and 104),
  commute text not null check (commute ~ '^[0-9]+ min'),
  beds integer not null check (beds > 0),
  garden boolean not null default false,
  move text not null check (move ~ '^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) [0-9]{4}$'),
  source text not null check (source in ('Rightmove','Amber','SpareRoom','StuRents','Unite Students','OpenRent')),
  listing_url text not null check (listing_url like 'https://%'),
  image_url text not null check (image_url like 'https://%'),
  priority integer not null default 0,
  published boolean not null default false
);
alter table public.cribwise_listings enable row level security;
revoke all on public.cribwise_listings from public, anon, authenticated;
grant select on public.cribwise_listings to anon, authenticated;
create policy published_listings_read on public.cribwise_listings
  for select to anon, authenticated using (published);
create index cribwise_listings_order on public.cribwise_listings (priority desc, id) where published;
