// Server-only adapter. The caller must use a restricted service database role.
export async function processAccountDeletionBatch(db, limit = 10) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new Error("Invalid deletion batch size");
  const { rows } = await db.query(
    "select * from private.process_cribwise_account_deletions($1) as account",
    [limit],
  );
  return rows.flatMap((row) =>
    Array.isArray(row.account) ? row.account : [row.account],
  );
}
