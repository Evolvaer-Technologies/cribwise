-- INSERT ... RETURNING checks visibility before the AFTER INSERT owner trigger.
-- Ownership is still assigned only by the existing self-only INSERT policy.
begin;
create policy "owners see their own groups"
on public.cribwise_groups for select to authenticated
using (owner_id = (select auth.uid()));

-- Trigger execution does not require the invoking client to hold EXECUTE.
revoke execute on function private.add_cribwise_group_owner() from public, anon, authenticated;
revoke execute on function private.cribwise_member_group_ids() from anon;
commit;
