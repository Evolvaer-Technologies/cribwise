import { purgeContributorDocument } from "./contributor-document-storage.mjs";

async function query(db, sql, params) {
  let timer;
  try {
    return await Promise.race([
      db.query(sql, params),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error()), 3000);
      }),
    ]);
  } catch {
    throw new Error("Contributor cleanup database operation unconfirmed");
  } finally {
    clearTimeout(timer);
  }
}

export async function runContributorDocumentCleanupBatch(db, storage, { limit = 4 } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 4)
    throw new Error("Invalid contributor cleanup batch size");

  const { rows } = await query(
    db,
    "select * from private.claim_cribwise_contributor_cleanup($1)",
    [limit],
  );
  return Promise.all(rows.map(async job => {
    if (job.outcome !== "claimed") {
      return job.outcome === "ambiguous" ? "ambiguous" : "unavailable";
    }

    if (job.object_key !== null) {
      try {
        await purgeContributorDocument(storage, job.object_key, {
          maxPages: 2,
          maxRounds: 5,
        });
      } catch {
        try {
          const { rows: failed } = await query(
            db,
            "select private.fail_cribwise_contributor_cleanup($1,$2,$3) as state",
            [job.job_id, job.lease_token, "storage"],
          );
          return failed[0]?.state === "retry" ? "retry" : "lost";
        } catch {
          return "unavailable";
        }
      }
    }

    try {
      const { rows: finalized } = await query(
        db,
        "select private.finalize_cribwise_contributor_cleanup($1,$2) as state",
        [job.job_id, job.lease_token],
      );
      const state = finalized[0]?.state;
      return ["completed", "more", "lost"].includes(state) ? state : "unavailable";
    } catch {
      try {
        const { rows: failed } = await query(
          db,
          "select private.fail_cribwise_contributor_cleanup($1,$2,$3) as state",
          [job.job_id, job.lease_token, "database"],
        );
        return failed[0]?.state === "retry" ? "retry" : "lost";
      } catch {
        return "unavailable";
      }
    }
  }));
}
