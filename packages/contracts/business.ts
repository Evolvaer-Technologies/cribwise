import { z } from "zod";

export const businessContractVersion = "kw1801.1";

export const businessRole = z.enum([
    "owner",
    "billing_admin",
    "manager",
    "coordinator",
    "participant",
    "member",
]);

export const businessOrganization = z.strictObject({
    organizationId: z.uuid(),
    name: z.string().min(1).max(160),
    slug: z.string().regex(/^[a-z][a-z0-9-]{2,63}$/),
    legalName: z.string().min(1).max(160),
    supportEmail: z.email(),
    status: z.enum(["draft", "active", "suspended", "closed"]),
    role: businessRole,
    verifiedAt: z.iso.datetime().nullable(),
});

export const businessWorkplace = z.strictObject({
    id: z.uuid(),
    name: z.string().min(1).max(160),
    addressText: z.string().min(1).max(300),
    postcode: z.string().min(2).max(20).nullable(),
    countryCode: z.string().regex(/^[A-Z]{2}$/),
    timezone: z.string().min(1).max(80),
    active: z.boolean(),
    shifts: z.array(z.strictObject({
        id: z.uuid(),
        name: z.string().min(1).max(120),
        daysOfWeek: z.array(z.number().int().min(1).max(7)).min(1).max(7),
        startTime: z.string().min(1),
        endTime: z.string().min(1),
        timezone: z.string().min(1).max(80),
        active: z.boolean(),
    })),
});

export const businessProgramme = z.strictObject({
    id: z.uuid(),
    name: z.string().min(1).max(160),
    description: z.string().min(1).max(1000).nullable(),
    status: z.enum(["draft", "open", "paused", "closed"]),
    participantCapacity: z.number().int().min(1).max(10000),
    startsAt: z.iso.datetime().nullable(),
    endsAt: z.iso.datetime().nullable(),
    participantCount: z.number().int().nonnegative().nullable(),
    workplaceIds: z.array(z.uuid()),
});

export const businessInvitation = z.strictObject({
    invitationId: z.uuid(),
    token: z.string().regex(/^[0-9a-f]{64}$/),
    expiresAt: z.iso.datetime(),
});

export const businessSponsorship = z.strictObject({
    grantId: z.uuid(),
    accountId: z.uuid().nullable(),
    capability: z.string().regex(/^[a-z][a-z0-9_.:-]{1,99}$/),
    sourceReference: z.string().min(1).max(160),
    reason: z.string().min(1).max(300),
    startsAt: z.iso.datetime(),
    expiresAt: z.iso.datetime().nullable(),
    includedUnits: z.number().int().nonnegative().nullable(),
    usagePeriod: z.enum(["day", "month", "year"]).nullable(),
    revokedAt: z.iso.datetime().nullable(),
});

export type BusinessRole = z.infer<typeof businessRole>;
export type BusinessOrganization = z.infer<typeof businessOrganization>;
export type BusinessWorkplace = z.infer<typeof businessWorkplace>;
export type BusinessProgramme = z.infer<typeof businessProgramme>;
export type BusinessInvitation = z.infer<typeof businessInvitation>;
export type BusinessSponsorship = z.infer<typeof businessSponsorship>;
