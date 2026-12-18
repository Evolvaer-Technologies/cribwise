-- Populated 001 fixture for the disposable embedded cluster only.
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000001');
insert into public.cribwise_groups(name,owner_id) select 'Existing household',id from auth.users;
-- The existing owner trigger creates the membership.
insert into public.cribwise_group_invites(group_id,created_by)
select id,owner_id from public.cribwise_groups;
insert into public.cribwise_group_comparisons(group_id,creator_id,title,option_a,option_b)
select id,owner_id,'Existing comparison','{"displayName":"A"}','{"displayName":"B"}'
from public.cribwise_groups;
