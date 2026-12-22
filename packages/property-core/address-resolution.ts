import {
  PropertyAddressSchema, currentMarket,
  type PropertyAddress,
  type PropertyIdentifier,
} from "@evolvaer/contracts";
import { normaliseAddress } from "./normalise";

export function normaliseUKPostcode(value: string) {
  const code = value.trim().toUpperCase();
  if (
    !/^(?:GIR\s*0AA|(?:[A-PR-UWYZ][0-9][0-9A-HJKPSTUW]?|[A-PR-UWYZ][A-HK-Y][0-9][0-9ABEHMNPRVWXY]?)\s*[0-9][ABD-HJLNP-UW-Z]{2})$/.test(
      code,
    )
  )
    return undefined;
  const compact = code.replace(/\s/g, "");
  return compact.slice(0, -3) + " " + compact.slice(-3);
}

export type AddressInput = string | PropertyAddress;
export function parseUKAddress(input: AddressInput): PropertyAddress {
  if (typeof input !== "string") return PropertyAddressSchema.parse(input);
  let text = input.trim();
  const suffix = text.match(/(?:^|[\s,])([a-z]{1,2}\d[\da-z]?\s*\d[a-z]{2}|gir\s*0aa)$/i);
  const postcode = suffix?.[1];
  if (suffix) text = text.slice(0, suffix.index).trim();
  const unitIdentifier = text.match(/^(?:flat|apt|apartment|unit|room)\s+[\w-]+(?=,|\s|$)/i)?.[0];
  const line = text
    .slice(unitIdentifier?.length ?? 0)
    .replace(/^[,\s]+/, "")
    .split(",")[0];
  const street = line.match(/^(\d+[a-z]?)\s+(.+)$/i);
  return {
    original: input,
    postcode,
    unitIdentifier,
    buildingNumber: street?.[1],
    street: street?.[2],
    precision: unitIdentifier ? "unit" : street ? "building" : postcode ? "postcode" : "unknown",
  };
}

export type AddressCandidate = {
  address: PropertyAddress;
  uprn?: string;
  level: "building" | "dwelling" | "room" | "postal";
  parentUnit?: string;
};
export interface AddressProvider {
  readonly source: string;
  lookup(
    postcode: string,
    signal: AbortSignal,
  ): Promise<readonly AddressCandidate[] | "quota_exhausted" | "unavailable">;
}
export function validUPRN(value: string) {
  return /^[1-9]\d{0,11}$/.test(value);
}

function levelMismatch(unit: string | undefined, level: string) {
  return (
    !!unit &&
    (level === "building" || (level === "room" ? /^(flat|apt|apartment)\s/i : /^room\s/i).test(unit))
  );
}

export async function resolveUKAddress(
  input: AddressInput,
  target: {
    level: "building" | "dwelling" | "room";
    parentUnit?: string;
    uprn?: string;
  },
  provider?: AddressProvider,
) {
  const original = structuredClone(input);
  const address = parseUKAddress(original);
  const base = { original, address };
  if (address.country && !currentMarket(address.country))
    return { ...base, status: "unavailable" as const };
  if (target.uprn !== undefined && !validUPRN(target.uprn))
    return { ...base, status: "invalid_uprn" as const };
  // Do not silently discard embedded, nested or unparsed unit labels.
  if (
    typeof original === "string" &&
    /\b(?:flat|apt|apartment|unit|room)\b/i.test(
      original.trim().slice(address.unitIdentifier?.length ?? 0),
    )
  )
    return { ...base, status: "incomplete" as const };
  if (levelMismatch(address.unitIdentifier, target.level))
    return { ...base, status: "incomplete" as const };
  if (!address.postcode) return { ...base, status: "incomplete" as const };
  const postcode = normaliseUKPostcode(address.postcode);
  if (!postcode) return { ...base, status: "invalid_postcode" as const };
  if (!provider) return { ...base, status: "unavailable" as const };
  const query = normaliseAddress(address);
  const { level, uprn } = target;
  const parent = target.parentUnit?.trim().toLowerCase();
  const source = provider.source;
  try {
    const rows = await provider.lookup(postcode, AbortSignal.timeout(4000));
    if (typeof rows === "string") return { ...base, status: rows };
    const retrievedAt = new Date().toISOString();
    const counts = new Map<string, number>();
    for (const row of rows) if (row.uprn) counts.set(row.uprn, (counts.get(row.uprn) ?? 0) + 1);
    const candidates = rows.flatMap((row) => {
      const candidate = PropertyAddressSchema.parse(row.address);
      if (candidate.country && !currentMarket(candidate.country)) return [];
      if (normaliseUKPostcode(candidate.postcode ?? "") !== postcode) return [];
      if (row.uprn !== undefined && !validUPRN(row.uprn)) return [];
      if (uprn && uprn !== row.uprn) return [];
      const key = normaliseAddress(candidate);
      if (
        (["buildingNumber", "buildingIdentifier", "buildingName", "street", "unit"] as const).some(
          (field) => query[field] && query[field] !== key[field],
        )
      )
        return [];
      if (row.level !== "postal" && row.level !== level) return [];
      if (levelMismatch(candidate.unitIdentifier, level)) return [];
      if (
        level === "room" &&
        (!parent || !query.unit || row.parentUnit?.trim().toLowerCase() !== parent)
      )
        return [];
      // A delivery point alone does not establish a building or an individual room.
      const identifierEligible =
        (!row.uprn || counts.get(row.uprn) === 1) &&
        (row.level === level ||
          (level === "dwelling" && /^flat\s|^apartment\s|^apt\s/i.test(candidate.unitIdentifier ?? "")));
      return [
        {
          address: candidate,
          level: row.level,
          parentUnit: row.parentUnit,
          uprn: row.uprn,
          identifierEligible,
          source,
          retrievedAt,
        },
      ];
    });
    if (!candidates.length) return { ...base, status: "no_match" as const };
    // Keep the authorisation decision independent of mutable presentation objects.
    const snapshot = structuredClone(candidates);
    function confirm(index: number) {
      const selected = snapshot[index];
      if (!Number.isInteger(index) || !selected || (selected.uprn && counts.get(selected.uprn) !== 1))
        return undefined;

      const identifier: PropertyIdentifier | undefined =
        selected.identifierEligible && selected.uprn
          ? { kind: "registry", namespace: "uprn", value: selected.uprn }
          : undefined;
      return {
        selection: structuredClone(selected),
        identifier,
        level,
        confirmation: "user_selected" as const,
      };
    }
    return {
      ...base,
      status: candidates.length > 1 ? ("ambiguous" as const) : ("review" as const),
      candidates,
      confirm,
    };
  } catch {
    return { ...base, status: "unavailable" as const };
  }
}
