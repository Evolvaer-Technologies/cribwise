# KW-103 · Data access matrix

18 December 2026 · Supplied migrations 001–004 · [Validation evidence](rls-validation.md)

This matrix describes ordinary API roles after migration 004. Read each entry against the target record. A user can have different roles in different groups. Database administration, service keys and superusers are outside this matrix.

**S** means SELECT, **I** INSERT, **U** UPDATE and **D** DELETE. A dash means no direct access. PostgreSQL can deny a statement with SQLSTATE 42501 or silently filter rows for a SELECT, UPDATE or DELETE. Tests check for the expected outcome and verify permitted operations on matching records.

| public table | Anonymous | Signed-in outsider | Owner of target group | Current member | Removed member |
|---|---|---|---|---|---|
| cribwise_groups | — | I own new group | S, I own new group | S, I own new group | I own new group |
| cribwise_group_members | — | — | S group roster | S group roster | — |
| cribwise_group_comparisons | — | — | S group, I as self, U/D own while member | S group, I as self, U/D own while member | — even for previously created pairs |
| cribwise_group_invites | — | — | — | — | — |
| cribwise_library | — | S/I/U/D own | S/I/U/D own | S/I/U/D own | S/I/U/D own |
| cribwise_listings | S published | S published | S published | S published | S published |

### Personal records and copies

- Library ownership comes from user_id matching auth.uid() for both existing and proposed rows. The rule covers comparison, house, example and tray. An owner of a group cannot inspect a member's private library by virtue of owning the group.
- A comparison creator can update and delete their group copy only while a member. Group ownership alone does not grant edit or delete rights over another creator's pair. The application can show fewer actions than SQL allows.
- The group UI copies two options into new JSONB values. Links, photos, journey destination and times, likes and concerns can become visible to current and future members. The normal mapper omits the private decision and reason. SQL does not redact arbitrary extra JSON fields. Deleting or editing the library source leaves the copy unchanged.
- Removal blocks subsequent queries but cannot retract downloaded material, browser state or screenshots. A removed creator also loses the ability to delete the remaining group copy using their prior membership. The group owner cannot directly delete it on that creator's behalf.
- Only published catalogue records are readable through client roles. Private imports and library records are separate. Individual listing marks do not confer visibility on a withdrawn listing.

### RPC and trigger boundary

| Function | Caller and effect |
|---|---|
| private.add_cribwise_group_owner() | AFTER INSERT trigger creates the owner membership. No direct client execution after 004. |
| private.cribwise_member_group_ids() | Authenticated role can execute. Returns group IDs for the JWT subject. Used by membership policies. |
| public.create_cribwise_group_invite(uuid) | Authenticated execution, group owner check inside. Creates a seven-day bearer token. |
| public.accept_cribwise_group_invite(uuid) | Authenticated holder of an unused, unexpired token. Successful redemption adds ordinary membership or keeps an existing membership. |
| public.remove_cribwise_group_member(uuid,uuid) | Authenticated execution, owner check inside. Deletes only role member, preserving owner membership. |

The inviter cannot read the token table directly. RPC EXECUTE permission alone does not establish ownership. Profile fields, raw_user_meta_data and user_metadata claims are untrusted. Previously used tokens stay consumed after removal. Another valid token can allow re-entry. Removal does not impose a permanent ban.

### Cascades

| Event | Result |
|---|---|
| Remove membership | Membership row removed. Shared pairs, personal data and invitations remain. |
| Delete personal comparison | Corresponding library record removed. Group snapshot survives. |
| Delete Auth user | The user's library, membership rows, authored group comparisons and created invitations cascade. Groups they own also cascade. |
| Delete group through administration or owner-account cascade | Dependent member, invitation and comparison rows are removed, including other people's group copies. Ordinary clients have no direct group DELETE grant. |

These are database constraints and role checks. There is no guarantee here about cached application state, backups or authentication token issuance.
