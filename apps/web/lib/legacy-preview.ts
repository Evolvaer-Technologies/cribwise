import { z } from "zod";
import { IdentityRecordSchema, type IdentityRecord } from "@evolvaer/property-core";
import {
  adaptLegacy,
  linkLegacy,
  LegacyInputError,
  LegacyScopeError,
  LegacyScopeSchema,
  type LegacyScope,
} from "./legacy-property";

const normal = (s?: string) => s?.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");

// All indexes are local to this single, already authorised scope.
export function previewLegacy(
  records: readonly unknown[],
  authority: LegacyScope,
  identities: readonly IdentityRecord[] = [],
) {
  const scope = LegacyScopeSchema.parse(authority);
  const byReference = new Map<string, IdentityRecord | null>();
  for (const input of identities) {
    const entity = IdentityRecordSchema.parse(input);
    if (
      entity.scopeId !== scope.scopeId ||
      entity.origin === "demo" ||
      JSON.stringify(entity.visibility) !== JSON.stringify(scope.visibility)
    )
      throw Error("Identity scope mismatch");
    for (const identifier of entity.identifiers ?? []) {
      if (identifier.kind !== "provider") continue;
      const k = JSON.stringify([identifier.namespace, identifier.value]);
      const existing = byReference.get(k);
      byReference.set(k, existing === undefined || existing?.id === entity.id ? entity : null);
    }
  }
  const seen = new Map<string, number>();
  const skipped: number[] = [],
    blockedByScope: number[] = [];
  const proposedMappings: Array<{
    input: number;
    slot: number;
    side?: string;
    kind: string;
    target?: string;
    action: string;
    duplicateOf?: number;
    missingAddress: boolean;
    unresolvedUnit: boolean;
    restriction: string;
  }> = [];
  records.forEach((record, input) => {
    let rows;
    try {
      rows = adaptLegacy(record, authority);
    } catch (error) {
      if (error instanceof LegacyScopeError) blockedByScope.push(input);
      else if (!(error instanceof z.ZodError) && !(error instanceof LegacyInputError)) throw error;
      skipped.push(input);
      return;
    }
    rows.forEach((row, slot) => {
      const existing = byReference.get(JSON.stringify([row.identifier.namespace, row.identifier.value]));
      const target = existing ? linkLegacy(row, existing).target : undefined;
      const keys = [JSON.stringify(row.identifier)];
      if (target) keys.push(JSON.stringify(["target", target.id]));
      const area = normal(row.address.locality),
        name = normal(row.name);
      if (row.address.buildingIdentifier)
        keys.push(
          JSON.stringify(["building", row.address.buildingIdentifier, row.address.unitIdentifier]),
        );
      if (name && area) keys.push(JSON.stringify(["label", name, area]));
      if (row.sourceUrl?.trim()) keys.push(JSON.stringify(["url", row.sourceUrl.trim()]));
      const duplicateOf = keys.map((k) => seen.get(k)).find((index) => index !== undefined);
      for (const k of keys) if (!seen.has(k)) seen.set(k, proposedMappings.length);
      const scope = row.scope.visibility.scope;
      proposedMappings.push({
        input,
        slot,
        side: row.legacy.side,
        kind: row.legacy.namespace,
        target: target?.id,
        action:
          existing === null
            ? "review_ambiguous"
            : target
              ? "retain_reference"
              : !row.offer
                ? "retain_listing_reference"
                : duplicateOf !== undefined
                  ? "review_duplicate"
                  : "review_unresolved",
        duplicateOf,
        missingAddress:
          !row.address.street &&
          !row.address.buildingNumber &&
          !row.address.buildingName &&
          !row.address.buildingIdentifier,
        unresolvedUnit: !target || target.level === "building",
        restriction:
          scope === "guest"
            ? "session_only"
            : scope === "public"
              ? "catalogue_review"
              : scope === "group_shared"
                ? "group_snapshot_only"
                : "owner_only",
      });
    });
  });
  return {
    dryRun: true,
    inputRecords: records.length,
    eligibleRecords: records.length - skipped.length,
    skipped,
    blockedByScope,
    potentialDuplicates: proposedMappings.filter((x) => x.duplicateOf !== undefined).length,
    missingAddresses: proposedMappings.filter((x) => x.missingAddress).length,
    unresolvedUnits: proposedMappings.filter((x) => x.unresolvedUnit).length,
    privacyRestrictions: proposedMappings.filter((x) => x.restriction !== "catalogue_review").length,
    proposedMappings,
  };
}

export function previewFile(value: unknown) {
  const batch = z
    .strictObject({
      authority: LegacyScopeSchema,
      identities: z.array(IdentityRecordSchema).max(10000).optional(),
      records: z.array(z.unknown()).min(1).max(10000),
    })
    .parse(value);
  return previewLegacy(batch.records, batch.authority, batch.identities);
}
