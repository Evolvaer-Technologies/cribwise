import { expect, test } from "vitest";
import { adaptLegacy, linkLegacy } from "@/lib/legacy-property";
import { previewLegacy, previewFile } from "@/lib/legacy-preview";
import { extractListing } from "@/lib/server/extract-listing";
import { comparison, draft, html, url } from "../fixtures";
const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const owner = { scopeId: id(1), visibility: { scope: "private", ownerId: id(2) } } as const;
const open = { scopeId: id(3), visibility: { scope: "public" } } as const;
const listing = {
  kind: "published",
  record: {
    id: id(5),
    name: "Fixture",
    area: "Town",
    published: true,
    rent: 150,
    bills: 0,
    weeks: 42,
    listing_url: url,
  },
};
test("published rows and feed shapes keep listing IDs, weekly terms and explicit bills", () => {
  const [p] = adaptLegacy(listing, open);
  expect(p.legacy.id).toBe(id(5));
  expect(p.offer).toMatchObject({
    bills: { value: "included" },
    rent: { value: { amount: 150, period: "week" } },
    contract: { value: { amount: 42 } },
  });
  expect(p.address.precision).toEqual("locality");
  expect(p.target).toBeNull();
  const feed = { ...listing.record, published: undefined, origin: "published_listing", listingUrl: url };
  expect(adaptLegacy({ ...listing, record: feed }, open)[0].identifier).toEqual(p.identifier);
  for (const change of [
    { published: false },
    { origin: "demo" },
    { id: "10100000-0000-4000-8000-000000000001" },
  ])
    expect(() => adaptLegacy({ ...listing, record: { ...listing.record, ...change } }, open)).toThrow();
});
test("real HTML extraction and manual edits preserve explicit pricing and unknowns", () => {
  const fields = extractListing(html, url);
  const imported = (record: unknown) =>
    adaptLegacy({ kind: "import", id: "original", record }, owner)[0];
  expect(imported(fields).offer?.rent).toMatchObject({ value: { amount: 142, period: "week" } });
  const monthly = extractListing("<main>£850 per month per room</main>", url);
  expect(imported(monthly).offer?.rent).toMatchObject({
    value: { amount: 850, basis: "room", period: "month" },
  });
  expect(imported({ ...monthly, weeklyRent: 191 }).offer?.rent).toMatchObject({
    value: { amount: 191, period: "week" },
  });
  const [manual] = adaptLegacy(
    {
      kind: "manual",
      id: "draft-A",
      record: {
        name: "Edited",
        weeklyRent: "",
        deposit: "0",
        contractWeeks: "44",
        reviewedByUser: true,
      },
    },
    owner,
  );
  expect(manual.offer?.rent.status).toBe("unknown");
  expect(manual.deposit).toBe(0);
  expect(manual.original).toMatchObject({ reviewedByUser: true, contractWeeks: "44" });
});
test("guest or restored comparison IDs do not imply canonical identity", () => {
  const options = Array.from({ length: 27 }, () => ({
    ...draft.options[0],
    target: { id: id(7), level: "room" },
  }));
  const old = { ...draft, options };
  const batch = { kind: "backup", record: { format: "cribwise-comparisons-v1", comparisons: [old] } };
  const result = adaptLegacy(batch, owner);
  expect(result[26].legacy).toMatchObject({ id: draft.id, side: "AA" });
  expect(result.every((x) => x.target === null)).toBe(true);
  const guest = { scopeId: id(5), visibility: { scope: "guest" } } as const;
  expect(
    previewLegacy([{ kind: "comparison", record: comparison }], guest).proposedMappings[0].restriction,
  ).toBe("session_only");
  expect(() => adaptLegacy({ ...batch, record: { ...batch.record, origin: "demo" } }, owner)).toThrow();
});
test("bookmarks stay private, account keys must match, and duplicate reports omit private inputs", () => {
  const library = {
    kind: "library",
    record: { kind: "comparison", item_id: comparison.id, payload: comparison, user_id: id(2) },
  };
  expect(() =>
    adaptLegacy({ ...library, record: { ...library.record, user_id: id(3) } }, owner),
  ).toThrow();
  expect(() =>
    adaptLegacy({ ...library, record: { ...library.record, item_id: "other" } }, owner),
  ).toThrow();
  for (const kind of ["house", "tray"]) {
    const [mark] = adaptLegacy(
      { kind: "library", record: { kind, item_id: id(5), payload: {} } },
      owner,
    );
    expect(mark.offer).toBeNull();
    expect(mark.origin).toBe("user_private");
  }
  const report = previewFile({
    authority: owner,
    records: [library, { kind: "comparison", record: comparison }, listing],
  });
  expect(report).toMatchObject({
    dryRun: true,
    eligibleRecords: 2,
    skipped: [2],
    potentialDuplicates: 2,
    missingAddresses: 4,
    unresolvedUnits: 4,
    privacyRestrictions: 4,
  });
  expect(JSON.stringify(report)).not.toMatch(/Oak House|The Mill|fixture|weeklyRent/);
});
test("sidecars bind exact identifiers within one authorised partition and conflicting links defer", () => {
  const [p] = adaptLegacy(listing, open);
  const entity = {
    ...open,
    origin: "published_listing",
    level: "dwelling",
    id: id(8),
    identifiers: [p.identifier],
  } as const;
  const candidate = { ...entity, identifiers: [p.identifier] };
  const linked = linkLegacy(p, candidate, id(9));
  expect(linked.linkedOffer?.target).toEqual({ id: id(8), level: "dwelling" });
  expect(p.target).toBeNull();
  expect(previewLegacy([listing], open, [candidate]).proposedMappings[0]).toMatchObject({
    target: id(8),
    action: "retain_reference",
    unresolvedUnit: false,
  });
  expect(
    previewLegacy([listing], open, [candidate, { ...candidate, id: id(7) }]).proposedMappings[0].action,
  ).toBe("review_ambiguous");
  expect(() => linkLegacy(p, { ...candidate, scopeId: id(6) })).toThrow();
  expect(() => previewLegacy([listing], owner, [candidate])).toThrow();
});
