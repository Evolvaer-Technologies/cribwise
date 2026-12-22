import { createHash } from "node:crypto";

// A stable credential cohort. The existing master switch and database checks remain authoritative.
export function includedInRollout(token: string, percent = process.env.KRIBWISE_API_ROLLOUT_PERCENT) {
  if (percent === undefined || percent === "") return true;
  if (!/^(0|[1-9]\d?|100)$/.test(percent)) return false;
  const bucket = createHash("sha256").update("api-v1:" + token).digest().readUInt32BE(0);
  return bucket / 2 ** 32 < Number(percent) / 100;
}
