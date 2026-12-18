# KW-101 · Expected privacy boundaries

Static review at a6c8c06. **No live policy, account or production data tests.** RLS is enabled in SQL on all six tables. Deployment and grants require independent verification. Names below retain the public cribwise_ prefix. Roles combine where applicable.

| Actor | Personal library | Groups and shared comparisons |
|---|---|---|
|Anonymous visitor|No database access. Guest data in memory, optional unfinished draft in session storage.|No private access. Demo UI only.|
|Authenticated user|CRUD own records only.|May create own group or redeem valid invitation. No other membership implied.|
|Personal comparison creator|Controls own draft, notes, export and decision.|Sharing creates independent copy of selected pair. Only members see that copy.|
|Other authenticated user|Cannot read or change another user's records even by ID.|No access outside memberships.|
|Group owner|No special access to others' libraries.|Auto-member, may issue invitations and remove ordinary members. No blanket edit right over other creators' copies.|
|Current member|Own records only.|Reads group, roster and shared pairs. Can insert with self as creator. Only current creator-member can update or delete their pair.|
|Removed member|Own library unchanged.|Expected loss of group reads and shared writes including own previous copies. Previously received content cannot be recalled.|

Everyone can read published listings and public examples. Draft listings have no client read grant through policy. Public examples use a separate fixture lookup. Demo audiences, anonymous labels and Auth metadata are never evidence of permission.

## Policy inventory

- **001_private_groups.sql** — cribwise_groups policies “members see their groups” and “users create their own groups” restrict SELECT to membership and INSERT to own owner_id. Owner membership trigger. No ordinary update/delete grants.
- **cribwise_group_members** — “members see group membership” permits group-scoped SELECT via private.cribwise_member_group_ids(). No direct membership changes.
- **cribwise_group_comparisons** — “members see group comparisons”, “members create group comparisons”, “creators edit group comparisons” and “creators remove group comparisons”. Insert checks identity and membership. Update checks existing and replacement rows. Delete requires creator and current membership.
- **cribwise_group_invites** — direct client table privileges revoked, no client policy. Authenticated create_cribwise_group_invite, accept_cribwise_group_invite and remove_cribwise_group_member RPCs mediate owner issuance, single-use seven-day redemption and owner removal. Treat invite URLs as sensitive.
- **002_published_listings.sql** — cribwise_listings published_listings_read allows anon and authenticated SELECT where published. No client writes.
- **003_account_library.sql** — cribwise_library personal_library applies to all authenticated operations. USING and WITH CHECK require auth.uid() = user_id for comparison, house, example and tray.

## Disposable staging checks still required

Create synthetic owner A, member B and outsider C. Verify private IDs fail cross-account and via public API. Invite B, retry redemption, test expiry separately. Share a pair with synthetic notes, photo links and journey data. Verify these are visible to B while private decision and reason remain absent. Confirm C cannot read, B cannot edit A's copy, and deleting A's original leaves the copy. Have B share before removal, then retest B's reads and writes with fresh requests. Check identity switches clear draft state and inspect downloaded JSON only on disposable devices.

Supabase holds account data. Import sends URLs to the server and listing host. Image and map requests expose network metadata. Classification sends user-entered text to OpenAI. Avoid personal details in all fixtures and redact logs and screenshots.
