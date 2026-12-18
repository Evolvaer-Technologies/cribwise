-- Apply only in the new, verified staging project after migrations 001–003.
-- Synthetic URLs deliberately do not resolve. No external photos are fetched successfully.
begin;
do $$
begin
  if exists (select from auth.users)
    or exists (select from public.cribwise_listings)
    or exists (select from public.cribwise_groups)
    or exists (select from public.cribwise_library)
  then raise exception 'Expected a fresh, empty staging project'; end if;
end $$;
insert into public.cribwise_listings
(id,name,area,rent,bills,deposit,weeks,commute,beds,garden,move,source,listing_url,image_url,priority,published)
values
('10100000-0000-4000-8000-000000000001','Oak House','Manchester',142,0,250,51,'12 min walk',5,true,'Sep 2027','Rightmove','https://example.invalid/oak','https://example.invalid/oak.png',30,true),
('10100000-0000-4000-8000-000000000002','The Mill','Salford',128,18,600,44,'24 min bus',4,false,'Sep 2027','OpenRent','https://example.invalid/mill','https://example.invalid/mill.png',20,true),
('10100000-0000-4000-8000-000000000003','Draft control','Leeds',135,0,null,51,'9 min walk',3,false,'Sep 2027','Amber','https://example.invalid/draft','https://example.invalid/draft.png',40,false);
commit;
