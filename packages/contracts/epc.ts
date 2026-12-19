import { z } from "zod";

export const certificateNumber = z.string().regex(/^\d{4}(?:-\d{4}){4}$/);
const band = z.enum(["A", "B", "C", "D", "E", "F", "G"]);
const date = z.iso.date();
const summary = z.strictObject({
  number: certificateNumber,
  lodged: date,
  grade: band.optional(),
  expires: date.optional(),
});
const details = z.array(z.string().trim().min(1).max(500)).max(40).optional();
export const domesticCertificate = summary
  .extend({
    inspected: date.optional(),
    potential: band.optional(),
    score: z.int().optional(),
    potentialScore: z.int().optional(),
    type: z.string().trim().min(1).max(100).optional(),
    area: z.number().positive().optional(),
    heating: details,
    insulation: details,
    glazing: details,
    recommendations: details,
    consumption: z.number().optional(),
    potentialConsumption: z.number().optional(),
  })
  .refine((c) => (!c.inspected || c.inspected <= c.lodged) && (!c.expires || c.expires >= c.lodged));
export type DomesticCertificate = z.infer<typeof domesticCertificate>;
export const epcSnapshot = z.strictObject({
  latest: domesticCertificate,
  history: z.array(summary).max(4),
  partial: z.boolean(),
});
export type EpcSnapshot = z.infer<typeof epcSnapshot>;
const prefix = "EPC1:";
export function encodeEpc(records: DomesticCertificate[]) {
  const [latest, ...past] = records;
  const snapshot = epcSnapshot.parse({
    latest,
    history: past.map(({ number, lodged, grade, expires }) => ({ number, lodged, grade, expires })),
    partial: false,
  });
  // The existing Passport projection limits the JSON-escaped scalar to 1024 characters.
  const encode = () => prefix + JSON.stringify(snapshot);
  for (const key of ["recommendations", "insulation", "heating", "glazing"] as const) {
    const values = snapshot.latest[key];
    while (values?.length && JSON.stringify(encode()).length > 1024) {
      values.pop();
      snapshot.partial = true;
    }
  }
  while (snapshot.history.length && JSON.stringify(encode()).length > 1024) {
    snapshot.history.pop();
    snapshot.partial = true;
  }
  if (JSON.stringify(encode()).length > 1024) throw Error("EPC summary too large");
  return encode();
}
export function decodeEpc(value: unknown) {
  if (typeof value !== "string" || !value.startsWith(prefix) || value.length > 1024) return null;
  try {
    return epcSnapshot.parse(JSON.parse(value.slice(prefix.length)));
  } catch {
    return null;
  }
}
export function certificateStatus(c: Pick<DomesticCertificate, "lodged" | "expires">, today: string) {
  if (c.lodged > today) return "Validity unknown";
  if (c.expires) return c.expires < today ? "Expired" : "Within stated validity period";
  const anniversary = String(Number(c.lodged.slice(0, 4)) + 10) + c.lodged.slice(4);
  return today >= anniversary ? "Expired by age" : "Within ten years · validity unconfirmed";
}
