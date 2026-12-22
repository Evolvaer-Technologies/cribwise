import { supportsAttribute } from "./local";
import { z } from "zod";
import { providerSchema, type Provider, type Identity, type EnrichmentRequest } from "../contracts";
const settings = z.strictObject({
  configured: z.boolean(),
  available: z.boolean(),
  priority: z.int().min(0).max(100),
});
type Settings = z.infer<typeof settings>;
type Entry = {
  provider: Provider;
  settings: Settings;
  window: number;
  used: number;
  active: number;
  failures: number;
  until: number;
};
const precision = ["unknown", "country", "region", "locality", "postcode", "street", "building", "unit"];
export function rightsAllow({ licence: l }: Provider["definition"]) {
  return (
    l.review !== "pending" &&
    !l.requiresDisplayCredit &&
    l.commercial &&
    l.storage &&
    l.derived &&
    l.redistribution &&
    l.retention === "unlimited"
  );
}
export class ProviderRegistry {
  private entries = new Map<string, Entry>();
  constructor(private mode: "synthetic" | "production" = "production") {}
  register(provider: Provider, config: Settings) {
    const definition = providerSchema.parse(provider.definition);
    if (this.entries.has(definition.id) || this.entries.size >= 32) throw Error("Invalid registration");
    this.entries.set(definition.id, {
      provider: {
        definition,
        fetch: provider.fetch.bind(provider),
        validate: provider.validate.bind(provider),
        normalise: provider.normalise.bind(provider),
      },
      settings: settings.parse(config),
      window: 0,
      used: 0,
      active: 0,
      failures: 0,
      until: 0,
    });
  }
  configure(id: string, config: Settings) {
    const entry = this.entries.get(id);
    if (!entry) throw Error("Unknown provider");
    entry.settings = settings.parse(config);
  }
  eligible(request: EnrichmentRequest, identity: Identity, allowed: readonly string[]) {
    if (this.mode === "production" && !supportsAttribute(identity.country,request.attribute)) return [];
    return [...this.entries.values()]
      .filter(({ provider, settings }) => {
        const d = provider.definition,
          l = d.licence;
        return (
          (d.source.type !== "personal" ||
            (identity.visibility === "private" && d.privateScopeId === request.scopeId)) &&
          settings.configured &&
          settings.available &&
          allowed.includes(d.id) &&
          l.review === (this.mode === "synthetic" ? "synthetic" : "approved") &&
          rightsAllow(d) &&
          d.namespace === identity.namespace &&
          d.attributes.includes(request.attribute) &&
          d.jurisdictions.includes(identity.country) &&
          precision.indexOf(identity.precision) >= precision.indexOf(d.precision)
        );
      })
      .sort(
        (a, b) =>
          b.settings.priority - a.settings.priority ||
          a.provider.definition.id.localeCompare(b.provider.definition.id),
      );
  }
  reserve(entry: Entry) {
    const now = Date.now(),
      minute = Math.floor(now / 60000),
      limits = entry.provider.definition.limits;
    if (entry.window !== minute) {
      entry.window = minute;
      entry.used = 0;
    }
    if (
      !entry.settings.available ||
      !entry.settings.configured ||
      entry.until > now ||
      entry.active >= limits.concurrent ||
      entry.used >= limits.perMinute
    )
      return false;
    entry.used++;
    entry.active++;
    return true;
  }
  record(entry: Entry, ok: boolean) {
    entry.failures = ok ? 0 : entry.failures + 1;
    if (entry.failures >= 3) {
      entry.until = Date.now() + 30000;
      entry.failures = 0;
    }
  }
}
