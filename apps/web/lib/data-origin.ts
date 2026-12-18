export type DataOrigin = "demo" | "user_private" | "user_shared" | "community_public"
  | "published_listing" | "official_source" | "derived_intelligence";

type Source = { origin?: DataOrigin };

// Only direct public inputs with complete, independently authorized lineage.
// Derived records need a separate review before reuse.
function eligible(sources: readonly Source[]) {
  return sources.length > 0 && sources.every(source =>
    source.origin === "published_listing" || source.origin === "official_source" ||
    source.origin === "community_public");
}

export function allowAnalytics(sources: readonly Source[]) {
  return eligible(sources);
}

export function allowIntelligence(sources: readonly Source[]) {
  return eligible(sources);
}

// Reserved by infra/staging/catalogue.sql, including its unpublished control.
export function stagingId(id: string) {
  return /^10100000-0000-4000-8000-00000000000[123]$/.test(id);
}

export function publishedId(id: string) {
  if (stagingId(id)) return false;
  return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
}

// Legacy personal backups and drafts predate explicit origins.
export function privateInput(value: unknown): boolean {
  return !!value && typeof value === "object" &&
    (!("origin" in value) || value.origin === "user_private");
}
