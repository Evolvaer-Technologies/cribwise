import { localIdentity } from "./providers/local";
export * from "./providers/local";
import { setTimeout as pause } from "node:timers/promises";
import {
  requestSchema,
  identitySchema,
  resultSchema,
  type Provider,
  type Lookup,
  type EvidenceStore,
  type EnrichmentRequest,
} from "./contracts";
import { ProviderRegistry } from "./providers/registry";
export * from "./contracts";
export { ProviderRegistry };
export { postgresStore } from "./postgres";

import { Temporary, readJson } from "./json";
export { domesticEpc } from "./energy/epc";
async function retrieve(provider: Provider, query: Lookup, signal: AbortSignal) {
  const response = await provider.fetch(Object.freeze(query), signal);
  const cap = provider.definition.limits.maxBytes;
  const json = await readJson(response, cap, signal);
  return resultSchema.parse(provider.normalise(provider.validate(json)));
}

// Server-only capability supplied by the caller, never by an HTTP payload.
export async function enrich(
  input: EnrichmentRequest,
  services: {
    registry: ProviderRegistry;
    store: EvidenceStore;
    authorize: (request: EnrichmentRequest) => Promise<readonly string[]>;
    signal?: AbortSignal;
  },
) {
  const request = requestSchema.parse(input);
  const { registry, store, authorize } = services;
  const signal = AbortSignal.any([
    AbortSignal.timeout(8000),
    ...(services.signal ? [services.signal] : []),
  ]);
  const allowed = await authorize(request);
  if (!allowed.length) return { status: "denied" as const };
  const target = identitySchema.nullable().parse(await store.identify(request));
  if (
    !target ||
    target.precision === "unknown" ||
    (request.target.level !== "building" && (!target.unit || target.precision !== "unit")) ||
    (request.target.level === "building" && target.unit)
  )
    return { status: "unresolved" as const };
  if (localIdentity(target).status === "unavailable") return { status: "ineligible" as const };
  const entries = registry.eligible(request, target, allowed);
  if (!entries.length) return { status: "ineligible" as const };
  const cached = await store.lookup(
    request,
    target,
    entries.map((e) => e.provider.definition),
  );
  signal.throwIfAborted();
  if (cached) return cached;
  for (const entry of entries) {
    const { provider } = entry;
    const definition = provider.definition;
    for (let attempt = 0; attempt < definition.limits.attempts; attempt++) {
      if (attempt) await pause(50 * 2 ** (attempt - 1), undefined, { signal });
      signal.throwIfAborted();
      if (!registry.reserve(entry)) break;
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(definition.limits.timeoutMs)]);
      const task = retrieve(
        provider,
        {
          reference: target.reference,
          namespace: target.namespace,
          country: target.country,
          level: request.target.level,
          unit: target.unit,
          ...(definition.matchAddress ? { address: target.address } : {}),
          attribute: request.attribute,
        },
        deadline,
      ).finally(() => {
        entry.active--;
      });
      let result;
      let abort = () => {};
      try {
        result = await Promise.race([
          task,
          new Promise<never>((_, reject) => {
            abort = () => reject(new Temporary());
            deadline.addEventListener("abort", abort, { once: true });
            if (deadline.aborted) abort();
          }),
        ]);
        deadline.throwIfAborted();
      } catch (error) {
        registry.record(entry, false);
        signal.throwIfAborted();
        if (error instanceof Temporary || deadline.aborted || error instanceof TypeError) continue;
        break;
      } finally {
        deadline.removeEventListener("abort", abort);
      }
      const now = Date.now();
      const until = Math.min(
        now + definition.refreshSeconds * 1000,
        result.expiresAt ? Date.parse(result.expiresAt) : Infinity,
      );
      if (
        result.reference !== target.reference ||
        result.unit !== target.unit ||
        result.level !== request.target.level ||
        result.attribute !== request.attribute ||
        result.normalised.status !== "known" ||
        Date.parse(result.observedAt) > now ||
        until <= now
      ) {
        registry.record(entry, false);
        break;
      }
      registry.record(entry, true);
      const stillAllowed = await authorize(request);
      signal.throwIfAborted();
      if (!registry.eligible(request, target, stillAllowed).includes(entry))
        return { status: "denied" as const };
      return store.ingest({
        request,
        identity: target,
        provider: definition,
        result,
        retrievedAt: new Date(now).toISOString(),
        validUntil: new Date(until).toISOString(),
      });
    }
  }
  return { status: "unavailable" as const };
}

export { tariffStore, tariffObservation, type TariffObservation } from "./energy/tariffs";
export * from "./energy/estimate";
export * from "./council-tax";

export * from "./utilities/water";
export * from "./utilities/broadband";
export * from "./utilities/mobile";
export * from "./utilities/expenses";
export * from "./knowledge/service";
