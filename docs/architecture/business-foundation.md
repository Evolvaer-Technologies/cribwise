# Employer and relocation business foundation

## Contracts

The KW-1801 foundation reuses `auth.users` and the existing `cribwise_commerce.organizations` tenant record. Employer metadata is stored in `cribwise_business.organization_profiles`; private employee housing data remains in unrelated schemas and tables.

The supported organization roles are:

- `owner`: organisation and member administration
- `billing_admin`: billing administration
- `manager`: organisation, member, workplace and programme administration
- `coordinator`: workplace, programme, invitation and sponsorship administration
- `participant`: programme participation
- `member`: independent organisation membership

## Tenant isolation

All business tables have RLS enabled and no direct public, anonymous, authenticated or service-role table privileges. User operations use security-definer RPCs with fixed search paths and explicit organisation membership checks.

Workplaces, workplace shifts, programmes, programme associations, participants and invitations are organisation-owned. Sponsorship grants are organisation- or account-scoped entitlements in the existing commercial service.

## Employer onboarding

Owners register organisations through `register_cribwise_business`. Organisation metadata and support contact details can be updated by owners or managers. A profile starts in `draft` and must be activated explicitly.

## Workplaces and programmes

Workplaces contain employment locations and optional shift schedules. Relocation programmes have statuses, participant capacity and workplace associations. Participant membership is checked against active organisation membership.

## Invitations

Invitations expire after seven days and contain only a SHA-256 token hash in the database. Acceptance requires the signed-in account's email to match the invited email. Successful acceptance does not merge or replace the employee's personal account.

## Sponsored entitlements

Employers can sponsor commercial capabilities by account or organisation. Sponsorship only creates an entitlement grant in the existing commercial service. It does not grant access to private preferences, finances, conversations, documents or housing intelligence.
