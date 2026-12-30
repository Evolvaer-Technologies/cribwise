// Server-only. The caller must supply a Storage client scoped to the
// contributor-verification bucket and must serialize writes to the object.
export async function purgeContributorDocument(storage, path, options = {}) {
  const { pageSize = 100, maxPages = 1000, maxRounds = 100 } = options;
  if (typeof path !== "string" || !path || path.includes("\0"))
    throw new Error("Invalid document path");
  if (![pageSize, maxPages, maxRounds].every(Number.isSafeInteger) ||
      pageSize < 1 || pageSize > 100 || maxPages < 1 || maxPages > 1000 ||
      maxRounds < 1 || maxRounds > 100)
    throw new Error("Invalid document cleanup limits");

  for (let round = 0; round < maxRounds; round++) {
    let cursor;
    let pages = 0;
    let found = false;
    const cursors = new Set();
    do {
      if (++pages > maxPages) throw new Error("Document cleanup page limit exceeded");
      const { data, error } = await storage.listV2({
        prefix: path, exactMatch: true, noncurrentVersions: "include",
        deleteMarkers: "include", limit: pageSize, ...(cursor ? { cursor } : {}),
      });
      if (error) throw new Error("Document version listing failed", { cause: error });
      if (!data || !Array.isArray(data.objects) || !Array.isArray(data.folders) ||
          data.folders.length || typeof data.hasNext !== "boolean" ||
          data.objects.length > pageSize)
        throw new Error("Invalid document version listing");

      const versions = data.objects.map(object => {
        if (!object || (object.key ?? object.name) !== path ||
            typeof object.version !== "string" || !object.version)
          throw new Error("Unsafe document version listing");
        return { path, versionId: object.version };
      });
      if (versions.length) {
        found = true;
        const result = await storage.remove(versions);
        if (result.error || !Array.isArray(result.data))
          throw new Error("Document version removal failed", { cause: result.error });
      }

      if (!data.hasNext) break;
      if (typeof data.nextCursor !== "string" || !data.nextCursor ||
          cursors.has(data.nextCursor))
        throw new Error("Invalid document version cursor");
      cursors.add(data.nextCursor);
      cursor = data.nextCursor;
    } while (true);

    // Deletion can change cursor positions. A fresh, completely empty scan is
    // required before reporting success, even when remove returned no error.
    if (!found) return;
  }
  throw new Error("Document cleanup round limit exceeded");
}
